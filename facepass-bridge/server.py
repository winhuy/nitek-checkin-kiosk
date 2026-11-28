#!/usr/bin/env python3
"""
NITEK Facepass Kiosk Bridge Server (3A Hybrid Acceleration)
Uses Facepass V3 MultiFaceTracker, Multimodal LivenessEngine, Windows Hello IR Reader,
and EnrollmentService validation/mask synthesis — completely isolated from Classroom DB.
"""

import argparse
import base64
import json
import os
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any, Dict, List, Optional, Tuple

import cv2
import numpy as np

BRIDGE_DIR = os.path.dirname(os.path.abspath(__file__))
if BRIDGE_DIR not in sys.path:
    sys.path.insert(0, BRIDGE_DIR)

from facepass_core.detector import FaceDetector
from facepass_core.embedding_model import FaceEmbeddingModel
from facepass_core.ir_stream_reader import IRStreamReader
from facepass_core.liveness_engine import LivenessEngine
from facepass_core.logger import logger
from facepass_core.mask_detector import MaskDetector
from facepass_core.paired_face_matcher import PairedFaceMatcher
from facepass_core.quality_gate import FaceQualityGate
from facepass_core.track_state import TrackStatus
from facepass_core.tracker import MultiFaceTracker
from supabase_loader import SupabaseTemplateLoader


def _resolve_model_path(filename: str) -> str:
    local_candidate = os.path.join(BRIDGE_DIR, "models", filename)
    if os.path.exists(local_candidate):
        return local_candidate
    return os.path.abspath(os.path.join(BRIDGE_DIR, "..", "public", "models", filename))


def decode_base64_bgr(image_base64: str) -> Optional[np.ndarray]:
    if not image_base64:
        return None
    raw = image_base64.split(",", 1)[-1].strip()
    try:
        buf = base64.b64decode(raw)
        arr = np.frombuffer(buf, dtype=np.uint8)
        return cv2.imdecode(arr, cv2.IMREAD_COLOR)
    except Exception:
        return None


def encode_bgr_data_url(img_bgr: np.ndarray, quality: int = 92) -> Optional[str]:
    try:
        ok, buf = cv2.imencode(".jpg", img_bgr, [int(cv2.IMWRITE_JPEG_QUALITY), quality])
        if not ok:
            return None
        return "data:image/jpeg;base64," + base64.b64encode(buf.tobytes()).decode("ascii")
    except Exception:
        return None


def synthesize_masked_aligned_faces(frontal_aligned: np.ndarray) -> List[Tuple[str, np.ndarray]]:
    """Generates surgical blue & dark cloth masked 112x112 variants from a frontal aligned crop."""
    if frontal_aligned is None or getattr(frontal_aligned, "size", 0) == 0:
        return []
    base = (
        cv2.resize(frontal_aligned, (112, 112), interpolation=cv2.INTER_LINEAR)
        if frontal_aligned.shape[:2] != (112, 112)
        else frontal_aligned.copy()
    )
    poly = np.array([
        [10, 60],
        [56, 51],
        [102, 60],
        [97, 106],
        [56, 112],
        [15, 106],
    ], dtype=np.int32)
    mask_alpha = np.zeros((112, 112), dtype=np.float32)
    cv2.fillConvexPoly(mask_alpha, poly, 1.0)
    xs = np.linspace(-1.0, 1.0, 112, dtype=np.float32)[None, :]
    shade = 1.0 - 0.16 * (xs ** 2)

    variants: List[Tuple[str, np.ndarray]] = []
    for ttype, bgr in (
        ("mask_auto_surgical", (212, 158, 62)),
        ("mask_auto_dark", (34, 34, 36)),
    ):
        shaded = np.clip(
            np.array(bgr, dtype=np.float32)[None, None, :] * shade[:, :, None],
            0,
            255,
        )
        a3 = mask_alpha[:, :, None]
        out = np.clip(base.astype(np.float32) * (1.0 - a3) + shaded * a3, 0, 255).astype(np.uint8)
        variants.append((ttype, out))
    return variants


