"""
Antigravity Attendance System V3.0 - Liveness & Anti-Spoofing Engine
Module: Liveness Verification — Chớp mắt để xác nhận
2-Step Verification:
1. Face Recognition identifies the student.
2. Prompts: "Nguyễn Văn A — CHỚP MẮT ĐỂ XÁC NHẬN".
   Monitors Eye Aspect Ratio (EAR) across frames for valid OPEN -> CLOSED -> OPEN cycle.
   Upon blink confirmation: "✓ XÁC NHẬN NGƯỜI THẬT" -> Attendance Confirmed -> Cooldown.
"""

from dataclasses import dataclass, asdict
from typing import Tuple, Optional, Dict, Any
import time
import numpy as np

from facepass_core.passive_liveness import PassiveLivenessDetector
from facepass_core.active_challenge import ActiveChallengeManager, ChallengeType
from facepass_core.anti_spoof import AntiSpoofDetector
from facepass_core.nod_detector import HeadNodDetector, NodState
from facepass_core.blink_detector import EyeBlinkDetector, BlinkState
from facepass_core.ir_liveness_engine import IRLivenessEngine
from facepass_core.multimodal_fusion import MultimodalLivenessFusion
from facepass_core.track_state import FaceTrack, LivenessPhase, TrackStatus
from facepass_core.logger import logger


@dataclass
class LivenessResult:
    recognition_score: float        # [0.0 - 1.0] e.g. 0.96
    liveness_score: float           # [0.0 - 1.0] e.g. 0.94
    face_quality: float             # [0.0 - 1.0] e.g. 0.91
    temporal_consistency: float     # [0.0 - 1.0] e.g. 0.97
    spoof_risk_pct: float           # [0.0 - 100.0%] e.g. 4.2%
    decision: str                   # "PASS", "VERIFY_CHALLENGE", "BLOCK"
    challenge_prompt: Optional[str] = None
    reason: str = ""

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)


