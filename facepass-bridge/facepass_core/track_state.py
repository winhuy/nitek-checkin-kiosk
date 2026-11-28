"""
Antigravity Attendance System V3.0 - Track State
Section 9: Track-based multi-face processing states and candidate evidence history.
"""

import time
from enum import Enum
from typing import List, Tuple, Optional, Dict, Any
import numpy as np


class TrackStatus(Enum):
    NEW = "NEW"
    TRACKING = "TRACKING"
    VERIFYING = "VERIFYING"
    CONFIRMED = "CONFIRMED"
    AMBIGUOUS = "AMBIGUOUS"
    UNKNOWN = "UNKNOWN"
    LOST = "LOST"


class LivenessPhase(Enum):
    IDLE = "IDLE"
    DETECTING = "DETECTING"
    RECOGNIZING = "RECOGNIZING"
    IDENTITY_CONFIRMED = "IDENTITY_CONFIRMED"
    WAITING_FOR_NOD = "WAITING_FOR_NOD"
    NOD_DOWN = "NOD_DOWN"
    NOD_DETECTED = "NOD_DETECTED"
    WAITING_FOR_BLINK = "WAITING_FOR_NOD"  # Backward compatibility alias
    BLINK_DETECTED = "NOD_DETECTED"        # Backward compatibility alias
    LIVENESS_CONFIRMED = "LIVENESS_CONFIRMED"
    ATTENDANCE_CONFIRMED = "ATTENDANCE_CONFIRMED"
    COOLDOWN = "COOLDOWN"


