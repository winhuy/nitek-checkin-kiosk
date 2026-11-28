"""
Antigravity Attendance System V3.0 - Eye Blink Liveness Detector
Module: Liveness Verification — Chớp mắt để xác nhận
Accurately detects a single, genuine eye blink cycle (OPEN -> CLOSED -> OPEN)
using dual-eye Eye Aspect Ratio (EAR) and iris contrast analysis.
"""

import time
from enum import Enum
from typing import Tuple, Optional, Dict, Any
import numpy as np
import cv2


class BlinkState(Enum):
    IDLE = "IDLE"
    WAITING_OPEN = "WAITING_OPEN"
    OPEN = "OPEN"
    CLOSING = "CLOSING"
    CLOSED = "CLOSED"
    OPENING = "OPENING"
    BLINK_CONFIRMED = "BLINK_CONFIRMED"
    TIMED_OUT = "TIMED_OUT"


class EyeBlinkDetector:
    """
    Tracks and validates a complete, genuine blink cycle (OPEN -> CLOSED -> OPEN)
    for both eyes across consecutive frames with hysteresis thresholds and noise rejection.
    """
    def __init__(
        self,
        ear_open_threshold: float = 0.24,
        ear_closed_threshold: float = 0.14,
        min_closed_frames: int = 2,
        timeout_sec: float = 3.0,
        require_both_eyes: bool = True
    ):
        self.ear_open_threshold = ear_open_threshold
        self.ear_closed_threshold = ear_closed_threshold
        self.min_closed_frames = min_closed_frames
        self.timeout_sec = timeout_sec
        self.require_both_eyes = require_both_eyes

        # Per-track state dictionary: track_id -> dict
        self._track_states: Dict[str, Dict[str, Any]] = {}

    def start_verification(self, track_id: str) -> None:
        """Initializes blink verification state for a recognized student."""
        self._track_states[track_id] = {
            "state": BlinkState.WAITING_OPEN,
            "started_at": time.time(),
            "closed_frames": 0,
            "open_frames": 0,
            "ear_history": [],
            "retries": 0,
            "last_ear": 0.0,
            "left_ear": 0.0,
            "right_ear": 0.0
        }

    def reset_track(self, track_id: str) -> None:
        """Resets verification to allow retry if timed out."""
        if track_id in self._track_states:
            retries = self._track_states[track_id].get("retries", 0) + 1
            self._track_states[track_id] = {
                "state": BlinkState.WAITING_OPEN,
                "started_at": time.time(),
                "closed_frames": 0,
                "open_frames": 0,
                "ear_history": [],
                "retries": retries,
                "last_ear": 0.0,
                "left_ear": 0.0,
                "right_ear": 0.0
            }

    def cleanup_track(self, track_id: str) -> None:
        if track_id in self._track_states:
            del self._track_states[track_id]

    def has_track(self, track_id: str) -> bool:
        return track_id in self._track_states

    def get_state(self, track_id: str) -> BlinkState:
        if track_id not in self._track_states:
            return BlinkState.IDLE
        return self._track_states[track_id]["state"]

    def compute_single_eye_ear(self, eye_patch: np.ndarray) -> float:
        """
        Computes the Eye Aspect Ratio (EAR) metric on an isolated eye patch.
        Combines vertical aperture ratio and iris contrast ratio.
        """
        if eye_patch is None or eye_patch.size == 0:
            return 0.0

        if len(eye_patch.shape) == 3:
            gray = cv2.cvtColor(eye_patch, cv2.COLOR_BGR2GRAY)
        else:
            gray = eye_patch

        h, w = gray.shape
        if h < 4 or w < 4:
            return 0.0

        # 1. Vertical Aperture Analysis
        # Extract central 50% horizontal strip
        w_start = int(w * 0.25)
        w_end = int(w * 0.75)
        center_strip = gray[:, w_start:w_end]

        # Compute vertical Sobel gradient (edges between eyelid skin and eye aperture)
        sobel_y = cv2.Sobel(center_strip, cv2.CV_32F, 0, 1, ksize=3)
        mean_grad = np.mean(np.abs(sobel_y), axis=1)

        # In an open eye, there are distinct upper and lower eyelid edge peaks
        if len(mean_grad) >= 4:
            peaks = np.where(mean_grad > np.mean(mean_grad))[0]
            if len(peaks) >= 2:
                aperture_h = float(peaks[-1] - peaks[0])
            else:
                aperture_h = float(h * 0.4)
        else:
            aperture_h = float(h * 0.2)

        aperture_ratio = min(1.0, max(0.0, aperture_h / float(w)))

        # 2. Iris vs Sclera Contrast Analysis
        # When eye is open: central pupil/iris is dark, left/right corners are lighter
        center_box = gray[h // 4 : 3 * h // 4, w // 3 : 2 * w // 3]
        left_corner = gray[:, : w // 4]
        right_corner = gray[:, 3 * w // 4 :]

        if center_box.size > 0 and left_corner.size > 0 and right_corner.size > 0:
            c_val = float(np.mean(center_box))
            corner_val = float((np.mean(left_corner) + np.mean(right_corner)) / 2.0)
            iris_contrast = max(0.0, (corner_val - c_val) / (corner_val + c_val + 1e-5))
        else:
            iris_contrast = 0.0

        # Composite EAR metric [0.0 - 1.0]
        # Open eyes typically measure 0.26 - 0.45; closed eyes drop to 0.05 - 0.15
        ear = (aperture_ratio * 0.55) + (iris_contrast * 0.45)
        return float(np.clip(ear, 0.0, 1.0))

    def extract_eye_patches(
        self,
        face_crop: np.ndarray,
        landmarks: np.ndarray,
        face_bbox: Optional[Tuple[int, int, int, int]] = None
    ) -> Tuple[Optional[np.ndarray], Optional[np.ndarray]]:
        """
        Extracts cropped patches for Right Eye and Left Eye.
        """
        if face_crop is None or landmarks is None or len(landmarks) < 2:
            return None, None

        re_pt = landmarks[0].copy()
        le_pt = landmarks[1].copy()

        # If landmarks are in full frame coordinates, convert to face_crop local coordinates
        if face_bbox is not None:
            bx, by, _, _ = face_bbox
            if re_pt[0] >= bx and re_pt[1] >= by:
                re_pt[0] -= bx
                re_pt[1] -= by
                le_pt[0] -= bx
                le_pt[1] -= by

        h_face, w_face = face_crop.shape[:2]
        eye_dist = max(10.0, float(np.linalg.norm(le_pt - re_pt)))

        patch_w = max(12, int(eye_dist * 0.35))
        patch_h = max(8, int(eye_dist * 0.25))

        def crop_patch(pt):
            cx, cy = int(pt[0]), int(pt[1])
            x1 = max(0, cx - patch_w // 2)
            y1 = max(0, cy - patch_h // 2)
            x2 = min(w_face, cx + patch_w // 2)
            y2 = min(h_face, cy + patch_h // 2)
            if x2 <= x1 or y2 <= y1:
                return None
            return face_crop[y1:y2, x1:x2]

        right_patch = crop_patch(re_pt)
        left_patch = crop_patch(le_pt)
        return right_patch, left_patch

    def update(
        self,
        track_id: str,
        face_crop: np.ndarray,
        landmarks: Optional[np.ndarray],
        face_bbox: Optional[Tuple[int, int, int, int]] = None
    ) -> Tuple[BlinkState, str, float, bool]:
        """
        Updates blink verification for the given track.
        Returns:
            - state: BlinkState enum
            - status_text: Formatted user-facing instruction or result
            - average_ear: current EAR score
            - blink_confirmed: True if a valid blink cycle was completed
        """
        if track_id not in self._track_states:
            self.start_verification(track_id)

        st = self._track_states[track_id]

        # Already completed
        if st["state"] == BlinkState.BLINK_CONFIRMED:
            return BlinkState.BLINK_CONFIRMED, "✓ XÁC NHẬN NGƯỜI THẬT", st["last_ear"], True

        # Check Timeout (default 3.0s)
        elapsed = time.time() - st["started_at"]
        if elapsed > self.timeout_sec:
            st["state"] = BlinkState.TIMED_OUT
            return BlinkState.TIMED_OUT, "⚠ Chưa phát hiện chớp mắt — Vui lòng thử lại", st["last_ear"], False

        # Extract eye patches and calculate EAR
        r_patch, l_patch = self.extract_eye_patches(face_crop, landmarks, face_bbox)
        if r_patch is None or l_patch is None:
            return st["state"], "CHỚP MẮT ĐỂ XÁC NHẬN", st["last_ear"], False

        right_ear = self.compute_single_eye_ear(r_patch)
        left_ear = self.compute_single_eye_ear(l_patch)
        avg_ear = round(float((right_ear + left_ear) / 2.0), 3)

        st["last_ear"] = avg_ear
        st["left_ear"] = right_ear
        st["right_ear"] = left_ear
        st["ear_history"].append(avg_ear)
        if len(st["ear_history"]) > 30:
            st["ear_history"].pop(0)

        curr_state = st["state"]

        # -------------------------------------------------------------
        # State Machine: WAITING_OPEN -> OPEN -> CLOSING -> CLOSED -> OPENING -> BLINK_CONFIRMED
        # -------------------------------------------------------------
        both_closed = (right_ear < self.ear_closed_threshold and left_ear < self.ear_closed_threshold) if self.require_both_eyes else (avg_ear < self.ear_closed_threshold)
        both_open = (right_ear >= self.ear_open_threshold and left_ear >= self.ear_open_threshold) if self.require_both_eyes else (avg_ear >= self.ear_open_threshold)

        # 1. WAITING_OPEN: Wait for initial clear open eyes
        if curr_state == BlinkState.WAITING_OPEN:
            if both_open:
                st["open_frames"] += 1
                st["state"] = BlinkState.OPEN
            else:
                st["open_frames"] = 0

        # 2. OPEN: Eyes confirmed open, awaiting blink initiation
        elif curr_state == BlinkState.OPEN:
            if both_closed:
                st["state"] = BlinkState.CLOSED
                st["closed_frames"] = 1
            elif avg_ear < ((self.ear_open_threshold + self.ear_closed_threshold) / 2.0):
                st["state"] = BlinkState.CLOSING

        # 3. CLOSING: Eyelids moving downwards
        elif curr_state == BlinkState.CLOSING:
            if both_closed:
                st["state"] = BlinkState.CLOSED
                st["closed_frames"] = 1
            elif both_open:
                # Flickered back to open without closing -> noise
                st["state"] = BlinkState.OPEN

        # 4. CLOSED: Must stay closed for at least min_closed_frames (e.g. 2 frames)
        elif curr_state == BlinkState.CLOSED:
            if both_closed:
                st["closed_frames"] += 1
            elif both_open:
                # Opened back up! Validate cycle criteria
                if st["closed_frames"] >= self.min_closed_frames:
                    st["state"] = BlinkState.BLINK_CONFIRMED
                    return BlinkState.BLINK_CONFIRMED, "✓ XÁC NHẬN NGƯỜI THẬT", avg_ear, True
                else:
                    # Noise rejection: Only closed for 1 single frame, reject as camera noise
                    st["state"] = BlinkState.OPEN
                    st["closed_frames"] = 0
            elif avg_ear > self.ear_closed_threshold:
                st["state"] = BlinkState.OPENING

        # 5. OPENING: Eyelids moving back up
        elif curr_state == BlinkState.OPENING:
            if both_open:
                if st["closed_frames"] >= self.min_closed_frames:
                    st["state"] = BlinkState.BLINK_CONFIRMED
                    return BlinkState.BLINK_CONFIRMED, "✓ XÁC NHẬN NGƯỜI THẬT", avg_ear, True
                else:
                    st["state"] = BlinkState.OPEN
                    st["closed_frames"] = 0
            elif both_closed:
                st["state"] = BlinkState.CLOSED
                st["closed_frames"] += 1

        # Format prompt
        status_text = "CHỚP MẮT ĐỂ XÁC NHẬN"
        return st["state"], status_text, avg_ear, False