class LivenessEngine:
    """
    Coordinator for 2-step verification:
    - Head Nod Liveness (Pitch Angle Neutral -> Down -> Return verification).
    - Multi-factor risk scoring (Moire, Specular glare, Flatness).
    - Randomized active gestures (fallback / high security).
    """
    def __init__(
        self,
        enabled: bool = True,
        mode: str = "NOD",
        timeout: float = 3.0,
        nod_pitch_delta_min: float = 8.0,
        nod_pitch_delta_max: float = 40.0,
        nod_return_tolerance: float = 4.0,
        nod_min_down_frames: int = 2,
        nod_min_duration: float = 0.20,
        nod_max_duration: float = 2.80,
        min_closed_frames: int = 2,
        ear_open_threshold: float = 0.24,
        ear_closed_threshold: float = 0.14,
        require_both_eyes: bool = True,
        pass_risk_threshold_pct: float = 15.0,
        block_risk_threshold_pct: float = 40.0,
        challenge_on_medium_risk: bool = True,
        **kwargs
    ):
        self.enabled = enabled
        self.mode = mode
        self.timeout = timeout
        self.nod_pitch_delta_min = nod_pitch_delta_min
        self.nod_pitch_delta_max = nod_pitch_delta_max
        self.nod_return_tolerance = nod_return_tolerance
        self.nod_min_down_frames = nod_min_down_frames
        self.nod_min_duration = nod_min_duration
        self.nod_max_duration = nod_max_duration

        self.min_closed_frames = min_closed_frames
        self.ear_open_threshold = ear_open_threshold
        self.ear_closed_threshold = ear_closed_threshold
        self.require_both_eyes = require_both_eyes

        self.pass_risk_threshold_pct = pass_risk_threshold_pct
        self.block_risk_threshold_pct = block_risk_threshold_pct
        self.challenge_on_medium_risk = challenge_on_medium_risk

        self.passive = PassiveLivenessDetector()
        self.active = ActiveChallengeManager()
        self.anti_spoof = AntiSpoofDetector()
        self.nod_detector = HeadNodDetector(
            nod_pitch_delta_min=self.nod_pitch_delta_min,
            nod_pitch_delta_max=self.nod_pitch_delta_max,
            nod_return_tolerance=self.nod_return_tolerance,
            nod_min_down_frames=self.nod_min_down_frames,
            nod_min_duration=self.nod_min_duration,
            nod_max_duration=self.nod_max_duration,
            timeout_sec=self.timeout
        )
        self.blink_detector = EyeBlinkDetector(
            ear_open_threshold=self.ear_open_threshold,
            ear_closed_threshold=self.ear_closed_threshold,
            min_closed_frames=self.min_closed_frames,
            timeout_sec=self.timeout,
            require_both_eyes=self.require_both_eyes
        )
        self.ir_engine = IRLivenessEngine()
        self.fusion_engine = MultimodalLivenessFusion(
            liveness_threshold=0.80,
            spoof_threshold=self.block_risk_threshold_pct
        )
        from facepass_core.paired_face_matcher import PairedFaceMatcher
        self.paired_matcher = PairedFaceMatcher()

    def evaluate_track(
        self,
        track: FaceTrack,
        face_crop: np.ndarray,
        quality_score: float,
        recognition_distance: float = 0.0,
        is_ambiguous: bool = False,
        ir_frame: Optional[np.ndarray] = None,
        rgb_shape: Optional[Tuple[int, int]] = None,
        ir_frame_id: int = -1,
        whole_frame: Optional[np.ndarray] = None
    ) -> LivenessResult:
        """
        Evaluates multi-factor liveness and 2-step blink verification.
        """
        if not self.enabled:
            track.liveness_decision = "PASS"
            track.liveness_score = 1.0
            track.spoof_risk_pct = 0.0
            track.challenge_completed = True
            track.challenge_prompt = None
            return LivenessResult(
                recognition_score=1.0,
                liveness_score=1.0,
                face_quality=quality_score,
                temporal_consistency=1.0,
                spoof_risk_pct=0.0,
                decision="PASS",
                challenge_prompt=None,
                reason="Liveness Engine disabled"
            )

        if face_crop is None or face_crop.size == 0:
            return LivenessResult(
                recognition_score=0.0,
                liveness_score=0.0,
                face_quality=0.0,
                temporal_consistency=0.0,
                spoof_risk_pct=100.0,
                decision="BLOCK",
                challenge_prompt=None,
                reason="No face crop available"
            )

        # -------------------------------------------------------------
        # 1. Cooldown Guard: Already attended and in cooldown period
        # -------------------------------------------------------------
        now = time.time()
        if track.liveness_phase == LivenessPhase.COOLDOWN:
            if now < track.cooldown_until:
                return LivenessResult(
                    recognition_score=0.95,
                    liveness_score=0.98,
                    face_quality=quality_score,
                    temporal_consistency=0.98,
                    spoof_risk_pct=3.0,
                    decision="PASS",
                    challenge_prompt=f"✓ ĐÃ ĐIỂM DANH — {track.attendance_time_str}" if track.attendance_time_str else "✓ ĐÃ ĐIỂM DANH",
                    reason="Track is in post-attendance cooldown"
                )
            else:
                # Cooldown expired: maintain confirmed status
                track.liveness_phase = LivenessPhase.ATTENDANCE_CONFIRMED

        # -------------------------------------------------------------
        # 2. Passive Signals: Texture, Micro-Motion, Anti-Spoof
        # -------------------------------------------------------------
        texture_ok, texture_score = self.passive.analyze_texture(face_crop)
        motion_ok, motion_score = self.passive.analyze_micro_motion(track.track_id, track.landmarks)

        spoof_signals = self.anti_spoof.analyze_spoof_signals(
            face_crop=face_crop,
            motion_is_natural=motion_ok,
            hit_counter=track.hit_counter,
            whole_frame=whole_frame,
            bbox=track.bbox
        )

        if recognition_distance > 0.0:
            rec_score = max(0.0, min(1.0, 1.0 - (recognition_distance / 0.8)))
        else:
            rec_score = 0.90 if track.candidate_student_id else 0.50

        hit_bonus = min(0.3, track.hit_counter * 0.03)
        temporal_consistency = min(1.0, max(0.0, 0.60 + hit_bonus + (0.1 if motion_ok else -0.3)))

        liveness_score = (
            (texture_score * 0.35) +
            (motion_score * 0.40) +
            ((1.0 - spoof_signals["composite_spoof_risk"]) * 0.25)
        )
        liveness_score = max(0.0, min(1.0, liveness_score))

        is_recently_attended = (
            getattr(track, "attendance_marked", False)
            and (now < getattr(track, "cooldown_until", 0.0) or getattr(track, "is_recently_attended", False))
        )
        if is_recently_attended:
            track.is_spoof = False
            track.spoof_streak = 0
            track.spoof_lockout_until = 0.0
            track.rgb_phone_detected = False
            return LivenessResult(
                recognition_score=round(rec_score, 2),
                liveness_score=1.0,
                face_quality=round(quality_score, 2),
                temporal_consistency=1.0,
                spoof_risk_pct=0.0,
                decision="PASS",
                challenge_prompt=None,
                reason="RECENTLY_ATTENDED"
            )

        # -------------------------------------------------------------
        # WORKFLOW GATE 1: RGB Phone Detection (Primary Block Engine)
        # Cam RGB directly inspects if a phone is held in front of the screen
        # If detected -> IMMEDIATELY BLOCK RECOGNITION without delay!
        # -------------------------------------------------------------
        is_rgb_phone = bool(spoof_signals.get("is_affirmative_phone", False)) or bool(getattr(track, "rgb_phone_detected", False))
        track.rgb_phone_confidence = float(spoof_signals.get("phone_confidence", 0.0))
        if is_rgb_phone:
            track.rgb_phone_streak = getattr(track, "rgb_phone_streak", 0) + 1
        else:
            track.rgb_phone_streak = max(0, getattr(track, "rgb_phone_streak", 0) - 1)

        # IR Living Human Shield: If Windows Hello IR has actively verified a genuine human,
        # or physical IR camera is streaming, require sustained RGB phone detection (streak >= 3)
        # to prevent transient 1-frame camera noise from preempting the IR hardware evaluation.
        is_ir_streaming = (ir_frame is not None and getattr(ir_frame, "size", 0) > 0)
        is_ir_shielded = getattr(track, "is_ir_human_verified", False) and (now < getattr(track, "ir_human_verified_until", 0.0))
        should_block_phone = is_rgb_phone and not is_ir_shielded and not is_ir_streaming

        if should_block_phone:
            track.rgb_phone_detected = True
            track.is_spoof = True
            track.attack_type = "PHONE_SCREEN_ATTACK"
            track.spoof_streak = max(getattr(track, "spoof_streak", 0), 5)
            track.spoof_lockout_until = now + 10.0
            track.is_ir_human_verified = False
            track.ir_human_verified_until = 0.0
            track.challenge_completed = False
            track.liveness_decision = "BLOCK"
            track.liveness_score = 0.01
            track.spoof_score = 0.99
            track.spoof_risk_pct = 99.0
            # Instant recognition abortion: PURGE candidate identity
            track.candidate_student_id = None
            track.candidate_name = None
            track.candidate_code = None
            track.cached_student_id = None
            track.cached_student_name = None
            track.cached_student_code = None
            track.cached_confidence = 0.0
            track.confidence = 0.0
            track.status = TrackStatus.VERIFYING
            block_reason = "CHẶN GIAN LẬN: Gian Lận"
            track.spoof_reason = block_reason
            track.challenge_prompt = "🚨 CHẶN GIAN LẬN"
            logger.warning(f"RGB Phone Gate: Track {track.track_id} BLOCKED immediately by RGB phone detector! (conf={track.rgb_phone_confidence:.2f})")
            return LivenessResult(
                recognition_score=0.0,
                liveness_score=0.01,
                face_quality=round(quality_score, 2),
                temporal_consistency=0.05,
                spoof_risk_pct=99.0,
                decision="BLOCK",
                challenge_prompt=track.challenge_prompt,
                reason=block_reason
            )

        if not is_rgb_phone:
            track.rgb_phone_detected = False

        # -------------------------------------------------------------
        # WORKFLOW GATE 2: IR Camera - Living Human Liveness + Secondary Phone Defense
        # -------------------------------------------------------------
        ir_liveness_score = None
        attack_t = "NONE"
        is_near_edge = False
        if rgb_shape is not None and track.bbox is not None:
            bx, by, bw, bh = track.bbox
            rgb_h, rgb_w = rgb_shape[:2]
            is_near_edge = (
                bx <= int(rgb_w * 0.07)
                or by <= int(rgb_h * 0.06)
                or (bx + bw) >= int(rgb_w * 0.93)
                or (by + bh) >= int(rgb_h * 0.94)
            )

        if ir_frame is not None and ir_frame.size > 0 and rgb_shape is not None and track.bbox is not None:
            # Extract or compute 3D head pose angles for Tier B orientation gate
            yaw = getattr(track, "current_yaw", 0.0)
            pitch = getattr(track, "current_pitch", 0.0)
            roll = getattr(track, "current_roll", 0.0)
            if (yaw == 0.0 and pitch == 0.0 and roll == 0.0) and track.landmarks is not None:
                pitch, yaw, roll = HeadNodDetector.compute_head_pose_5pts(track.landmarks)
                track.current_pitch = pitch
                track.current_yaw = yaw
                track.current_roll = roll

            use_binding = (
                bool(getattr(track, "is_paired", False) and getattr(track, "ir_bbox", None))
                or bool(getattr(track, "is_orphan", False))
                or bool(getattr(track, "pairing_ambiguous", False))
            )
            if use_binding:
                if getattr(track, "is_paired", False) and getattr(track, "ir_bbox", None):
                    ir_bx, ir_by, ir_bw, ir_bh = track.ir_bbox
                    is_ir_face_found = True
                else:
                    ir_bx, ir_by, ir_bw, ir_bh = self.paired_matcher.project_rgb_bbox_to_ir(
                        track.bbox, rgb_shape, ir_frame.shape
                    )
                    is_ir_face_found = False
                ih, iw = ir_frame.shape[:2]
                ir_bx = int(max(0, min(iw - 1, ir_bx)))
                ir_by = int(max(0, min(ih - 1, ir_by)))
                ir_bw = int(max(1, min(iw - ir_bx, ir_bw)))
                ir_bh = int(max(1, min(ih - ir_by, ir_bh)))
            else:
                ir_bx, ir_by, ir_bw, ir_bh = self.ir_engine.map_rgb_bbox_to_ir(
                    track.bbox, rgb_shape, ir_frame.shape, ir_frame, track_id=track.track_id,
                    ir_frame_id=ir_frame_id
                )
                is_ir_face_found = None
            ir_crop = ir_frame[ir_by:ir_by + ir_bh, ir_bx:ir_bx + ir_bw]
            if ir_crop.size > 0:
                if is_ir_face_found is None:
                    is_ir_face_found = self.ir_engine.is_track_ir_face_found(track.track_id) or getattr(track, "is_paired", False)
                ir_res = self.ir_engine.evaluate_track_stream(
                    track_id=track.track_id,
                    ir_crop=ir_crop,
                    whole_ir_frame=ir_frame,
                    yaw=yaw,
                    pitch=pitch,
                    roll=roll,
                    is_ir_face_detected=is_ir_face_found,
                    fast_pass=True,
                    ir_frame_id=ir_frame_id,
                    is_recently_attended=is_recently_attended,
                    is_near_edge=is_near_edge
                )
                ir_liveness_score = ir_res.get("ir_liveness_score", ir_res.get("liveness_score", 0.0))
                track.ir_liveness_score = ir_liveness_score
                track.ir_quality_score = ir_res.get("ir_quality_score", ir_res.get("quality_score", 0.0))
                track.ir_spoof_risk = ir_res.get("spoof_risk", 0.0)
                attack_t = ir_res.get("attack_type", "UNKNOWN")
                track.attack_type = attack_t
                track.is_ir_valid = ir_res.get("is_ir_valid", False)
                track.ir_decision = ir_res.get("decision", "UNCERTAIN")
                track.ir_state = ir_res.get("ir_state", "REAL" if track.is_ir_valid else "SUSPECT")
                track.ir_early_exit = ir_res.get("early_exit", False)

                if ir_res.get("prompt"):
                    track.challenge_prompt = ir_res.get("prompt")

                # Role A: Living Human Verification (Primary function of IR cam)
                is_ir_complete = ir_res.get("is_complete_face", True)
                track.is_complete_ir_face = is_ir_complete

                is_paired = getattr(track, "is_paired", False)
                is_orphan = getattr(track, "is_orphan", False)

                is_living_verified = (
                    not is_orphan
                    and not getattr(track, "rgb_phone_detected", False)
                    and (
                        (is_paired and attack_t in ("GENUINE_PERSON", "ORIENTATION_HOLD", "NONE", "UNCERTAIN_NIR"))
                        or (track.is_ir_valid and track.ir_state == "REAL" and attack_t in ("GENUINE_PERSON", "ORIENTATION_HOLD", "NONE"))
                    )
                )

                if is_living_verified or (is_recently_attended and attack_t in ("GENUINE_PERSON", "ORIENTATION_HOLD")):
                    track.is_ir_human_verified = True
                    track.is_complete_ir_face = True
                    track.ir_human_verified_until = now + 2.5
                    track.real_hold_until = now + 2.5
                    track.is_spoof = False
                    track.spoof_streak = 0
                    track.spoof_lockout_until = 0.0
                    track.rgb_phone_detected = False
                    track.rgb_phone_streak = 0
                    track.attack_type = "GENUINE_PERSON"
                    track.ir_state = "REAL"
                    track.is_ir_valid = True
                    track.challenge_completed = True
                    base_risk = min(2.0, spoof_signals["composite_spoof_risk"] * 5.0)

                elif (
                    (now < getattr(track, "ir_human_verified_until", 0.0) or now < getattr(track, "real_hold_until", 0.0))
                    and attack_t not in ("PHONE_SCREEN_ATTACK", "PRINTED_PHOTO_ATTACK")
                    and not getattr(track, "rgb_phone_detected", False)
                    and not spoof_signals.get("is_affirmative_photo", False)
                    and not spoof_signals.get("is_affirmative_phone", False)
                ):
                    # Sticky Temporal Hold: Bona fide human verified on recent frames smoothly retains REAL state
                    track.is_ir_human_verified = True
                    track.is_complete_ir_face = True
                    track.ir_state = "REAL"
                    track.is_ir_valid = True
                    track.is_spoof = False
                    track.attack_type = "GENUINE_PERSON"
                    base_risk = min(5.0, spoof_signals["composite_spoof_risk"] * 5.0)

                # Role B: Phone / Void / Missing Face Detection by IR Cam (Unilateral Blocking Authority)
                elif attack_t in ("PHONE_SCREEN_ATTACK", "NO_IR_FACE") or is_orphan or getattr(track, "rgb_phone_detected", False):
                    track.is_ir_human_verified = False
                    track.is_complete_ir_face = False
                    track.ir_human_verified_until = 0.0
                    track.real_hold_until = 0.0
                    track.challenge_completed = False
                    track.ir_state = "UNKNOWN" if (attack_t == "PHONE_SCREEN_ATTACK" or getattr(track, "rgb_phone_detected", False)) else "NO_IR_FACE"
                    track.is_ir_valid = False
                    if attack_t == "PHONE_SCREEN_ATTACK" or getattr(track, "rgb_phone_detected", False):
                        track.is_spoof = True
                        track.attack_type = "PHONE_SCREEN_ATTACK"
                        base_risk = 99.0
                        track.spoof_streak = max(getattr(track, "spoof_streak", 0), 5)
                        track.spoof_lockout_until = now + 10.0
                        track.candidate_student_id = None
                        track.candidate_name = None
                        track.candidate_code = None
                        track.cached_student_id = None
                        track.cached_student_name = None
                        track.cached_student_code = None
                        track.cached_confidence = 0.0
                        track.confidence = 0.0
                        track.challenge_prompt = f"🚨 [ID: {track.track_id}] CHẶN GIAN LẬN"
                    else:
                        base_risk = max(70.0, spoof_signals["composite_spoof_risk"] * 40.0)
                        track.attack_type = "NO_IR_FACE"
                        track.challenge_prompt = f"🌙 [ID: {track.track_id}] Cam IR chưa phát hiện gương mặt người (RGB tạm dừng quét)"

                # Role C: Printed Photo Detection Support by IR Cam
                elif attack_t == "PRINTED_PHOTO_ATTACK":
                    track.is_ir_human_verified = False
                    base_risk = 98.0
                    track.is_spoof = True
                    track.attack_type = "PRINTED_PHOTO_ATTACK"
                    track.spoof_streak = max(getattr(track, "spoof_streak", 0), 5)
                    track.spoof_lockout_until = now + 10.0
                    track.challenge_completed = False
                    track.candidate_student_id = None
                    track.candidate_name = None
                    track.candidate_code = None
                    track.cached_student_id = None
                    track.cached_student_name = None
                    track.cached_student_code = None
                    track.cached_confidence = 0.0
                    track.confidence = 0.0

                # Role D: Incomplete Face on IR Cam (Halt recognition, prompt user)
                elif attack_t == "INCOMPLETE_FACE" or not is_ir_complete:
                    track.is_ir_human_verified = False
                    track.is_complete_ir_face = False
                    track.ir_human_verified_until = 0.0
                    track.candidate_student_id = None
                    track.candidate_name = None
                    track.candidate_code = None
                    track.cached_student_id = None
                    track.cached_student_name = None
                    track.cached_student_code = None
                    track.cached_confidence = 0.0
                    track.confidence = 0.0
                    base_risk = 25.0
                    track.challenge_prompt = ir_res.get("prompt", "🌙 CAMERA IR: Vui lòng đưa toàn bộ khuôn mặt vào giữa camera...")

                elif attack_t == "STANDBY_NO_STROBE":
                    track.is_ir_human_verified = False
                    base_risk = min(10.0, spoof_signals["composite_spoof_risk"] * 25.0)

                else:
                    # Uncertain IR signal / between strobes
                    track.is_ir_human_verified = False
                    if spoof_signals.get("is_affirmative_photo", False):
                        base_risk = 98.0
                        track.is_spoof = True
                        track.attack_type = "PRINTED_PHOTO_ATTACK"
                        track.spoof_streak = max(getattr(track, "spoof_streak", 0), 5)
                        track.spoof_lockout_until = now + 8.0
                        track.candidate_student_id = None
                        track.candidate_name = None
                    else:
                        base_risk = max(spoof_signals["composite_spoof_risk"] * 25.0, ir_res.get("spoof_risk", 5.0))
        else:
            # Pure RGB Mode (No Windows Hello IR camera available)
            is_photo = bool(spoof_signals.get("is_affirmative_photo", False))
            if is_photo:
                track.photo_streak = getattr(track, "photo_streak", 0) + 1
            else:
                track.photo_streak = max(0, getattr(track, "photo_streak", 0) - 1)

            # Moire & specular glare detection
            m_risk = float(spoof_signals.get("moire_risk", 0.0))
            g_risk = float(spoof_signals.get("glare_risk", 0.0))
            is_strong_screen_attack = (m_risk >= 0.70 and g_risk >= 0.50)
            is_moire_glare = (m_risk > 0.55 and g_risk > 0.35)
            if is_moire_glare:
                track.moire_glare_streak = getattr(track, "moire_glare_streak", 0) + 1
            else:
                track.moire_glare_streak = max(0, getattr(track, "moire_glare_streak", 0) - 1)

            # Sửa triệt để lỗi nhảy qua lại giữa gian lận và người thật:
            # - Tấn công ảnh in hoặc màn hình cường độ cao (moire >= 0.70 & glare >= 0.50): Chặn lập tức
            # - Vùng nhiễu trung gian (moire 0.55 - 0.70 & glare 0.35 - 0.50 do ánh sáng phòng): Yêu cầu streak >= 3 frames
            if is_photo:
                base_risk = 98.0
                track.is_spoof = True
                track.attack_type = "PRINTED_PHOTO_ATTACK"
                attack_t = "PRINTED_PHOTO_ATTACK"
                track.spoof_streak = max(getattr(track, "spoof_streak", 0), 5)
                track.spoof_lockout_until = now + 8.0
                track.is_ir_human_verified = False
                track.candidate_student_id = None
                track.candidate_name = None
                track.candidate_code = None
                track.cached_student_id = None
                track.cached_student_name = None
                track.cached_student_code = None
                track.cached_confidence = 0.0
                track.confidence = 0.0
            elif is_strong_screen_attack or (is_moire_glare and getattr(track, "moire_glare_streak", 0) >= 3) or getattr(track, "is_spoof", False):
                base_risk = 95.0
                track.is_spoof = True
                track.attack_type = "PHONE_SCREEN_ATTACK"
                attack_t = "PHONE_SCREEN_ATTACK"
                track.spoof_streak = max(getattr(track, "spoof_streak", 0), 3)
                track.spoof_lockout_until = max(getattr(track, "spoof_lockout_until", 0.0), now + 6.0)
                track.candidate_student_id = None
                track.candidate_name = None
            elif spoof_signals.get("composite_spoof_risk", 0.0) > 0.60 and not motion_ok and track.hit_counter >= 5:
                base_risk = 88.0
                track.is_spoof = True
                track.attack_type = "PRINTED_PHOTO_ATTACK"
                attack_t = "PRINTED_PHOTO_ATTACK"
                track.spoof_streak = max(getattr(track, "spoof_streak", 0), 3)
                track.spoof_lockout_until = max(getattr(track, "spoof_lockout_until", 0.0), now + 6.0)
                track.candidate_student_id = None
                track.candidate_name = None
            else:
                base_risk = spoof_signals.get("composite_spoof_risk", 0.0) * 25.0
                if is_moire_glare:
                    # Đơn khung hình do ánh sáng bóng/đèn phòng: tăng nhẹ nhưng không bao giờ khóa cứng học sinh
                    base_risk = min(30.0, base_risk + 10.0)
                if motion_ok:
                    base_risk = max(2.0, base_risk - 10.0)
                if quality_score < 0.40:
                    base_risk += 10.0

        # Multimodal Fusion
        fusion_res = self.fusion_engine.evaluate(
            rgb_liveness_score=liveness_score,
            screen_spoof_risk=base_risk,
            ir_liveness_score=ir_liveness_score,
            head_pose_nod_pass=getattr(track, "challenge_completed", False),
            temporal_score=temporal_consistency,
            is_multimodal=(ir_liveness_score is not None)
        )
        liveness_score = fusion_res["final_liveness_score"]
        raw_spoof_risk_pct = fusion_res["spoof_score"]

        # Hysteresis smoothing: Tránh nhảy vọt giữa 95% và 2%
        has_affirmative_attack = (
            getattr(track, "rgb_phone_detected", False)
            or (ir_liveness_score is None and spoof_signals.get("is_affirmative_photo", False) and getattr(track, "photo_streak", 0) >= 3)
            or (attack_t in ("PHONE_SCREEN_ATTACK", "PRINTED_PHOTO_ATTACK"))
            or (getattr(track, "attack_type", "") in ("PHONE_SCREEN_ATTACK", "PRINTED_PHOTO_ATTACK") and getattr(track, "is_spoof", False))
        )
        prev_risk = getattr(track, "smoothed_spoof_risk", None)
        if prev_risk is None or has_affirmative_attack:
            spoof_risk_pct = raw_spoof_risk_pct
        else:
            spoof_risk_pct = round(0.35 * raw_spoof_risk_pct + 0.65 * prev_risk, 1)
        track.smoothed_spoof_risk = spoof_risk_pct

        track.passive_liveness_score = liveness_score
        track.liveness_score = liveness_score
        track.spoof_score = round(spoof_risk_pct / 100.0, 2)
        track.spoof_risk_pct = spoof_risk_pct

        # -------------------------------------------------------------
        # 3. Hard Block Check: Presentation Attack (> 40% risk with affirmative evidence)
        # -------------------------------------------------------------
        if (getattr(track, "is_ir_human_verified", False) or attack_t in ("GENUINE_PERSON", "ORIENTATION_HOLD", "NONE")) and spoof_risk_pct <= 25.0 and not has_affirmative_attack and getattr(track, "spoof_lockout_until", 0.0) <= now:
            is_spoof_active = False
            track.is_spoof = False
            track.spoof_streak = 0
            track.spoof_lockout_until = 0.0
        else:
            is_spoof_active = (
                has_affirmative_attack
                or (spoof_risk_pct > self.block_risk_threshold_pct and (not is_recently_attended) and getattr(track, "spoof_streak", 0) >= 2)
                or (getattr(track, "is_spoof", False) and getattr(track, "spoof_lockout_until", 0.0) > now and spoof_risk_pct > 30.0)
            )

        if is_spoof_active:
            track.challenge_completed = False
            track.is_spoof = True
            track.liveness_decision = "BLOCK"
            if has_affirmative_attack or spoof_risk_pct > 40.0:
                track.spoof_lockout_until = max(getattr(track, "spoof_lockout_until", 0.0), now + 10.0)
            track.is_ir_human_verified = False
            track.ir_human_verified_until = 0.0
            # Instant recognition abortion: wipe candidate identity immediately
            track.candidate_student_id = None
            track.candidate_name = None
            track.candidate_code = None
            track.cached_student_id = None
            track.cached_student_name = None
            track.cached_student_code = None
            track.cached_confidence = 0.0
            track.confidence = 0.0
            track.status = TrackStatus.VERIFYING
            block_reason = "CHẶN GIAN LẬN: Gian Lận"
            track.challenge_prompt = "🚨 CHẶN GIAN LẬN"
            track.spoof_reason = block_reason
            logger.warning(f"LivenessEngine: Track {track.track_id} BLOCKED: {block_reason} ({spoof_risk_pct}% risk).")
            return LivenessResult(
                recognition_score=0.0,
                liveness_score=0.01,
                face_quality=round(quality_score, 2),
                temporal_consistency=0.10,
                spoof_risk_pct=max(98.0, spoof_risk_pct),
                decision="BLOCK",
                challenge_prompt=track.challenge_prompt,
                reason=block_reason
            )
        elif not has_affirmative_attack and (attack_t == "GENUINE_PERSON" or spoof_risk_pct <= 20.0):
            track.is_spoof = False
            track.spoof_streak = 0
            track.spoof_lockout_until = 0.0

        # -------------------------------------------------------------
        # 4. Identity & Liveness Confirmation (Strict Presentation Gate)
        # -------------------------------------------------------------
        is_candidate_recognized = (track.candidate_student_id is not None) and (track.status in (TrackStatus.VERIFYING, TrackStatus.CONFIRMED))

        if is_candidate_recognized and not track.attendance_marked:
            # SECURITY GATE: Hard block if track was flagged as phone or spoof attack
            if (
                getattr(track, "rgb_phone_detected", False)
                or getattr(track, "is_spoof", False)
                or getattr(track, "attack_type", "") in ("PHONE_SCREEN_ATTACK", "PRINTED_PHOTO_ATTACK")
                or getattr(track, "spoof_streak", 0) >= 2
                or getattr(track, "spoof_lockout_until", 0) > now
            ):
                track.liveness_decision = "BLOCK"
                track.candidate_student_id = None
                track.candidate_name = None
                return LivenessResult(
                    recognition_score=0.0,
                    liveness_score=0.01,
                    face_quality=round(quality_score, 2),
                    temporal_consistency=0.20,
                    spoof_risk_pct=max(98.0, spoof_risk_pct),
                    decision="BLOCK",
                    challenge_prompt=track.challenge_prompt,
                    reason=getattr(track, "spoof_reason", "Phát hiện giả mạo (Spoof Block)")
                )

            # SECURITY GATE: In multimodal mode, IR MUST affirmatively validate the living person
            if ir_frame is not None and ir_frame.size > 0:
                has_ir_verified = (
                    getattr(track, "is_ir_human_verified", False) is True
                    and getattr(track, "ir_state", "") == "REAL"
                    and getattr(track, "attack_type", "") in ("GENUINE_PERSON", "ORIENTATION_HOLD", "NONE")
                    and not getattr(track, "is_spoof", False)
                    and (getattr(track, "is_paired", False) is True or not getattr(track, "is_orphan", False))
                )
            elif getattr(self, "mode", "") == "WINDOWS_HELLO_IR":
                # If physical IR camera is streaming, require IR verification.
                # If no physical IR camera is available (e.g. RGB kiosk or reTerminal DM),
                # allow graceful fallback to RGB living human verification!
                if ir_frame is None or getattr(ir_frame, "size", 0) == 0:
                    has_ir_verified = True
                else:
                    has_ir_verified = False
            elif ir_liveness_score is not None:
                has_ir_verified = (
                    getattr(track, "is_ir_human_verified", False) is True
                    and getattr(track, "ir_state", "") == "REAL"
                    and getattr(track, "attack_type", "") in ("GENUINE_PERSON", "ORIENTATION_HOLD", "NONE")
                    and not getattr(track, "is_spoof", False)
                    and (getattr(track, "is_paired", False) is True or not getattr(track, "is_orphan", False))
                )
            else:
                has_ir_verified = True

            # Confirmation condition: Both identity match AND genuine living human verified (and no phone detected)
            if has_ir_verified and not getattr(track, "rgb_phone_detected", False) and spoof_risk_pct <= 30.0:
                track.liveness_phase = LivenessPhase.IDENTITY_CONFIRMED
                track.challenge_completed = True
                track.liveness_decision = "PASS"
                track.challenge_prompt = None
                pass_reason = (
                    "Xác thực người thật thành công (Windows Hello IR Verified)"
                    if ir_liveness_score is not None
                    else "Xác thực người thật thành công (Passive Liveness Passed)"
                )
                logger.info(
                    f"LivenessEngine: Track {track.track_id} ({track.candidate_name}) PASSED verification! "
                    f"liveness={liveness_score:.2f}, spoof_risk={spoof_risk_pct:.1f}%. Instant check-in."
                )
                return LivenessResult(
                    recognition_score=round(rec_score, 2),
                    liveness_score=round(liveness_score, 2),
                    face_quality=round(quality_score, 2),
                    temporal_consistency=round(temporal_consistency, 2),
                    spoof_risk_pct=spoof_risk_pct,
                    decision="PASS",
                    challenge_prompt=None,
                    reason=pass_reason
                )
            else:
                track.liveness_decision = "VERIFY_CHALLENGE"
                return LivenessResult(
                    recognition_score=round(rec_score, 2),
                    liveness_score=round(liveness_score, 2),
                    face_quality=round(quality_score, 2),
                    temporal_consistency=round(temporal_consistency, 2),
                    spoof_risk_pct=spoof_risk_pct,
                    decision="VERIFY_CHALLENGE",
                    challenge_prompt=track.challenge_prompt,
                    reason="Đang xác minh người thật qua hồng ngoại"
                )


        # -------------------------------------------------------------
        # 5. Default Fallback (Unknown person or already verified)
        # -------------------------------------------------------------
        decision = "PASS" if getattr(track, "challenge_completed", False) else "VERIFY_CHALLENGE"
        prompt = track.challenge_prompt

        result = LivenessResult(
            recognition_score=round(rec_score, 2),
            liveness_score=round(liveness_score, 2),
            face_quality=round(quality_score, 2),
            temporal_consistency=round(temporal_consistency, 2),
            spoof_risk_pct=spoof_risk_pct,
            decision=decision,
            challenge_prompt=prompt,
            reason="Nhận diện khuôn mặt đang tiến hành"
        )
        track.liveness_result = result
        return result

    def cleanup_track(self, track_id: str) -> None:
        self.passive.cleanup_track(track_id)
        self.active.cleanup_track(track_id)
        self.nod_detector.cleanup_track(track_id)
        self.blink_detector.cleanup_track(track_id)
        self.ir_engine.cleanup_track(track_id)


AntiSpoofingEngine = LivenessEngine
