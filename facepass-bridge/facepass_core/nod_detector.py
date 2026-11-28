"""
Antigravity Attendance System V3.0 - Head Nod Liveness Detector
Module: Liveness Verification — Gật đầu 1 cái để xác nhận
Accurately detects a single genuine head nod cycle:
NEUTRAL (baseline pitch) -> NOD_DOWN (>= 8.0 deg for >= 2 frames) -> NOD_RETURN (<= 4.0 deg) -> NOD_CONFIRMED
Rejects static photos, single-frame glitches, look-up only, or head tilting without returning.
"""

import time
from enum import Enum
from typing import Tuple, Optional, Dict, Any, List
import numpy as np


class NodState(Enum):
    IDLE = "IDLE"
    NEUTRAL = "NEUTRAL"
    NOD_DOWN = "NOD_DOWN"
    NOD_RETURN = "NOD_RETURN"
    NOD_CONFIRMED = "NOD_CONFIRMED"
    TIMED_OUT = "TIMED_OUT"


class HeadNodDetector:
    """
    Tracks and validates a complete, genuine head nod movement cycle
    (NEUTRAL -> NOD_DOWN -> NOD_RETURN -> NOD_CONFIRMED) across consecutive frames
    using adaptive baseline pitch calibration, temporal streak validation,
    and noise rejection.
    """
    def __init__(
        self,
        nod_pitch_delta_min: float = 8.0,      # Minimum pitch drop in degrees to trigger NOD_DOWN
        nod_pitch_delta_max: float = 40.0,     # Maximum realistic pitch drop to avoid erratic tracking
        nod_return_tolerance: float = 4.0,     # Head must return to within baseline +/- tolerance
        nod_min_down_frames: int = 2,          # Must hold down state for at least 2 consecutive frames
        nod_min_duration: float = 0.20,        # Minimum duration in seconds for a natural nod
        nod_max_duration: float = 2.80,        # Maximum duration in seconds before timing out
        timeout_sec: float = 3.0,              # Max wait time for challenge completion
        baseline_warmup_frames: int = 2        # Number of neutral frames to establish baseline pitch
    ):
        self.nod_pitch_delta_min = nod_pitch_delta_min
        self.nod_pitch_delta_max = nod_pitch_delta_max
        self.nod_return_tolerance = nod_return_tolerance
        self.nod_min_down_frames = nod_min_down_frames
        self.nod_min_duration = nod_min_duration
        self.nod_max_duration = nod_max_duration
        self.timeout_sec = timeout_sec
        self.baseline_warmup_frames = baseline_warmup_frames

        # Per-track state dictionary: track_id -> dict
        self._track_states: Dict[str, Dict[str, Any]] = {}

    def start_verification(self, track_id: str) -> None:
        """Initializes head nod verification state for a recognized student."""
        self._track_states[track_id] = {
            "state": NodState.NEUTRAL,
            "started_at": time.time(),
            "baseline_samples": [],
            "baseline_pitch": None,
            "down_frames": 0,
            "down_start_time": 0.0,
            "max_pitch_delta": 0.0,
            "pitch_history": [],
            "retries": 0,
            "last_pitch": 0.0,
            "last_yaw": 0.0,
            "last_roll": 0.0,
            "is_valid_nod": False,
            "completed_at": 0.0
        }

    def reset_track(self, track_id: str) -> None:
        """Resets verification for retry if timed out."""
        retries = 0
        if track_id in self._track_states:
            retries = self._track_states[track_id].get("retries", 0) + 1

        self._track_states[track_id] = {
            "state": NodState.NEUTRAL,
            "started_at": time.time(),
            "baseline_samples": [],
            "baseline_pitch": None,
            "down_frames": 0,
            "down_start_time": 0.0,
            "max_pitch_delta": 0.0,
            "pitch_history": [],
            "retries": retries,
            "last_pitch": 0.0,
            "last_yaw": 0.0,
            "last_roll": 0.0,
            "is_valid_nod": False,
            "completed_at": 0.0
        }

    def cleanup_track(self, track_id: str) -> None:
        if track_id in self._track_states:
            del self._track_states[track_id]

    def has_track(self, track_id: str) -> bool:
        return track_id in self._track_states

    def get_state(self, track_id: str) -> NodState:
        if track_id not in self._track_states:
            return NodState.IDLE
        return self._track_states[track_id]["state"]

    @staticmethod
    def compute_head_pose_5pts(landmarks: np.ndarray) -> Tuple[float, float, float]:
        """
        Computes 3D head pose angles (pitch, yaw, roll) in degrees from 5 facial landmarks:
        Index 0: Right eye
        Index 1: Left eye
        Index 2: Nose tip
        Index 3: Right mouth corner
        Index 4: Left mouth corner

        The formulation uses face-axis vector projections:
        - Invariant to in-plane roll rotation.
        - Invariant to camera distance/face scale.
        - Robust on CPU (<0.05ms execution time).
        """
        if landmarks is None or len(landmarks) < 5:
            return 0.0, 0.0, 0.0

        re = np.array(landmarks[0], dtype=np.float32)
        le = np.array(landmarks[1], dtype=np.float32)
        nose = np.array(landmarks[2], dtype=np.float32)
        rm = np.array(landmarks[3], dtype=np.float32)
        lm = np.array(landmarks[4], dtype=np.float32)

        eye_mid = (re + le) / 2.0
        mouth_mid = (rm + lm) / 2.0
        eye_dist = float(np.linalg.norm(le - re))

        # Vertical face axis vector from eye_mid to mouth_mid
        face_v = mouth_mid - eye_mid
        face_h = float(np.linalg.norm(face_v))
        if face_h < 1e-4:
            return 0.0, 0.0, 0.0

        # Unit vector along facial vertical axis (pointing downwards from eyes to mouth)
        unit_v = face_v / face_h

        # Projection of nose along vertical axis
        nose_v = nose - eye_mid
        d_upper = float(np.dot(nose_v, unit_v))
        d_lower = face_h - d_upper

        # Pitch ratio: For a neutral frontal face, nose is roughly midway: (d_upper - d_lower) / face_h
        # When nodding down: nose shifts down towards mouth, d_upper increases, d_lower decreases.
        # pitch_deg > 0 indicates head tilted DOWN; pitch_deg < 0 indicates head tilted UP.
        pitch_ratio = (d_upper - d_lower) / max(1.0, face_h)
        pitch_deg = pitch_ratio * 45.0

        # Horizontal perpendicular axis (pointing towards left side of face in image coordinates)
        unit_h = np.array([unit_v[1], -unit_v[0]])
        d_yaw = float(np.dot(nose_v, unit_h))
        yaw_deg = (d_yaw / max(1.0, eye_dist)) * 60.0

        # Roll: 2D angle of the eye line relative to horizontal
        roll_rad = np.arctan2(float(le[1] - re[1]), float(le[0] - re[0]))
        roll_deg = float(np.degrees(roll_rad))

        return float(pitch_deg), float(yaw_deg), float(roll_deg)

    def update(
        self,
        track_id: str,
        landmarks: Optional[np.ndarray],
        face_crop: Optional[np.ndarray] = None,
        face_bbox: Optional[Tuple[int, int, int, int]] = None
    ) -> Tuple[NodState, str, float, bool, Dict[str, Any]]:
        """
        Updates the head nod state machine for a specific face track.

        Returns:
            (state, status_prompt, current_pitch, nod_passed, telemetry)
        """
        if track_id not in self._track_states:
            self.start_verification(track_id)

        st = self._track_states[track_id]
        now = time.time()
        elapsed = now - st["started_at"]

        # 1. Check if already confirmed
        if st["state"] == NodState.NOD_CONFIRMED:
            telemetry = {
                "pitch": st["last_pitch"],
                "yaw": st["last_yaw"],
                "roll": st["last_roll"],
                "baseline_pitch": st["baseline_pitch"] if st["baseline_pitch"] is not None else 0.0,
                "delta_pitch": 0.0,
                "max_pitch_delta": st["max_pitch_delta"],
                "duration": st["completed_at"] - st["started_at"]
            }
            return NodState.NOD_CONFIRMED, "✓ XÁC NHẬN NGƯỜI THẬT", st["last_pitch"], True, telemetry

        # 2. Check Timeout (3.0 seconds default)
        if elapsed > self.timeout_sec:
            st["state"] = NodState.TIMED_OUT
            telemetry = {
                "pitch": st["last_pitch"],
                "yaw": st["last_yaw"],
                "roll": st["last_roll"],
                "baseline_pitch": st["baseline_pitch"] if st["baseline_pitch"] is not None else 0.0,
                "delta_pitch": 0.0,
                "max_pitch_delta": st["max_pitch_delta"],
                "duration": elapsed
            }
            return NodState.TIMED_OUT, "⚠ Chưa phát hiện gật đầu — Vui lòng thử lại", st["last_pitch"], False, telemetry

        # 3. Calculate Head Pose Angles
        pitch, yaw, roll = self.compute_head_pose_5pts(landmarks)
        st["last_pitch"] = pitch
        st["last_yaw"] = yaw
        st["last_roll"] = roll
        st["pitch_history"].append((now, pitch))
        if len(st["pitch_history"]) > 30:
            st["pitch_history"].pop(0)

        # 4. Adaptive Pitch Baseline Calibration
        # Sample the first few frames while student is looking at the camera
        if st["baseline_pitch"] is None:
            st["baseline_samples"].append(pitch)
            if len(st["baseline_samples"]) >= self.baseline_warmup_frames:
                st["baseline_pitch"] = float(np.mean(st["baseline_samples"]))
            else:
                telemetry = {
                    "pitch": pitch,
                    "yaw": yaw,
                    "roll": roll,
                    "baseline_pitch": pitch,
                    "delta_pitch": 0.0,
                    "max_pitch_delta": 0.0,
                    "duration": elapsed
                }
                return NodState.NEUTRAL, "GẬT ĐẦU 1 CÁI ĐỂ XÁC NHẬN", pitch, False, telemetry

        baseline = st["baseline_pitch"]
        delta_pitch = pitch - baseline  # Positive when head tilts downward

        telemetry = {
            "pitch": round(pitch, 1),
            "yaw": round(yaw, 1),
            "roll": round(roll, 1),
            "baseline_pitch": round(baseline, 1),
            "delta_pitch": round(delta_pitch, 1),
            "max_pitch_delta": round(st["max_pitch_delta"], 1),
            "duration": round(elapsed, 2)
        }

        # 5. State Machine Transitions
        # State: NEUTRAL -> Waiting for head to nod down
        if st["state"] == NodState.NEUTRAL:
            if delta_pitch >= self.nod_pitch_delta_min and delta_pitch <= self.nod_pitch_delta_max:
                st["down_frames"] += 1
                st["max_pitch_delta"] = max(st["max_pitch_delta"], delta_pitch)
                if st["down_frames"] >= self.nod_min_down_frames:
                    st["state"] = NodState.NOD_DOWN
                    st["down_start_time"] = now
                    return NodState.NOD_DOWN, "🟡 Đang xác nhận...", pitch, False, telemetry
                else:
                    return NodState.NEUTRAL, "🟡 Đang xác nhận...", pitch, False, telemetry
            else:
                # Reset down frame streak if head didn't maintain down posture
                st["down_frames"] = max(0, st["down_frames"] - 1)

            return NodState.NEUTRAL, "GẬT ĐẦU 1 CÁI ĐỂ XÁC NHẬN", pitch, False, telemetry

        # State: NOD_DOWN -> Head is tilted down, waiting for head to return up towards baseline
        elif st["state"] == NodState.NOD_DOWN:
            st["max_pitch_delta"] = max(st["max_pitch_delta"], delta_pitch)
            telemetry["max_pitch_delta"] = round(st["max_pitch_delta"], 1)

            # Check if head has returned back to near baseline (return tolerance: <= 4.0 deg)
            if delta_pitch <= self.nod_return_tolerance:
                down_duration = now - st["down_start_time"]
                # Must satisfy max duration to prevent holding head down forever then returning
                if (self.nod_min_duration <= 0.0 or down_duration >= self.nod_min_duration) and down_duration <= self.nod_max_duration:
                    st["state"] = NodState.NOD_CONFIRMED
                    st["is_valid_nod"] = True
                    st["completed_at"] = now
                    telemetry["duration"] = round(now - st["started_at"], 2)
                    return NodState.NOD_CONFIRMED, "✓ XÁC NHẬN NGƯỜI THẬT", pitch, True, telemetry
                elif down_duration < self.nod_min_duration:
                    # Too rapid / single-frame spike: reset to neutral
                    st["state"] = NodState.NEUTRAL
                    st["down_frames"] = 0
                    return NodState.NEUTRAL, "GẬT ĐẦU 1 CÁI ĐỂ XÁC NHẬN", pitch, False, telemetry

            return NodState.NOD_DOWN, "🟡 Đang xác nhận...", pitch, False, telemetry

        return st["state"], "GẬT ĐẦU 1 CÁI ĐỂ XÁC NHẬN", pitch, False, telemetry