class FacepassBridgeEngine:
    def __init__(
        self,
        yunet_path: Optional[str] = None,
        sface_path: Optional[str] = None,
        template_loader: Optional[SupabaseTemplateLoader] = None,
        preload_templates: bool = True,
        enable_ir: Optional[bool] = None,
    ):
        self.yunet_path = yunet_path or _resolve_model_path("face_detection_yunet_2023mar.onnx")
        self.sface_path = sface_path or _resolve_model_path("face_recognition_sface_2021dec.onnx")

        self.detector = FaceDetector(
            model_path=self.yunet_path,
            conf_threshold=0.62,
            nms_threshold=0.3,
            scale_factor=0.65,
            single_face_mode=False,
            max_faces=4,
            allow_masked_faces=True,
            strict_conf_threshold=0.72,
        )
        self.embedder = FaceEmbeddingModel(
            arcface_path="",  # Always match browser's SFace 128-D vector space
            sface_path=self.sface_path,
            preferred_model="sface_v1",
        )
        self.mask_detector = MaskDetector(allow_masked_attendance=True)
        self.quality_gate = FaceQualityGate(min_size=54, blur_threshold=16.0)
        self.tracker = MultiFaceTracker(iou_threshold=0.22, max_lost_frames=8)
        self.liveness_engine = LivenessEngine(enabled=True, mode="WINDOWS_HELLO_IR")
        self.anti_spoof = self.liveness_engine.anti_spoof
        self._known_track_ids = set()

        disable_ir_env = os.environ.get("FACEPASS_DISABLE_IR", "0") == "1"
        use_ir = (preload_templates and not disable_ir_env) if enable_ir is None else bool(enable_ir)
        self.ir_reader = IRStreamReader(enabled=use_ir)
        if use_ir:
            self.ir_reader.start()

        self.loader = template_loader or SupabaseTemplateLoader()
        self._lock = threading.RLock()
        self._pipeline_lock = threading.Lock()
        self.subjects: List[Dict[str, Any]] = []
        self.template_matrix: Optional[np.ndarray] = None
        self.template_owners: List[Dict[str, Any]] = []
        self.ir_active = False

        if preload_templates:
            try:
                self.reload_templates()
            except Exception as e:
                logger.warning(f"Initial template preload deferred: {e}")

    def close(self) -> None:
        if hasattr(self, "ir_reader") and self.ir_reader is not None:
            self.ir_reader.stop()

    def set_subjects(self, subjects: List[Dict[str, Any]]) -> int:
        with self._lock:
            self.subjects = subjects or []
            rows: List[np.ndarray] = []
            owners: List[Dict[str, Any]] = []
            for subj in self.subjects:
                for vec in subj.get("vectors", []):
                    arr = np.asarray(vec, dtype=np.float32).flatten()
                    if arr.shape[0] == 128:
                        norm = float(np.linalg.norm(arr))
                        if norm > 1e-6:
                            rows.append(arr / norm)
                            owners.append(subj)
            self.template_matrix = np.vstack(rows).astype(np.float32) if rows else None
            self.template_owners = owners
            return len(rows)

    def reload_templates(self) -> int:
        subjects = self.loader.fetch_enrolled_subjects()
        count = self.set_subjects(subjects)
        logger.info(f"Loaded {count} SFace 128-D templates across {len(subjects)} NITEK subjects.")
        return count

    def _match_embedding(
        self,
        embedding: np.ndarray,
        context_type: str = "club_session",
        event_id: Optional[str] = None,
    ) -> Dict[str, Any]:
        with self._lock:
            if self.template_matrix is None or len(self.template_owners) == 0:
                return {"matched": False, "reason": "NO_TEMPLATES", "distance": 2.0}

            sims = self.template_matrix @ embedding
            best_by_subject: Dict[str, Dict[str, Any]] = {}
            for idx, sim in enumerate(sims):
                owner = self.template_owners[idx]
                if context_type == "club_session" and owner.get("subject_type") != "club_member":
                    continue
                if context_type == "event_scanner" and event_id and event_id != "all":
                    if owner.get("subject_type") == "event_attendee" and owner.get("event_id") not in (None, event_id):
                        continue
                dist = max(0.0, float(1.0 - sim))
                skey = f"{owner.get('subject_type')}:{owner.get('subject_id')}"
                prev = best_by_subject.get(skey)
                if prev is None or dist < prev["distance"]:
                    best_by_subject[skey] = {"owner": owner, "distance": dist}

            if not best_by_subject:
                return {"matched": False, "reason": "NO_MATCHING_SCOPE", "distance": 2.0}

            ranked = sorted(best_by_subject.values(), key=lambda x: x["distance"])
            best = ranked[0]
            second_dist = ranked[1]["distance"] if len(ranked) > 1 else 2.0
            best_dist = best["distance"]

            if best_dist > 0.48:
                return {"matched": False, "reason": "UNKNOWN_FACE", "distance": round(best_dist, 4)}
            if len(ranked) > 1 and (second_dist - best_dist) < 0.055 and best_dist > 0.38:
                return {"matched": False, "ambiguous": True, "reason": "AMBIGUOUS", "distance": round(best_dist, 4)}

            o = best["owner"]
            return {
                "matched": True,
                "reason": "MATCHED",
                "distance": round(best_dist, 4),
                "candidate": {
                    "subjectType": o.get("subject_type"),
                    "subjectId": o.get("subject_id"),
                    "code": o.get("code"),
                    "fullName": o.get("full_name"),
                    "subtitle": o.get("subtitle"),
                },
            }

    @staticmethod
    def _match_bbox_detection(
        bbox: Tuple[int, int, int, int], detections: List[Dict[str, Any]]
    ) -> Optional[Dict[str, Any]]:
        if not detections:
            return None
        bx, by, bw, bh = bbox
        cx = bx + bw / 2.0
        cy = by + bh / 2.0
        best_det = None
        best_dist = 1e9
        for d in detections:
            dx, dy, dw, dh = d["bbox"]
            dist = abs((dx + dw / 2.0) - cx) + abs((dy + dh / 2.0) - cy)
            if dist < best_dist:
                best_dist = dist
                best_det = d
        return best_det

    def analyze_frame_bgr(
        self,
        frame_bgr: np.ndarray,
        context_type: str = "club_session",
        event_id: Optional[str] = None,
        mirrored: bool = True,
        ir_frame: Optional[np.ndarray] = None,
        ir_frame_id: int = -1,
    ) -> Dict[str, Any]:
        if frame_bgr is None or frame_bgr.size == 0:
            return {"ok": False, "faces": [], "error": "Empty frame"}

        t0 = time.perf_counter()
        with self._pipeline_lock:
            if ir_frame is None and self.ir_reader.is_streaming():
                ir_frame, ir_frame_id, _ = self.ir_reader.get_latest_frame(mirrored=mirrored)

            has_real_ir = ir_frame is not None and getattr(ir_frame, "size", 0) > 0
            self.ir_active = has_real_ir

            detections = self.detector.detect(frame_bgr)
            active_tracks = self.tracker.update(detections)

            current_ids = {t.track_id for t in active_tracks}
            for tid in (self._known_track_ids - current_ids):
                try:
                    self.liveness_engine.cleanup_track(tid)
                except Exception:
                    pass
            self._known_track_ids = current_ids

            # Cross-Modal RGB <-> Windows Hello IR Face Pairing
            if has_real_ir:
                self.liveness_engine.paired_matcher.parallax_dx_ratio = -0.22 if mirrored else 0.22
                self.liveness_engine.paired_matcher.max_norm_dist = 1.35
                ir_det = self.liveness_engine.ir_engine.get_ir_detector()
                ir_detections: List[Dict[str, Any]] = []
                if ir_det is not None:
                    if (
                        ir_frame_id >= 0
                        and self.liveness_engine.ir_engine._cached_ir_frame_id == ir_frame_id
                        and self.liveness_engine.ir_engine._cached_ir_faces is not None
                    ):
                        ir_detections = self.liveness_engine.ir_engine._cached_ir_faces
                    else:
                        ir_bgr = cv2.cvtColor(ir_frame, cv2.COLOR_GRAY2BGR) if len(ir_frame.shape) == 2 else ir_frame
                        raw_ir = ir_det.detect(ir_bgr)
                        ir_detections = [
                            d for d in raw_ir
                            if self.liveness_engine.ir_engine.validate_ir_face_morphology(d, ir_frame)[0]
                        ]
                        self.liveness_engine.ir_engine._cached_ir_frame_id = ir_frame_id
                        self.liveness_engine.ir_engine._cached_ir_faces = ir_detections

                rgb_candidates = [
                    {"track_id": t.track_id, "bbox": t.bbox, "landmarks": t.landmarks}
                    for t in active_tracks if t.lost_counter == 0
                ]
                pairings = self.liveness_engine.paired_matcher.pair_candidates(
                    rgb_candidates, ir_detections, frame_bgr.shape[:2], ir_frame.shape[:2], ir_frame=ir_frame
                )
                pairing_map = {p.rgb_track_id: p for p in pairings if p.rgb_track_id}
                claimed_ir_boxes = [(p.rgb_track_id, p.ir_bbox) for p in pairings if p.is_paired and p.ir_bbox]
                now_cur = time.time()

                for track in active_tracks:
                    p = pairing_map.get(track.track_id)
                    if not p:
                        track.is_paired = False
                        track.is_orphan = True
                        track.pairing_ambiguous = False
                        track.ir_bbox = None
                        continue
                    track.pairing_ambiguous = bool(getattr(p, "is_ambiguous", False))
                    if track.pairing_ambiguous:
                        track.is_paired = False
                        track.is_orphan = False
                        track.ir_bbox = None
                    elif p.is_paired and p.ir_bbox:
                        track.is_paired = True
                        track.is_orphan = False
                        track.ir_bbox = p.ir_bbox
                        track.last_paired_ir_bbox = p.ir_bbox
                        track.ir_missed_frames = 0
                    else:
                        track.is_paired = False
                        track.is_orphan = p.is_orphan
                        is_recently_verified = (
                            getattr(track, "is_ir_human_verified", False)
                            or now_cur < getattr(track, "real_hold_until", 0.0)
                            or now_cur < getattr(track, "ir_human_verified_until", 0.0)
                        )
                        is_attack = getattr(track, "is_spoof", False) or getattr(track, "rgb_phone_detected", False)
                        fallback_box = getattr(track, "last_paired_ir_bbox", None) or (
                            self.liveness_engine.paired_matcher.project_rgb_bbox_to_ir(
                                track.bbox, frame_bgr.shape[:2], ir_frame.shape[:2]
                            )
                        )
                        overlaps_claimed = bool(fallback_box) and any(
                            cid != track.track_id and PairedFaceMatcher.compute_iou(fallback_box, c_box) > 0.30
                            for cid, c_box in claimed_ir_boxes
                        )
                        if is_recently_verified and not is_attack and getattr(track, "ir_missed_frames", 0) < 15 and not overlaps_claimed:
                            track.ir_missed_frames = getattr(track, "ir_missed_frames", 0) + 1
                            track.is_paired = True
                            track.is_orphan = False
                            track.ir_bbox = fallback_box
                        else:
                            track.ir_bbox = None
            else:
                # Pure RGB Mode (e.g., PC without IR or headless unit tests)
                for track in active_tracks:
                    track.is_paired = True
                    track.is_orphan = False
                    track.pairing_ambiguous = False
                    track.ir_bbox = None

            h, w = frame_bgr.shape[:2]
            results: List[Dict[str, Any]] = []
            subject_hits: Dict[str, List[int]] = {}
            now_t = time.time()

            for track in active_tracks:
                if track.lost_counter > 0 or track.status == TrackStatus.LOST:
                    continue

                bx, by, bw, bh = track.bbox
                x1, y1 = max(0, bx), max(0, by)
                x2, y2 = min(w, bx + bw), min(h, by + bh)
                if x2 <= x1 or y2 <= y1:
                    continue
                crop = frame_bgr[y1:y2, x1:x2]
                landmarks = track.landmarks

                is_masked, _, _ = self.mask_detector.detect_raw(crop, landmarks)
                q_ok, q_score, q_reasons = self.quality_gate.evaluate(crop, landmarks)

                liv_res = self.liveness_engine.evaluate_track(
                    track=track,
                    face_crop=crop,
                    quality_score=q_score,
                    recognition_distance=0.0,
                    ir_frame=ir_frame,
                    rgb_shape=frame_bgr.shape[:2],
                    ir_frame_id=ir_frame_id,
                    whole_frame=frame_bgr,
                )

                is_rgb_phone = bool(getattr(track, "rgb_phone_detected", False))
                attack_t = getattr(track, "attack_type", "")
                is_affirmative_attack = (
                    is_rgb_phone
                    or (liv_res.decision == "BLOCK" and attack_t in ("PHONE_SCREEN_ATTACK", "PRINTED_PHOTO_ATTACK"))
                )
                is_spoof_raw = (liv_res.decision == "BLOCK") and (liv_res.spoof_risk_pct > 40.0) and (attack_t != "NO_IR_FACE")

                if is_affirmative_attack:
                    track.spoof_streak = max(getattr(track, "spoof_streak", 0), 5)
                    track.spoof_lockout_until = max(getattr(track, "spoof_lockout_until", 0.0), now_t + 8.0)
                elif is_spoof_raw:
                    track.spoof_streak = getattr(track, "spoof_streak", 0) + 1
                else:
                    track.spoof_streak = max(0, getattr(track, "spoof_streak", 0) - 1)

                confirmed_spoof = (
                    is_rgb_phone
                    or is_affirmative_attack
                    or getattr(track, "is_spoof", False)
                    or (track.spoof_streak >= 3)
                    or (now_t < getattr(track, "spoof_lockout_until", 0.0))
                )

                if getattr(track, "is_ir_human_verified", False) and getattr(track, "ir_state", "") == "REAL" and not is_rgb_phone:
                    track.spoof_lockout_until = 0.0
                    track.spoof_streak = 0
                    track.is_spoof = False
                    confirmed_spoof = False

                if confirmed_spoof:
                    spoof_msg = (
                        "Phát hiện thiết bị màn hình điện thoại di động (Smartphone Screen Attack)"
                        if attack_t == "PHONE_SCREEN_ATTACK" or is_rgb_phone
                        else (track.spoof_reason or liv_res.reason or "Phát hiện tấn công giả mạo")
                    )
                    results.append({
                        "bbox": [bx, by, bw, bh],
                        "status": "SPOOF",
                        "wearing_mask": bool(is_masked),
                        "spoof_risk": round(max(liv_res.spoof_risk_pct / 100.0, 0.88), 2),
                        "spoof_reason": spoof_msg,
                        "match": None,
                    })
                    continue

                if has_real_ir and (attack_t == "NO_IR_FACE" or (not getattr(track, "is_ir_human_verified", False) and liv_res.decision != "PASS")):
                    results.append({
                        "bbox": [bx, by, bw, bh],
                        "status": "QUALITY_WAIT",
                        "wearing_mask": bool(is_masked),
                        "spoof_risk": round(liv_res.spoof_risk_pct / 100.0, 2),
                        "spoof_reason": liv_res.challenge_prompt or "Đang xác thực cảm biến hồng ngoại...",
                        "match": None,
                    })
                    continue

                if not q_ok:
                    results.append({
                        "bbox": [bx, by, bw, bh],
                        "status": "QUALITY_WAIT",
                        "wearing_mask": bool(is_masked),
                        "spoof_risk": 0.0,
                        "spoof_reason": q_reasons[0] if q_reasons else "Giữ yên khuôn mặt",
                        "match": None,
                    })
                    continue

                matched_det = self._match_bbox_detection(track.bbox, detections)
                aligned = self.embedder.align_and_crop(
                    frame_bgr,
                    raw_face=matched_det.get("raw_face") if matched_det else None,
                    landmarks=landmarks,
                )
                emb = self.embedder.extract_embedding(aligned) if aligned is not None else None
                if emb is None:
                    results.append({
                        "bbox": [bx, by, bw, bh],
                        "status": "UNKNOWN",
                        "wearing_mask": bool(is_masked),
                        "spoof_risk": 0.0,
                        "spoof_reason": "",
                        "match": None,
                    })
                    continue

                m = self._match_embedding(emb, context_type=context_type, event_id=event_id)
                if m.get("matched"):
                    cand = m["candidate"]
                    skey = f"{cand['subjectType']}:{cand['subjectId']}"
                    idx = len(results)
                    subject_hits.setdefault(skey, []).append(idx)
                    results.append({
                        "bbox": [bx, by, bw, bh],
                        "status": "VERIFIED",
                        "wearing_mask": bool(is_masked),
                        "spoof_risk": 0.0,
                        "spoof_reason": "",
                        "distance": m["distance"],
                        "match": cand,
                    })
                else:
                    results.append({
                        "bbox": [bx, by, bw, bh],
                        "status": "AMBIGUOUS" if m.get("ambiguous") else "UNKNOWN",
                        "wearing_mask": bool(is_masked),
                        "spoof_risk": 0.0,
                        "spoof_reason": "",
                        "distance": m.get("distance", 2.0),
                        "match": None,
                    })

            # Duplicate-identity-in-same-frame fraud guard
            for indices in subject_hits.values():
                if len(indices) > 1:
                    for idx in indices:
                        results[idx]["status"] = "SPOOF"
                        results[idx]["spoof_risk"] = 0.99
                        results[idx]["spoof_reason"] = "Trùng danh tính trong cùng khung hình"
                        results[idx]["match"] = None

        elapsed_ms = round((time.perf_counter() - t0) * 1000, 1)
        return {
            "ok": True,
            "mode": "bridge_python",
            "ir_active": self.ir_active,
            "elapsed_ms": elapsed_ms,
            "faces": results,
        }

    def enroll_capture_bgr(
        self,
        frame_bgr: np.ndarray,
        target_pose: str = "frontal",
        is_mask_mode: bool = False,
        auto_mask_synth: bool = False,
    ) -> Dict[str, Any]:
        """Facepass V3 EnrollmentService capture, quality gate, SFace 128-D extraction & optional mask synthesis."""
        if frame_bgr is None or frame_bgr.size == 0:
            return {"ok": True, "valid": False, "reason": "Khung hình trống"}

        detections = self.detector.detect(frame_bgr)
        if len(detections) == 0:
            try:
                lab = cv2.cvtColor(frame_bgr, cv2.COLOR_BGR2LAB)
                l, a, b = cv2.split(lab)
                clahe = cv2.createCLAHE(clipLimit=2.2, tileGridSize=(8, 8))
                enh = cv2.cvtColor(cv2.merge([clahe.apply(l), a, b]), cv2.COLOR_LAB2BGR)
                detections = self.detector.detect(enh)
            except Exception:
                pass

        if len(detections) == 0:
            return {"ok": True, "valid": False, "reason": "Vui lòng hướng khuôn mặt vào giữa khung hình"}
        if len(detections) > 1:
            return {"ok": True, "valid": False, "reason": "Phát hiện nhiều người. Chỉ đứng 1 người khi đăng ký"}

        det = detections[0]
        bx, by, bw, bh = det["bbox"]
        h, w = frame_bgr.shape[:2]
        face_crop = frame_bgr[max(0, by):min(h, by + bh), max(0, bx):min(w, bx + bw)]
        if face_crop.size == 0:
            return {"ok": True, "valid": False, "reason": "Không thể cắt vùng khuôn mặt"}

        # Brightness & balance check (relaxed to tolerate normal room lighting while blocking pitch-dark)
        gray_crop = cv2.cvtColor(face_crop, cv2.COLOR_BGR2GRAY) if len(face_crop.shape) == 3 else face_crop
        eval_gray = gray_crop[:max(16, int(gray_crop.shape[0] * 0.50)), :] if is_mask_mode else gray_crop
        mean_brightness = float(np.mean(eval_gray))
        if mean_brightness < 34.0:
            return {"ok": True, "valid": False, "reason": "Ánh sáng quá tối. Vui lòng hướng mặt về phía sáng hơn."}
        if mean_brightness > 235.0:
            return {"ok": True, "valid": False, "reason": "Ánh sáng quá chói hoặc lóa sáng."}

        lap_var = float(cv2.Laplacian(gray_crop, cv2.CV_64F).var())
        if lap_var < 16.0:
            return {"ok": True, "valid": False, "reason": "Khuôn mặt hơi mờ hoặc đang di chuyển, vui lòng giữ yên."}

        if min(bw, bh) < 56:
            return {"ok": True, "valid": False, "reason": "Vui lòng tiến lại gần camera hơn để đăng ký rõ nét."}

        is_spoof, _, spoof_reason = self.anti_spoof.evaluate(
            face_crop, landmarks=det.get("landmarks"), whole_frame=frame_bgr, bbox=(bx, by, bw, bh)
        )
        if is_spoof:
            return {"ok": True, "valid": False, "reason": f"Từ chối mẫu chụp: {spoof_reason}"}

        _, quality_score, raw_reasons = self.quality_gate.evaluate(face_crop, det.get("landmarks"))
        landmarks = det.get("landmarks")
        if landmarks is not None and len(landmarks) >= 5 and target_pose == "frontal":
            re, le, nose = landmarks[0], landmarks[1], landmarks[2]
            eye_dist = max(1.0, abs(float(le[0]) - float(re[0])))
            nose_offset = (float(nose[0]) - (float(re[0]) + float(le[0])) / 2.0) / eye_dist
            if abs(nose_offset) > 0.42:
                return {"ok": True, "valid": False, "reason": "Vui lòng nhìn thẳng vào camera (không quay đầu)"}

        for r in raw_reasons:
            rl = r.lower()
            if target_pose in ("left", "right", "tilt") and (
                "head turned away" in rl or "head tilted" in rl or "unusual eye distance" in rl or "aspect ratio" in rl
            ):
                continue
            if "blurry" in rl:
                return {"ok": True, "valid": False, "reason": "Khuôn mặt hơi mờ, vui lòng giữ yên đầu"}
            if "too dark" in rl:
                return {"ok": True, "valid": False, "reason": "Ánh sáng hơi tối, vui lòng hướng mặt về phía sáng"}
            if "too bright" in rl:
                return {"ok": True, "valid": False, "reason": "Ánh sáng quá chói"}
            if "too small" in rl:
                return {"ok": True, "valid": False, "reason": "Vui lòng tiến lại gần camera hơn"}

        aligned = self.embedder.align_and_crop(
            frame_bgr, raw_face=det.get("raw_face"), landmarks=landmarks
        )
        if aligned is None:
            aligned = cv2.resize(face_crop, (112, 112))

        emb = self.embedder.extract_embedding(aligned)
        if emb is None:
            return {"ok": True, "valid": False, "reason": "Lỗi trích xuất vector đặc trưng SFace 128-D"}

        auto_masks: List[Dict[str, Any]] = []
        if auto_mask_synth and target_pose == "frontal" and not is_mask_mode:
            for m_angle, m_crop in synthesize_masked_aligned_faces(aligned):
                m_vec = self.embedder.extract_embedding(m_crop)
                if m_vec is not None:
                    auto_masks.append({"angle": m_angle, "vector": m_vec.tolist()})

        return {
            "ok": True,
            "valid": True,
            "reason": "",
            "quality_score": round(float(quality_score), 3),
            "vector": emb.tolist(),
            "aligned_data_url": encode_bgr_data_url(aligned),
            "auto_mask_templates": auto_masks,
        }


