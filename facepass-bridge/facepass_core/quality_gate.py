"""
Antigravity Attendance System V3.0 - Face Quality Gate
Section 10: Blur, Brightness, Face Size, Yaw/Pitch Pose, Motion blur rejection.
"""

import cv2
import numpy as np
from typing import Tuple, List, Dict, Any


class FaceQualityGate:
    def __init__(
        self,
        min_size: int = 60,
        blur_threshold: float = 18.0,
        brightness_min: int = 15,
        brightness_max: int = 225,
    ):
        self.min_size = min_size
        self.blur_threshold = blur_threshold
        self.brightness_min = brightness_min
        self.brightness_max = brightness_max

    def evaluate(self, face_crop: np.ndarray, landmarks: np.ndarray = None) -> Tuple[bool, float, List[str]]:
        """
        Evaluates face crop quality.
        Returns: (is_passed, overall_quality_score [0.0 - 1.0], list_of_failure_reasons)
        """
        reasons = []
        scores = []

        if face_crop is None or face_crop.size == 0:
            return False, 0.0, ["Empty face crop"]

        h, w = face_crop.shape[:2]

        # 0. Aspect Ratio Guard — human faces are roughly portrait/square (0.55 < h/w < 1.7)
        #    Objects like monitors, bottles, patterned fabric fail this check.
        aspect = h / max(1, w)
        if aspect < 0.55 or aspect > 1.70:
            return False, 0.0, [f"Non-face aspect ratio ({aspect:.2f}): not a human face"]

        # 1. Face Size Check
        size_score = min(1.0, min(w, h) / (self.min_size * 1.5))
        if min(w, h) < self.min_size:
            reasons.append(f"Face too small ({w}x{h}px < {self.min_size}px)")
        scores.append(size_score)

        # Convert to grayscale for blur & brightness checks
        if len(face_crop.shape) == 3:
            gray = cv2.cvtColor(face_crop, cv2.COLOR_BGR2GRAY)
        else:
            gray = face_crop

        mean_brightness = float(np.mean(gray))

        # 2. Blur / Sharpness Check (Laplacian Variance)
        # Adaptively tolerate sensor noise / longer exposure times in low light (< 45 lux)
        eff_blur = self.blur_threshold * 0.70 if mean_brightness < 45.0 else self.blur_threshold
        laplacian_var = float(cv2.Laplacian(gray, cv2.CV_64F).var())
        blur_score = min(1.0, laplacian_var / (eff_blur * 2.0))
        if laplacian_var < eff_blur:
            reasons.append(f"Blurry face (sharpness {laplacian_var:.1f} < {eff_blur:.1f})")
        scores.append(blur_score)

        # 3. Brightness / Exposure Check
        if mean_brightness < self.brightness_min:
            if mean_brightness < 10.0:
                reasons.append(f"Too dark ({mean_brightness:.1f} < {self.brightness_min})")
            bright_score = max(0.40, mean_brightness / max(1.0, float(self.brightness_min)))
        elif mean_brightness > self.brightness_max:
            reasons.append(f"Too bright ({mean_brightness:.1f} > {self.brightness_max})")
            bright_score = max(0.0, (255 - mean_brightness) / (255 - self.brightness_max))
        else:
            bright_score = 1.0
        scores.append(bright_score)

        # 4. Pose / Landmark Geometry Check
        # [right_eye, left_eye, nose, mouth_r, mouth_l]
        pose_score = 1.0
        if landmarks is not None and len(landmarks) >= 5:
            re = landmarks[0]
            le = landmarks[1]
            nose = landmarks[2]
            mr = landmarks[3]
            ml = landmarks[4]

            dx = abs(le[0] - re[0])
            dy = abs(le[1] - re[1])

            # 4a. Tilt check
            if dx > 0:
                tilt_ratio = dy / dx
                if tilt_ratio > 0.45:
                    reasons.append("Head tilted excessively")
                    pose_score *= 0.6

            # 4b. Yaw check: nose should be roughly between eyes horizontally
            eye_mid_x = (re[0] + le[0]) / 2.0
            eye_dist = max(1.0, abs(le[0] - re[0]))
            nose_offset = abs(nose[0] - eye_mid_x) / eye_dist
            if nose_offset > 0.5:
                reasons.append("Head turned away from camera")
                pose_score *= 0.5

            # 4c. Geometry sanity — nose must be BELOW eye midpoint, mouth below nose
            #     Objects tend to have landmark coordinates scrambled across the face bbox
            eye_mid_y = (re[1] + le[1]) / 2.0
            mouth_mid_y = (mr[1] + ml[1]) / 2.0
            face_h_px = max(1, h)
            if nose[1] <= eye_mid_y:
                # Nose appears above eyes — definitely not a real face structure
                return False, 0.0, ["Invalid landmark geometry: nose above eyes (not a face)"]
            if mouth_mid_y <= nose[1]:
                # Mouth appears above nose — definitely not a real face structure
                return False, 0.0, ["Invalid landmark geometry: mouth above nose (not a face)"]

            # 4d. Inter-eye distance should be 20–65% of face width (real human proportion)
            eye_dist_ratio = eye_dist / max(1, w)
            if eye_dist_ratio < 0.18 or eye_dist_ratio > 0.72:
                reasons.append(f"Unusual eye distance ratio ({eye_dist_ratio:.2f}): possible non-face object")
                pose_score *= 0.5

        scores.append(pose_score)

        overall_score = float(np.mean(scores))
        is_passed = (len(reasons) == 0)

        return is_passed, round(overall_score, 2), reasons