class FaceTrack:
    def __init__(self, track_id: str, bbox: Tuple[int, int, int, int], landmarks: Optional[np.ndarray] = None):
        self.track_id: str = track_id
        self.bbox: Tuple[int, int, int, int] = bbox  # raw (x, y, w, h)
        self.smoothed_bbox: Tuple[int, int, int, int] = bbox  # smoothed (x, y, w, h)
        self.landmarks: Optional[np.ndarray] = landmarks
        self.smoothed_landmarks: Optional[np.ndarray] = landmarks.copy() if landmarks is not None else None
        self.status: TrackStatus = TrackStatus.NEW

        self.created_at: float = time.time()
        self.last_seen: float = time.time()
        self.lost_counter: int = 0
        self.hit_counter: int = 1

        # Motion & Smoothing parameters
        self.alpha: float = 0.45  # EMA smoothing factor
        self.velocity: Tuple[float, float] = (0.0, 0.0)  # (vx, vy)

        # Recognition & Temporal Confirmation Evidence
        self.candidate_student_id: Optional[int] = None
        self.candidate_name: Optional[str] = None
        self.candidate_code: Optional[str] = None
        self.confidence: float = 0.0
        self.liveness_score: float = 0.0

        # Multi-candidate disambiguation fields (Section 11, Twin / Look-alike disambiguation)
        self.top_candidates: List[Dict[str, Any]] = []
        self.ambiguity_reason: str = ""
        self.is_hard_negative: bool = False

        # Temporal history (stores (candidate_id, confidence, timestamp))
        self.history: List[Dict[str, Any]] = []
        self.last_embedding: Optional[np.ndarray] = None
        self.last_face_crop: Optional[np.ndarray] = None
        self.attendance_marked: bool = False
        self.attended_student_id: Optional[int] = None

        # Head Nod Liveness & Head Pose Telemetry
        self.liveness_phase: LivenessPhase = LivenessPhase.DETECTING
        self.baseline_pitch: Optional[float] = None
        self.current_pitch: float = 0.0
        self.current_yaw: float = 0.0
        self.current_roll: float = 0.0
        self.max_pitch_delta: float = 0.0
        self.nod_start_time: float = 0.0
        self.nod_duration: float = 0.0
        self.nod_retries: int = 0

        # Legacy fields for backward compatibility
        self.blink_start_time: float = 0.0
        self.blink_retries: int = 0
        self.current_ear: float = 0.0
        self.attendance_time_str: str = ""
        self.cooldown_until: float = 0.0
        self.challenge_prompt: Optional[str] = None

        self.blink_count: int = 0
        self.head_turn_completed: bool = False
        self.challenge_completed: bool = False
        self.passive_liveness_score: float = 1.0
        self.spoof_risk_pct: float = 0.0

        # Multimodal IR Liveness fields
        self.ir_liveness_score: Optional[float] = None
        self.ir_quality_score: Optional[float] = None
        self.ir_spoof_risk: float = 0.0
        self.liveness_decision: str = "PASS"
        self.liveness_result: Optional[Any] = None

        # Security & Fraud Detection (Phone Screen / Photo Attack)
        self.is_spoof: bool = False
        self.spoof_reason: str = ""
        self.spoof_score: float = 0.0
        self.spoof_streak: int = 0
        self.spoof_lockout_until: float = 0.0
        self.attack_type: str = ""

        # RGB Phone Detection (Primary Block Engine)
        self.rgb_phone_detected: bool = False
        self.rgb_phone_confidence: float = 0.0
        self.rgb_phone_streak: int = 0

        # Mask Detection
        self.is_masked: bool = False
        self.mask_confidence: float = 0.0
        self.mask_reason: str = ""
        self.mask_streak: int = 0

        # Recognition Cache & Decoupled Inference Rate (AI Optimization)
        self.cached_student_id: Optional[int] = None
        self.cached_student_code: Optional[str] = None
        self.cached_student_name: Optional[str] = None
        self.cached_confidence: float = 0.0
        self.cached_margin: float = 0.0
        self.cached_ambiguous: bool = False
        self.last_recognition_time: float = 0.0
        self.recognition_ttl: float = 0.60  # Cache valid for 600ms before re-evaluating
        self.last_quality_score: float = 0.0

        # 3-State IR Liveness: REAL, SUSPECT, UNKNOWN
        self.ir_state: str = "SUSPECT"
        self.ir_early_exit: bool = False
        self.ir_last_eval_time: float = 0.0
        self.is_ir_human_verified: bool = False
        self.ir_human_verified_until: float = 0.0
        self.attended_student_name: Optional[str] = None
        self.attended_time: float = 0.0
        self.is_recently_attended: bool = False

        self.outside_guide: bool = False

        # Paired-Face & Multi-Frame Evidence Queue (Veto + Positive Consensus)
        from facepass_core.temporal_evidence_queue import TemporalEvidenceQueue
        self.evidence_queue: TemporalEvidenceQueue = TemporalEvidenceQueue()
        self.is_paired: bool = False
        self.is_orphan: bool = False
        self.pairing_score: float = 0.0
        self.pairing_ambiguous: bool = False
        self.multi_hold_reason: str = ""
        self.ir_bbox: Optional[Tuple[int, int, int, int]] = None
        self.ir_track_id: Optional[str] = None  # Unified ID shared between RGB and IR cameras
        self.real_hold_until: float = 0.0
        self.last_paired_ir_bbox: Optional[Tuple[int, int, int, int]] = None
        self.ir_missed_frames: int = 0

    def is_recognition_cache_valid(self, current_time: float, current_quality: float) -> bool:
        """Returns True if cached recognition can be reused without neural network inference."""
        if self.candidate_student_id is None:
            return False
        # If track is still being verified (not yet CONFIRMED and not AMBIGUOUS), DO NOT cache!
        # Continuous verification is required so multi-frame consensus happens without delay!
        if self.status not in (TrackStatus.CONFIRMED, TrackStatus.AMBIGUOUS):
            return False
        # If quality dropped significantly (> 0.20), re-evaluate
        if current_quality < (self.last_quality_score - 0.20):
            return False
        # If cache TTL expired, re-evaluate
        if (current_time - self.last_recognition_time) > self.recognition_ttl:
            return False
        return True

    def set_recognition_cache(
        self,
        student_id: Optional[int],
        student_code: Optional[str],
        student_name: Optional[str],
        confidence: float,
        margin: float,
        is_ambiguous: bool,
        quality_score: float,
        timestamp: float,
        top_candidates: Optional[List[Dict[str, Any]]] = None,
        ambiguity_reason: str = "",
        is_hard_negative: bool = False
    ) -> None:
        self.cached_student_id = student_id
        self.cached_student_code = student_code
        self.cached_student_name = student_name
        self.cached_confidence = confidence
        self.cached_margin = margin
        self.cached_ambiguous = is_ambiguous
        self.last_quality_score = quality_score
        self.last_recognition_time = timestamp
        # Update current track candidate fields
        self.candidate_student_id = student_id
        self.candidate_code = student_code
        self.candidate_name = student_name
        self.confidence = confidence
        self.top_candidates = top_candidates or []
        self.ambiguity_reason = ambiguity_reason
        self.is_hard_negative = is_hard_negative

    @property
    def centroid(self) -> Tuple[float, float]:
        x, y, w, h = self.smoothed_bbox
        return (x + w / 2.0, y + h / 2.0)

    def predict_bbox(self) -> Tuple[int, int, int, int]:
        """Predicts position in next frame using velocity coasting."""
        x, y, w, h = self.smoothed_bbox
        vx, vy = self.velocity
        return (int(x + vx), int(y + vy), w, h)

    def update_bbox(self, bbox: Tuple[int, int, int, int], landmarks: Optional[np.ndarray] = None) -> None:
        # Calculate velocity
        vx = float(bbox[0] - self.bbox[0])
        vy = float(bbox[1] - self.bbox[1])
        self.velocity = (
            0.5 * vx + 0.5 * self.velocity[0],
            0.5 * vy + 0.5 * self.velocity[1]
        )

        self.bbox = bbox

        # EMA smoothing for jitter-free rendering
        sx = int(self.alpha * bbox[0] + (1.0 - self.alpha) * self.smoothed_bbox[0])
        sy = int(self.alpha * bbox[1] + (1.0 - self.alpha) * self.smoothed_bbox[1])
        sw = int(self.alpha * bbox[2] + (1.0 - self.alpha) * self.smoothed_bbox[2])
        sh = int(self.alpha * bbox[3] + (1.0 - self.alpha) * self.smoothed_bbox[3])
        self.smoothed_bbox = (sx, sy, sw, sh)

        if landmarks is not None:
            self.landmarks = landmarks
            if self.smoothed_landmarks is None or len(self.smoothed_landmarks) != len(landmarks):
                self.smoothed_landmarks = landmarks.copy()
            else:
                self.smoothed_landmarks = (
                    self.alpha * landmarks + (1.0 - self.alpha) * self.smoothed_landmarks
                )

        self.last_seen = time.time()
        self.lost_counter = 0
        self.hit_counter += 1

        if self.status == TrackStatus.NEW and self.hit_counter >= 2:
            self.status = TrackStatus.TRACKING

    def mark_missed(self) -> None:
        self.lost_counter += 1
        if self.lost_counter > 8:
            self.status = TrackStatus.LOST

    def add_evidence(
        self,
        candidate_id: Optional[int],
        student_code: Optional[str],
        student_name: Optional[str],
        confidence: float,
        liveness_score: float,
        face_crop: Optional[np.ndarray] = None,
        embedding: Optional[np.ndarray] = None
    ) -> None:
        self.history.append({
            "candidate_id": candidate_id,
            "student_code": student_code,
            "student_name": student_name,
            "confidence": confidence,
            "liveness_score": liveness_score,
            "timestamp": time.time()
        })
        # Keep recent window (last 10 observations)
        if len(self.history) > 10:
            self.history.pop(0)

        if face_crop is not None:
            self.last_face_crop = face_crop
        if embedding is not None:
            self.last_embedding = embedding

        self.candidate_student_id = candidate_id
        self.candidate_code = student_code
        self.candidate_name = student_name
        self.confidence = confidence
        self.liveness_score = liveness_score

    def reset_for_new_person(self) -> None:
        """
        Resets identity, liveness, and cooldown evidence when a different person enters this track,
        enabling instant recognition of consecutive students without waiting for cooldown.
        """
        self.status = TrackStatus.TRACKING
        self.candidate_student_id = None
        self.candidate_name = None
        self.candidate_code = None
        self.confidence = 0.0
        self.liveness_score = 0.0
        self.history.clear()
        self.last_embedding = None
        self.last_face_crop = None
        self.attendance_marked = False
        self.attended_student_id = None
        self.attendance_time_str = ""
        self.liveness_phase = LivenessPhase.DETECTING
        self.cooldown_until = 0.0
        self.challenge_prompt = None

        # Recognition Cache reset
        self.cached_student_id = None
        self.cached_student_code = None
        self.cached_student_name = None
        self.cached_confidence = 0.0
        self.cached_margin = 0.0
        self.cached_ambiguous = False
        self.last_recognition_time = 0.0
        self.last_quality_score = 0.0

        # Disambiguation & Hard Negative reset
        self.top_candidates = []
        self.ambiguity_reason = ""
        self.is_hard_negative = False

        # IR & Liveness Gate reset — CRITICAL: ALL spoof/attack state must be cleared
        # so that re-entry or next student does not inherit stale fraud state!
        self.ir_state = "SUSPECT"
        self.ir_early_exit = False
        self.is_ir_human_verified = False
        self.ir_human_verified_until = 0.0
        self.attended_student_name = None
        self.attended_time = 0.0
        self.is_recently_attended = False
        self.ir_liveness_score = None
        self.ir_spoof_risk = 0.0
        self.liveness_decision = "PASS"
        self.is_spoof = False
        self.spoof_streak = 0
        self.spoof_lockout_until = 0.0  # FIX: was not reset — caused re-entry lockout!
        self.attack_type = ""           # FIX: was not reset — caused is_spoofed_or_locked = True!
        self.spoof_reason = ""
        self.spoof_score = 0.0
        self.spoof_risk_pct = 0.0
        self.rgb_phone_detected = False
        self.rgb_phone_confidence = 0.0
        self.rgb_phone_streak = 0
        self.challenge_completed = False
        self.mask_streak = 0
        self.is_masked = False
        self.mask_confidence = 0.0
        self.mask_reason = ""
        self.outside_guide = False

        # Evidence queue & pairing reset
        if hasattr(self, "evidence_queue") and self.evidence_queue is not None:
            self.evidence_queue.reset()
        self.is_paired = False
        self.is_orphan = False
        self.pairing_score = 0.0
        self.pairing_ambiguous = False
        self.multi_hold_reason = ""
        self.ir_bbox = None
        self.ir_track_id = None
        self.real_hold_until = 0.0
        self.last_paired_ir_bbox = None
        self.ir_missed_frames = 0

        # Per-event reporting flags reset (prevent stale flags blocking new-person events)
        self._spoof_reported = False
        self._unknown_reported = False
        self._ambiguous_reported = False