def make_handler(engine: FacepassBridgeEngine):
    class BridgeHandler(BaseHTTPRequestHandler):
        def _send_json(self, code: int, payload: Dict[str, Any]) -> None:
            raw = json.dumps(payload, ensure_ascii=False).encode("utf-8")
            self.send_response(code)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(raw)))
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type, Access-Control-Request-Private-Network")
            self.send_header("Access-Control-Allow-Private-Network", "true")
            self.end_headers()
            self.wfile.write(raw)

        def do_OPTIONS(self):
            self.send_response(204)
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type, Access-Control-Request-Private-Network")
            self.send_header("Access-Control-Allow-Private-Network", "true")
            self.end_headers()

        def do_GET(self):
            path = self.path.split("?")[0]
            if path == "/api/facepass/health":
                self._send_json(200, {
                    "ok": True,
                    "engine": "facepass_sface_v1",
                    "mode": "bridge_python",
                    "ir_active": bool(engine.ir_reader.is_streaming() or engine.ir_active),
                    "templates_count": len(engine.template_owners),
                    "subjects_count": len(engine.subjects),
                })
                return
            self._send_json(404, {"ok": False, "error": "Not found"})

        def do_POST(self):
            path = self.path.split("?")[0]
            length = int(self.headers.get("Content-Length") or 0)
            body_bytes = self.rfile.read(length) if length > 0 else b"{}"
            try:
                body = json.loads(body_bytes.decode("utf-8")) if body_bytes else {}
            except Exception:
                body = {}

            if path == "/api/facepass/reload":
                count = engine.reload_templates()
                self._send_json(200, {"ok": True, "templates_count": count})
                return

            if path == "/api/facepass/analyze-frame":
                frame = decode_base64_bgr(body.get("image_base64", ""))
                if frame is None:
                    self._send_json(400, {"ok": False, "error": "Invalid image_base64"})
                    return
                res = engine.analyze_frame_bgr(
                    frame,
                    context_type=body.get("context_type") or "club_session",
                    event_id=body.get("event_id"),
                    mirrored=bool(body.get("mirrored", True)),
                )
                self._send_json(200, res)
                return

            if path == "/api/facepass/enroll-capture":
                frame = decode_base64_bgr(body.get("image_base64", ""))
                if frame is None:
                    self._send_json(400, {"ok": False, "error": "Invalid image_base64"})
                    return
                res = engine.enroll_capture_bgr(
                    frame,
                    target_pose=body.get("target_pose") or "frontal",
                    is_mask_mode=bool(body.get("is_mask_mode", False)),
                    auto_mask_synth=bool(body.get("auto_mask_synth", False)),
                )
                self._send_json(200, res)
                return

            self._send_json(404, {"ok": False, "error": "Not found"})

        def log_message(self, format, *args):
            return

    return BridgeHandler


def main():
    parser = argparse.ArgumentParser(description="NITEK Facepass Kiosk Bridge")
    parser.add_argument("--port", type=int, default=int(os.environ.get("FACEPASS_BRIDGE_PORT", 5055)))
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--no-ir", action="store_true", help="Disable Windows Hello IR sensor stream")
    args = parser.parse_args()

    engine = FacepassBridgeEngine(preload_templates=True, enable_ir=(not args.no_ir))
    server = ThreadingHTTPServer((args.host, args.port), make_handler(engine))
    logger.info(f"Listening on http://{args.host}:{args.port} (engine=facepass_sface_v1, ir={not args.no_ir})")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        logger.info("Shutting down Facepass Bridge...")
    finally:
        engine.close()
        server.server_close()


if __name__ == "__main__":
    main()
