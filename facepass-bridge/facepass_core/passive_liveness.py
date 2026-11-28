"""
Antigravity Attendance System V3.0 - Passive Liveness Analysis
Section 12.1: Texture/frequency artifact analysis and temporal landmark micro-motion jitter.
"""

import cv2
import numpy as np
from typing import Tuple, List, Optional
from collections import deque


class PassiveLivenessDetector:
    def __init__(self, texture_var_min: float = 25.0, min_jitter: float = 0.3):
        self.texture_var_min = texture_var_min
        self.min_jitter = min_jitter
        # Landmark history per track for micro-motion analysis
        self._track_landmark_history: dict = {}

    def analyze_texture(self, face_crop: np.ndarray) -> Tuple[bool, float]:
        """
        Analyzes high-frequency texture distribution to detect printed photo or screen moire.
        Returns: (is_natural, texture_score [0.0 - 1.0])
        """
        if face_crop is None or face_crop.size == 0:
            return False, 0.0

        if len(face_crop.shape) == 3:
            gray = cv2.cvtColor(face_crop, cv2.COLOR_BGR2GRAY)
        else:
            gray = face_crop

        # High-pass filter via Gaussian blur subtraction
        blurred = cv2.GaussianBlur(gray, (7, 7), 0)
        high_freq = cv2.subtract(gray, blurred)
        variance = float(np.var(high_freq))

        # Screens or blurry prints have abnormally low high-frequency variance
        score = min(1.0, variance / (self.texture_var_min * 2.0))
        is_natural = variance >= self.texture_var_min
        return is_natural, round(score, 2)

    def analyze_micro_motion(self, track_id: str, landmarks: Optional[np.ndarray]) -> Tuple[bool, float]:
        """
        Checks for natural face micro-movements across consecutive frames.
        Completely frozen landmark patterns indicate a static printed photo or motionless cut-out.
        """
        if landmarks is None or len(landmarks) < 5:
            return True, 0.8  # Neutral if landmarks missing

        if track_id not in self._track_landmark_history:
            self._track_landmark_history[track_id] = deque(maxlen=8)

        history = self._track_landmark_history[track_id]
        history.append(landmarks.copy())

        if len(history) < 4:
            return True, 0.85  # Accumulating frames

        # Calculate variance of relative distances between landmarks
        # (Internal facial elasticity vs rigid motion)
        dist_variances = []
        # Distance between right eye (0) and left eye (1)
        eye_dists = [np.linalg.norm(lm[0] - lm[1]) for lm in history]
        # Distance between nose (2) and mouth center ((3+4)/2)
        nose_mouth_dists = [np.linalg.norm(lm[2] - (lm[3] + lm[4]) / 2.0) for lm in history]

        var_eye = float(np.var(eye_dists))
        var_nm = float(np.var(nose_mouth_dists))
        total_var = var_eye + var_nm

        # A living person's breathing/micro-expressions cause small variations
        jitter_score = min(1.0, total_var / (self.min_jitter * 2.0))
        is_natural = total_var >= (self.min_jitter * 0.1)

        return is_natural, round(jitter_score, 2)

    def cleanup_track(self, track_id: str) -> None:
        if track_id in self._track_landmark_history:
            del self._track_landmark_history[track_id]
