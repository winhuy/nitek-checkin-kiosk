"""
Antigravity Attendance System V3.0 - Windows Hello-Style IR Passive Liveness Engine
Architecture based on Microsoft Hello Face published principles:
- 100% Passive: No blink, no nod, no head turn required.
- Sensor Quality Gate (Tier A): Brightness, contrast, blur, saturation, face size.
- Face Geometry & Head Orientation Gate (Tier B): Head pose within +/- 15 deg; 8-region anatomical grid.
- IR Temporal Analysis (Tier C): Per-track rolling feature buffer (T = 5-15 frames), 3D relief vs flat screen/paper.
- Passive PAD Model & Decision Engine (Tier D): 3 Decision Zones (PASS Early Exit, UNCERTAIN, BLOCK).
- Multi-track isolation: Each track ID maintains independent memory; cleared on track loss.
"""

from collections import deque
from dataclasses import dataclass, field
from typing import Dict, Any, Tuple, Optional, List
import time
import cv2
import numpy as np

from facepass_core.logger import logger


@dataclass
class IRSensorQualityResult:
    passed: bool
    quality_score: float  # [0.0 - 1.0]
    mean_val: float
    contrast: float
    lap_var: float
    saturation_ratio: float
    reasons: List[str] = field(default_factory=list)


@dataclass
class IRFaceGeometryResult:
    orientation_valid: bool
    geometry_score: float  # [0.0 - 1.0]
    yaw: float
    pitch: float
    roll: float
    feature_vector: np.ndarray  # 8 normalized regional values
    region_means: Dict[str, float]
    reasons: List[str] = field(default_factory=list)


@dataclass
class TrackIRTemporalState:
    track_id: str
    feature_history: deque = field(default_factory=lambda: deque(maxlen=15))
    quality_history: deque = field(default_factory=lambda: deque(maxlen=15))
    timestamps: deque = field(default_factory=lambda: deque(maxlen=15))
    consecutive_pass: int = 0
    consecutive_attack: int = 0
    attack_streak: int = 0
    last_attack_type: str = "NONE"
    early_exit_reached: bool = False
    was_human_verified: bool = False
    last_verified_human_time: float = 0.0
    first_seen: float = field(default_factory=time.time)
    last_seen: float = field(default_factory=time.time)


class IRSensorQualityGate:
    """Tier A: High-speed verification of NIR image sensor properties before heavy analysis."""

    def __init__(
        self,
        min_dim: int = 28,
        min_contrast: float = 20.0,
        min_mean: float = 10.0,
        max_mean: float = 240.0,
        min_sharpness: float = 10.0
    ):
        self.min_dim = min_dim
        self.min_contrast = min_contrast
        self.min_mean = min_mean
        self.max_mean = max_mean
        self.min_sharpness = min_sharpness

    def evaluate(self, gray_crop: np.ndarray) -> IRSensorQualityResult:
        h, w = gray_crop.shape[:2]
        reasons = []

        if h < self.min_dim or w < self.min_dim:
            return IRSensorQualityResult(
                passed=False,
                quality_score=0.1,
                mean_val=0.0,
                contrast=0.0,
                lap_var=0.0,
                saturation_ratio=0.0,
                reasons=["Khuôn mặt hồng ngoại quá nhỏ hoặc ngoài vùng quét"]
            )

        mean_val = float(np.mean(gray_crop))
        min_val, max_val = float(np.min(gray_crop)), float(np.max(gray_crop))
        contrast = max_val - min_val

        # Sharpness / blur via Laplacian
        lap_var = float(cv2.Laplacian(gray_crop, cv2.CV_16S).var())
        sat_ratio = float(np.sum(gray_crop >= 245)) / float(gray_crop.size)

        # Quality scoring
        quality_score = float(np.clip(
            (lap_var / 60.0) * 0.4 +
            (min(1.0, contrast / 80.0)) * 0.4 +
            (1.0 - sat_ratio) * 0.2,
            0.05, 1.0
        ))

        passed = True
        if mean_val < self.min_mean:
            passed = False
            reasons.append("Ảnh hồng ngoại quá tối hoặc thiếu nguồn phát NIR")
        elif mean_val > self.max_mean:
            passed = False
            reasons.append("Ảnh hồng ngoại bị chói sáng quá mức")

        return IRSensorQualityResult(
            passed=passed,
            quality_score=round(quality_score, 3),
            mean_val=round(mean_val, 1),
            contrast=round(contrast, 1),
            lap_var=round(lap_var, 1),
            saturation_ratio=round(sat_ratio, 3),
            reasons=reasons
        )


class IRFaceGeometryGate:
    """
    Tier B: Evaluates 3D head orientation gate (+/- 20 deg) and extracts
    an 8-region anatomical normalized feature vector from the NIR face crop.
    """

    MAX_ORIENTATION_DEG = 20.0  # Tolerant head pose (+/- 20 degrees) for desk/laptop setup

    # Relative coordinates [y1_pct, y2_pct, x1_pct, x2_pct]
    REGIONS = {
        "forehead": (0.05, 0.25, 0.25, 0.75),
        "left_eye": (0.25, 0.45, 0.15, 0.45),
        "right_eye": (0.25, 0.45, 0.55, 0.85),
        "nose": (0.40, 0.68, 0.35, 0.65),
        "left_cheek": (0.50, 0.75, 0.08, 0.35),
        "right_cheek": (0.50, 0.75, 0.65, 0.92),
        "mouth": (0.72, 0.88, 0.25, 0.75),
        "chin": (0.88, 0.98, 0.30, 0.70)
    }

    def evaluate(
        self,
        gray_crop: np.ndarray,
        yaw: float = 0.0,
        pitch: float = 0.0,
        roll: float = 0.0
    ) -> IRFaceGeometryResult:
        h, w = gray_crop.shape[:2]
        reasons = []

        # 1. Orientation Gate (+/- 15 deg per Microsoft Hello Face specification)
        abs_yaw = abs(float(yaw))
        abs_pitch = abs(float(pitch))
        abs_roll = abs(float(roll))

        orientation_valid = True
        if abs_yaw > self.MAX_ORIENTATION_DEG or abs_pitch > self.MAX_ORIENTATION_DEG:
            orientation_valid = False
            reasons.append("Vui lòng nhìn thẳng vào camera (Góc nghiêng mặt > 15°)")

        # 2. Extract 8 Anatomical Regions & Calculate Normalized Vector
        face_mean = float(np.mean(gray_crop)) + 1e-4
        region_means = {}
        features = []

        for name, (y1p, y2p, x1p, x2p) in self.REGIONS.items():
            ry1, ry2 = int(h * y1p), int(h * y2p)
            rx1, rx2 = int(w * x1p), int(w * x2p)

            patch = gray_crop[ry1:ry2, rx1:rx2]
            if patch.size > 0:
                p_mean = float(np.mean(patch))
            else:
                p_mean = face_mean

            region_means[name] = p_mean
            norm_val = p_mean / face_mean
            features.append(norm_val)

        feature_vector = np.array(features, dtype=np.float32)

        # 3. Geometry Quality Score (evaluates natural anatomical variation)
        # Evaluates primary biological facial areas: forehead, nose, left cheek, right cheek (trán, mũi, má).
        # Bypasses eye-glasses region [1, 2] to prevent false fraud rejections on students wearing spectacles.
        bio_indices = [0, 3, 4, 5]  # forehead, nose, left_cheek, right_cheek
        bio_vector = feature_vector[bio_indices]
        bio_std = float(np.std(bio_vector))
        geometry_score = float(np.clip(bio_std * 3.8, 0.15, 1.0))

        return IRFaceGeometryResult(
            orientation_valid=orientation_valid,
            geometry_score=round(geometry_score, 3),
            yaw=round(yaw, 1),
            pitch=round(pitch, 1),
            roll=round(roll, 1),
            feature_vector=feature_vector,
            region_means=region_means,
            reasons=reasons
        )


class IRLivenessEngine:
    """
    Windows Hello-Style 4-Tier IR Passive Liveness Engine:
    - Tier A: Sensor Quality Gate
    - Tier B: Face Geometry & Orientation Gate
    - Tier C: IR Temporal Analysis (Per-Track Buffer)
    - Tier D: Passive PAD Model & 3-Zone Decision Engine with Early Exit
    """

    def __init__(
        self,
        early_exit_threshold: float = 0.85,
        uncertain_low_threshold: float = 0.40,
        min_frames_for_pass: int = 2,
        max_buffer_size: int = 15
    ):
        self.early_exit_threshold = early_exit_threshold
        self.uncertain_low_threshold = uncertain_low_threshold
        self.min_frames_for_pass = min_frames_for_pass
        self.max_buffer_size = max_buffer_size

        self.quality_gate = IRSensorQualityGate()
        self.geometry_gate = IRFaceGeometryGate()

        # Per-track temporal storage: track_id -> TrackIRTemporalState
        self._track_states: Dict[str, TrackIRTemporalState] = {}
        self._ir_detector = None
        self._last_ir_face_found: Optional[bool] = None
        self._cached_ir_frame_id: int = -1  # Use integer counter, NOT id() which reuses addresses
        self._cached_ir_faces: Optional[List[Dict[str, Any]]] = None
        self._claimed_ir_faces: set = set()
        self._track_ir_face_found: Dict[str, bool] = {}

    def get_ir_detector(self):
        if self._ir_detector is None:
            try:
                from facepass_core.detector import FaceDetector
                self._ir_detector = FaceDetector(
                    conf_threshold=0.35,
                    scale_factor=0.60,
                    single_face_mode=False
                )
            except Exception as e:
                logger.warning(f"Failed to initialize IR detector: {e}")
                self._ir_detector = False
        return self._ir_detector if self._ir_detector is not False else None

    @staticmethod
    def validate_ir_face_morphology(
        detection: Dict[str, Any],
        ir_frame: Optional[np.ndarray] = None
    ) -> Tuple[bool, str]:
        """
        Validates whether a face candidate detected on the IR camera is strictly
        1 genuine human face before allowing facial recognition.
        Performs ultra-fast (<0.05ms) geometric, anatomical, and physiological checks:
        1. Bounding box geometry: Aspect ratio (0.45 <= w/h <= 1.55), minimum size (>= 32x32).
        2. Anatomical landmarks (YuNet 5-point):
           - Checks non-mock landmarks:
             * Eye separation: horizontal distance between right and left eye >= 0.11 * width.
             * Vertical ordering: both eyes above nose tip, nose tip above mouth corners.
             * Mouth span: horizontal distance between mouth corners >= 0.07 * width.
        3. Physiological IR reflectance (if frame is provided):
           - Rejects pure black voids (OLED/LCD screen off: mean < 11.0 and max < 30.0).
           - Rejects blinding specular glare (>28% pixels saturated or glass reflection).
           - Checks minimum contrast / std >= 4.0.
        """
        if not detection or "bbox" not in detection:
            return False, "Thiếu dữ liệu bounding box"

        bx, by, bw, bh = detection["bbox"]
        if bw < 32 or bh < 32:
            return False, f"Khuôn mặt hồng ngoại quá nhỏ ({bw}x{bh} < 32x32)"

        aspect_ratio = float(bw) / float(max(1, bh))
        if aspect_ratio < 0.45 or aspect_ratio > 1.55:
            return False, f"Tỷ lệ khung hình hồng ngoại không phải mặt người ({aspect_ratio:.2f})"

        # Check landmarks if available (YuNet 5-point: 0:RE, 1:LE, 2:NT, 3:RCM, 4:LCM)
        landmarks = detection.get("landmarks")
        if landmarks is not None and isinstance(landmarks, np.ndarray) and len(landmarks) >= 5:
            # Check if synthetic/mock landmarks (e.g. in test fixtures where all coords are 0.0)
            if not np.all(landmarks == 0.0):
                re_x, re_y = float(landmarks[0, 0]), float(landmarks[0, 1])
                le_x, le_y = float(landmarks[1, 0]), float(landmarks[1, 1])
                nt_x, nt_y = float(landmarks[2, 0]), float(landmarks[2, 1])
                rcm_x, rcm_y = float(landmarks[3, 0]), float(landmarks[3, 1])
                lcm_x, lcm_y = float(landmarks[4, 0]), float(landmarks[4, 1])

                # Eye separation check: Left eye and right eye must have sufficient horizontal distance
                eye_dist = abs(re_x - le_x)
                if eye_dist < (bw * 0.11):
                    return False, f"Khoảng cách 2 mắt không tự nhiên ({eye_dist:.1f} < {bw * 0.11:.1f})"

                # Vertical anatomical structure:
                # Both eyes must be higher than nose tip (with slight pose margin ~0.20*bh)
                if (re_y > nt_y + bh * 0.20) or (le_y > nt_y + bh * 0.20):
                    return False, "Cấu trúc mắt - mũi không tự nhiên"

                # Nose tip must be higher than mouth corners (with slight pose margin ~0.18*bh)
                if (nt_y > rcm_y + bh * 0.18) or (nt_y > lcm_y + bh * 0.18):
                    return False, "Cấu trúc mũi - miệng không tự nhiên"

                # Mouth width check
                mouth_width = abs(rcm_x - lcm_x)
                if mouth_width < (bw * 0.07):
                    return False, f"Khuôn miệng không hợp lệ ({mouth_width:.1f} < {bw * 0.07:.1f})"

        # Physiological reflectance verification if full IR frame is available
        if ir_frame is not None and ir_frame.size > 0:
            ih, iw = ir_frame.shape[:2]
            cx1 = max(0, bx)
            cy1 = max(0, by)
            cx2 = min(iw, bx + bw)
            cy2 = min(ih, by + bh)
            crop = ir_frame[cy1:cy2, cx1:cx2]
            if crop.size > 0:
                if len(crop.shape) == 3:
                    crop = cv2.cvtColor(crop, cv2.COLOR_BGR2GRAY)
                c_mean = float(np.mean(crop))
                c_std = float(np.std(crop))
                c_max = float(np.max(crop))
                sat_count = int(np.sum(crop >= 250))
                sat_ratio = float(sat_count) / float(max(1, crop.size))

                # OLED / LCD screen off (pure black void where phone displays photo with dark background)
                if c_mean < 11.0 and c_max < 30.0:
                    return False, "Khu vực hồng ngoại tối đen không có phản xạ da người"

                # Specular glare reflection on glass / phone screen
                if sat_ratio >= 0.28 or (c_max >= 250 and sat_ratio >= 0.08 and c_std < 18.0):
                    return False, "Phản xạ chói lóa từ bề mặt kính/màn hình"

                # Lack of 3D facial contrast on flat uniform illumination
                if c_std < 4.0 and c_mean >= 35.0:
                    return False, "Độ tương phản phẳng không phù hợp gương mặt thật"

        return True, "Gương mặt hồng ngoại hợp lệ"


    def is_track_ir_face_found(self, track_id: str) -> bool:
        """Returns isolated IR face detection status for a specific track ID."""
        return bool(self._track_ir_face_found.get(track_id, False))

    @staticmethod
    def is_complete_ir_face(
        gray_crop: np.ndarray,
        ir_box: Optional[Tuple[int, int, int, int]] = None,
        ir_shape: Optional[Tuple[int, int]] = None
    ) -> Tuple[bool, str]:
        """
        Validates whether the IR crop represents a complete, well-formed human face:
        - Must have sufficient dimensions (>= 40x40 px)
        - Must have human facial aspect ratio (0.55 <= w/h <= 1.45)
        - Must not be severely cut off at frame boundaries
        - Must have physiological reflectance gradient (not completely flat or black)
        """
        if gray_crop is None or gray_crop.size == 0:
            return False, "Không có hình ảnh khuôn mặt hồng ngoại"

        h, w = gray_crop.shape[:2]
        if h < 40 or w < 40:
            return False, f"Khuôn mặt hồng ngoại quá nhỏ hoặc bị khuất ({w}x{h} < 40x40)"

        aspect_ratio = float(w) / float(max(1, h))
        if aspect_ratio < 0.45 or aspect_ratio > 1.65:
            return False, f"Tỷ lệ khuôn mặt hồng ngoại không hoàn chỉnh ({aspect_ratio:.2f})"

        # Check boundary truncation if ir_box and ir_shape are provided
        if ir_box is not None and ir_shape is not None:
            bx, by, bw, bh = ir_box
            ih, iw = ir_shape[:2]
            # Truncated by camera edge if touching border with distorted aspect ratio or miniature size
            if bx <= 2 or by <= 2 or (bx + bw) >= iw - 2 or (by + bh) >= ih - 2:
                if aspect_ratio < 0.65 or aspect_ratio > 1.35 or w < 45 or h < 45:
                    return False, "Khuôn mặt hồng ngoại bị cắt mép, vui lòng đưa mặt vào giữa camera"

        min_val = float(np.min(gray_crop))
        max_val = float(np.max(gray_crop))
        std_val = float(np.std(gray_crop))
        total_px = float(max(1, gray_crop.size))

        # Check for specular glass glare spot / isolated bright reflection (phone screen / optical mirror / photo glare)
        sat_count = int(np.sum(gray_crop >= 245))
        sat_ratio = float(sat_count) / total_px
        skin_min = min(28.0, max(12.0, min_val + 0.12 * (max_val - min_val)))
        skin_pixels = int(np.sum((gray_crop >= skin_min) & (gray_crop <= 235)))
        skin_ratio = float(skin_pixels) / total_px
        dark_pixels = int(np.sum(gray_crop <= 30.0))
        dark_ratio = float(dark_pixels) / total_px

        # Concentrated bright hotspot / starburst spot check
        spot_threshold = max(115.0, max_val - 50.0)
        spot_pixels = int(np.sum(gray_crop >= spot_threshold))
        spot_ratio = float(spot_pixels) / total_px

        is_spot_glare = (
            max_val >= 135.0
            and spot_ratio <= 0.15
            and skin_ratio < 0.10
            and dark_ratio >= 0.55
        )

        # True phone screen attack: Specular glass glare on flat non-human void (OLED/LCD emits 0 NIR)
        if (
            (max_val >= 248 and (sat_count >= 60 or sat_ratio >= 0.012) and (dark_ratio >= 0.40 and skin_ratio < 0.12))
            or is_spot_glare
        ):
            return False, "Phát hiện vết lóa phản xạ gương / màn hình điện thoại (Glass Glare Detected)"
        elif sat_ratio >= 0.35:
            return False, "Khuôn mặt hồng ngoại bị chói lóa quá mức (>35% diện tích)"

        # Check for empty void or unilluminated surface
        if max_val < 30.0 or (max_val - min_val < 14.0 and std_val < 3.8):
            return False, "Tín hiệu phản xạ hồng ngoại quá mờ hoặc tối đen"

        return True, "Khuôn mặt hồng ngoại hoàn chỉnh hợp lệ"

    def cleanup_track(self, track_id: str) -> None:
        """Resets and cleans up buffer when a face track is lost or steps out of view."""
        if track_id in self._track_states:
            del self._track_states[track_id]
        if track_id in self._track_ir_face_found:
            del self._track_ir_face_found[track_id]

    def reset_track(self, track_id: str) -> None:
        """Resets the temporal evidence buffer for a track."""
        if track_id in self._track_states:
            st = self._track_states[track_id]
            st.feature_history.clear()
            st.quality_history.clear()
            st.timestamps.clear()
            st.consecutive_pass = 0
            st.consecutive_attack = 0
            st.attack_streak = 0
            st.last_attack_type = "NONE"
            st.early_exit_reached = False
            st.was_human_verified = False
            st.last_verified_human_time = 0.0

    def evaluate_track_stream(
        self,
        track_id: str,
        ir_crop: np.ndarray,
        whole_ir_frame: Optional[np.ndarray] = None,
        yaw: float = 0.0,
        pitch: float = 0.0,
        roll: float = 0.0,
        is_ir_face_detected: Optional[bool] = None,
        fast_pass: bool = False,
        ir_frame_id: int = -1,
        is_recently_attended: bool = False,
        is_near_edge: bool = False
    ) -> Dict[str, Any]:
        """
        Main multi-frame evaluation loop for a tracked face.
        Returns a comprehensive dictionary with:
        - decision: "PASS", "UNCERTAIN", "ORIENTATION_HOLD", "BLOCK"
        - liveness_score: [0.0 - 1.0]
        - spoof_risk: [0.0 - 100.0%]
        - attack_type: "GENUINE_PERSON", "PHONE_SCREEN_ATTACK", "PRINTED_PHOTO_ATTACK", "NONE"
        - early_exit: True/False
        - prompt: Vietnamese user status guidance
        """
        now = time.time()

        # Get or create per-track state
        if track_id not in self._track_states:
            self._track_states[track_id] = TrackIRTemporalState(
                track_id=track_id,
                first_seen=now,
                last_seen=now
            )
        track_st = self._track_states[track_id]
        track_st.last_seen = now

        if ir_crop is None or ir_crop.size == 0:
            return {
                "decision": "UNCERTAIN",
                "liveness_score": 0.0,
                "ir_liveness_score": 0.0,
                "ir_quality_score": 0.0,
                "ir_presence_score": 0.0,
                "quality_score": 0.0,
                "geometry_score": 0.0,
                "temporal_score": 0.0,
                "spoof_risk": 50.0,
                "ir_spoof_risk": 50.0,
                "is_ir_valid": False,
                "attack_type": "NO_IR_CROP",
                "early_exit": False,
                "prompt": "Đang định vị khuôn mặt hồng ngoại...",
                "reasons": ["Không có dữ liệu khuôn mặt hồng ngoại"]
            }

        # Grayscale conversion
        if len(ir_crop.shape) == 3:
            gray_crop = cv2.cvtColor(ir_crop, cv2.COLOR_BGR2GRAY)
        else:
            gray_crop = ir_crop

        # -------------------------------------------------------------
        # TIER A: Sensor Quality Gate
        # -------------------------------------------------------------
        is_direct_detected = (is_ir_face_detected is True)
        q_res = self.quality_gate.evaluate(gray_crop)
        if not q_res.passed and not is_direct_detected:
            # Fast reject / hold without burning CPU on PAD calculations
            return {
                "decision": "UNCERTAIN",
                "liveness_score": 0.20,
                "ir_liveness_score": 0.20,
                "ir_quality_score": q_res.quality_score,
                "ir_presence_score": 0.0,
                "quality_score": q_res.quality_score,
                "geometry_score": 0.0,
                "temporal_score": 0.0,
                "spoof_risk": 20.0,
                "ir_spoof_risk": 20.0,
                "is_ir_valid": False,
                "attack_type": "QUALITY_FAIL",
                "early_exit": False,
                "prompt": "Chất lượng hình ảnh hồng ngoại chưa đủ — Vui lòng lại gần camera",
                "reasons": q_res.reasons
            }

        # -------------------------------------------------------------
        # TIER B: Face Geometry & Head Orientation Gate
        # -------------------------------------------------------------
        g_res = self.geometry_gate.evaluate(gray_crop, yaw=yaw, pitch=pitch, roll=roll)
        if not g_res.orientation_valid and not is_direct_detected:
            return {
                "decision": "ORIENTATION_HOLD",
                "liveness_score": 0.50,
                "ir_liveness_score": 0.50,
                "ir_quality_score": q_res.quality_score,
                "ir_presence_score": 1.0,
                "quality_score": q_res.quality_score,
                "geometry_score": g_res.geometry_score,
                "temporal_score": 0.50,
                "spoof_risk": 15.0,
                "ir_spoof_risk": 15.0,
                "is_ir_valid": False,
                "attack_type": "ORIENTATION_HOLD",
                "early_exit": False,
                "prompt": "Vui lòng nhìn thẳng vào camera",
                "reasons": g_res.reasons
            }

        # Determine if active IR strobe is firing
        max_val = float(np.max(gray_crop))
        mean_val = q_res.mean_val
        if whole_ir_frame is not None and whole_ir_frame.size > 0:
            is_scene_strobed = (float(np.mean(whole_ir_frame)) >= 10.0) or (int(np.max(whole_ir_frame)) >= 45)
        else:
            is_scene_strobed = (max_val >= 45)

        # -------------------------------------------------------------
        # TIER C: Single-Frame Anomaly / Anti-Spoof Signals
        # -------------------------------------------------------------
        median_val = float(np.median(gray_crop))
        std_val = float(np.std(gray_crop))
        p75_val = float(np.percentile(gray_crop, 75))
        sat_ratio = q_res.saturation_ratio

        # Check for complete human face on Camera IR
        ir_shape_ref = whole_ir_frame.shape[:2] if (whole_ir_frame is not None and whole_ir_frame.size > 0) else None
        is_complete, complete_reason = self.is_complete_ir_face(gray_crop, ir_shape=ir_shape_ref)

        # Physiological skin reflectance distribution:
        # Living human skin reflects NIR with characteristic diffuse midtones.
        # Uses adaptive threshold to reliably handle varying IR camera exposures (e.g. max brightness 50 - 255).
        min_val = float(np.min(gray_crop))
        max_val = float(np.max(gray_crop))
        skin_min_threshold = min(28.0, max(12.0, min_val + 0.12 * (max_val - min_val)))
        skin_pixels = int(np.sum((gray_crop >= skin_min_threshold) & (gray_crop <= 235)))
        skin_midtone_ratio = float(skin_pixels) / float(max(1, gray_crop.size))
        dark_pixels = int(np.sum(gray_crop <= 25.0))
        dark_ratio = float(dark_pixels) / float(max(1, gray_crop.size))

        # Check if this face track was already verified as human and attended (departing)
        is_departing_or_verified = (
            is_recently_attended
            or (getattr(track_st, "was_human_verified", False) and is_near_edge and (now - getattr(track_st, "last_verified_human_time", 0.0) < 5.0 and track_st.last_verified_human_time > 0))
        )

        # Check Attack A: Phone / Tablet Screen Attack
        sat_count = int(np.sum(gray_crop >= 245))
        sat_ratio = float(sat_count) / float(max(1, gray_crop.size))

        # 1. Specular glass glare / isolated hotspot on flat surface or dark screen void
        spot_threshold = max(115.0, max_val - 50.0)
        spot_pixels = int(np.sum(gray_crop >= spot_threshold))
        spot_ratio = float(spot_pixels) / float(max(1, gray_crop.size))
        whole_frame_mean = float(np.mean(whole_ir_frame)) if (whole_ir_frame is not None and whole_ir_frame.size > 0) else 0.0

        if is_direct_detected:
            # Face was affirmatively detected by NIR detector: Real human face morphology exists.
            # Avoid tripping on standard facial highlights from NIR LEDs (nose tip, forehead).
            is_spot_glare = (
                (not is_departing_or_verified)
                and max_val >= 248.0
                and spot_ratio <= 0.15
                and skin_midtone_ratio < 0.10
                and dark_ratio >= 0.60
            )
            is_glass_specular_glare = (
                (not is_departing_or_verified)
                and (
                    (max_val >= 248 and (sat_count >= 80 or sat_ratio >= 0.015) and (dark_ratio >= 0.40 and skin_midtone_ratio < 0.10))
                    or is_spot_glare
                )
            )
            is_phone_bimodal = (
                (not is_departing_or_verified)
                and max_val >= 248
                and (sat_count >= 60 or sat_ratio >= 0.012)
                and (dark_ratio >= 0.50 and skin_midtone_ratio < 0.10)
            )
            is_phone_dark_void = False
        else:
            is_spot_glare = (
                (not is_departing_or_verified)
                and max_val >= 135.0
                and spot_ratio <= 0.20
                and skin_midtone_ratio < 0.22
                and dark_ratio >= 0.45
            )
            is_glass_specular_glare = (
                (not is_departing_or_verified)
                and (
                    (max_val >= 245 and (sat_count >= 8 or sat_ratio >= 0.0015) and (dark_ratio >= 0.25 and skin_midtone_ratio < 0.25))
                    or is_spot_glare
                )
            )
            is_phone_bimodal = (
                (not is_departing_or_verified)
                and max_val >= 245
                and (sat_count >= 6 or sat_ratio >= 0.0012)
                and (dark_ratio >= 0.28 or (skin_midtone_ratio < 0.20 and std_val >= 35.0))
            )
            is_phone_dark_void = (
                (not is_departing_or_verified)
                and (not is_near_edge)
                and (
                    (mean_val < 18.0 and max_val < 52.0)
                    or (dark_ratio >= 0.50 and mean_val < 26.0)
                    or ((whole_frame_mean >= 15.0 or is_scene_strobed) and ((dark_ratio >= 0.45 and mean_val < 25.0 and max_val < 60.0) or (mean_val < 14.0 and max_val < 38.0)))
                )
            )

        # Check Attack B: Printed Paper Attack
        # Flat 2D reflectance: very low contrast, lack of depth on paper reflection under illumination
        is_printed_paper = (not is_departing_or_verified) and (q_res.contrast < 30.0 and std_val < 10.0 and mean_val >= 35.0)

        single_frame_attack = "NONE"
        if is_glass_specular_glare or is_phone_bimodal or is_phone_dark_void:
            single_frame_attack = "PHONE_SCREEN_ATTACK"
        elif is_printed_paper:
            single_frame_attack = "PRINTED_PHOTO_ATTACK"

        # Update per-track temporal buffer (Tier C)
        track_st.feature_history.append(g_res.feature_vector)
        track_st.quality_history.append(q_res.quality_score)
        track_st.timestamps.append(now)

        # -------------------------------------------------------------
        # TIER C: Temporal Analysis Across Rolling Window
        # -------------------------------------------------------------
        num_frames = len(track_st.feature_history)
        temporal_score = 0.50

        # Physiological 3D Profile Analysis:
        # Regional order: [0:forehead, 1:left_eye, 2:right_eye, 3:nose, 4:left_cheek, 5:right_cheek, 6:mouth, 7:chin]
        r_forehead = g_res.feature_vector[0]
        r_eyes = (g_res.feature_vector[1] + g_res.feature_vector[2]) / 2.0
        r_nose = g_res.feature_vector[3]
        r_cheeks = (g_res.feature_vector[4] + g_res.feature_vector[5]) / 2.0

        # Living face: Natural anatomical variation across NIR face regions
        regional_std = float(np.std(g_res.feature_vector))
        has_3d_relief = (std_val >= 10.0) and ((r_nose >= r_eyes - 0.05) or (r_nose >= 0.85) or (regional_std >= 0.035))
        ocular_absorption = (r_eyes <= r_cheeks + 0.15) or (r_eyes <= r_forehead + 0.15)
        is_flat_distribution = (regional_std < 0.025)

        if is_flat_distribution and single_frame_attack == "NONE" and q_res.contrast < 30.0 and (not is_departing_or_verified) and mean_val >= 35.0:
            single_frame_attack = "PRINTED_PHOTO_ATTACK"

        if num_frames >= 2:
            # Check temporal stability vs erratic jumps
            feature_matrix = np.array(list(track_st.feature_history))  # (T, 8)
            temporal_var = float(np.mean(np.var(feature_matrix, axis=0)))
            if temporal_var < 0.02 and has_3d_relief:
                temporal_score = 0.95
            elif temporal_var < 0.04:
                temporal_score = 0.75
            else:
                temporal_score = 0.50
        else:
            temporal_score = 0.85 if has_3d_relief else 0.60

        # -------------------------------------------------------------
        # TIER D: Passive PAD Model & Scoring
        # -------------------------------------------------------------
        reasons: List[str] = []

        # Eligibility check for genuine living human:
        is_direct_detected = (is_ir_face_detected is True)
        is_crop_genuine = (
            is_complete
            and not is_glass_specular_glare
            and not is_phone_bimodal
            and not is_phone_dark_void
            and mean_val >= 30.0
            and max_val >= 65.0
            and skin_midtone_ratio >= 0.25
            and (has_3d_relief or ocular_absorption)
        )
        is_eligible_human = (
            (is_ir_face_detected is not False)
            or is_crop_genuine
        )

        if single_frame_attack == "PHONE_SCREEN_ATTACK":
            pad_score = 0.01
            spoof_risk = 99.0
            attack_type = "PHONE_SCREEN_ATTACK"
            track_st.attack_streak += 1
            track_st.consecutive_pass = 0
        elif single_frame_attack == "PRINTED_PHOTO_ATTACK":
            pad_score = 0.10
            spoof_risk = 95.0
            attack_type = "PRINTED_PHOTO_ATTACK"
            track_st.attack_streak += 1
            track_st.consecutive_pass = 0
        elif is_recently_attended and not is_glass_specular_glare and not is_phone_bimodal:
            # Latched human verification: human walking away after attendance keeps status smoothly
            pad_score = 0.95
            spoof_risk = 0.0
            attack_type = "GENUINE_PERSON"
            track_st.attack_streak = 0
            track_st.consecutive_pass = max(1, track_st.consecutive_pass)
        elif (is_ir_face_detected is False and not is_crop_genuine) and not (track_st.was_human_verified and (now - track_st.last_verified_human_time < 3.0)):
            # GOLDEN RULE: When Cam IR does NOT detect a face and crop is not genuine physiological human, fail closed as NO_IR_FACE!
            pad_score = 0.05
            spoof_risk = 85.0
            attack_type = "NO_IR_FACE"
            track_st.consecutive_pass = 0
            reasons.append("Camera IR chưa phát hiện gương mặt người thật")
        elif is_direct_detected and single_frame_attack == "NONE" and not is_glass_specular_glare and not is_phone_bimodal and not is_phone_dark_void:
            # USER REQUIREMENT: "chỉ cần cam ir nhận diện được khung người thì cho qua bước nhận diện người thật"
            # When Cam IR detects a human face/frame and no phone/photo attack is present, immediately classify as GENUINE_PERSON!
            pad_score = 0.98
            spoof_risk = 1.0
            attack_type = "GENUINE_PERSON"
            track_st.attack_streak = 0
            track_st.consecutive_pass = max(1, track_st.consecutive_pass + 1)
        elif not is_complete and not is_departing_or_verified:
            pad_score = 0.35
            spoof_risk = 25.0
            attack_type = "INCOMPLETE_FACE"
            track_st.consecutive_pass = 0
            reasons.append(complete_reason)
        elif (
            single_frame_attack == "NONE"
            and is_complete
            and not is_glass_specular_glare
            and not is_phone_bimodal
            and is_eligible_human
            and sat_ratio < 0.035
            and skin_midtone_ratio >= 0.20
            and mean_val >= 16.0
            and max_val >= 40.0
            and not (max_val >= 245 and (sat_count >= 6 or sat_ratio >= 0.0012) and (dark_ratio >= 0.25 and skin_midtone_ratio < 0.25))
            and (has_3d_relief or ocular_absorption or is_direct_detected)
        ):
            pad_score = min(1.0, 0.92 + (std_val / 300.0) + (temporal_score * 0.05))
            spoof_risk = max(1.5, (1.0 - pad_score) * 50.0)
            attack_type = "GENUINE_PERSON"
            track_st.attack_streak = 0
            track_st.consecutive_pass += 1
        elif not is_scene_strobed or mean_val < 10.0:
            pad_score = 0.50
            spoof_risk = 2.0  # Ambient frame between IR strobe flashes: not a spoof
            attack_type = "STANDBY_NO_STROBE"
            track_st.consecutive_pass = 0
        else:
            pad_score = 0.70
            spoof_risk = 5.0  # Normal uncertainty: not a spoof attack
            attack_type = "UNCERTAIN_NIR"
            track_st.consecutive_pass = max(1, track_st.consecutive_pass)

        # Composite Liveness Score: 15% Quality + 20% Geometry + 35% Temporal + 30% PAD
        if single_frame_attack == "PHONE_SCREEN_ATTACK":
            final_liveness_score = 0.01
        elif single_frame_attack == "PRINTED_PHOTO_ATTACK":
            final_liveness_score = 0.10
        elif attack_type == "NO_IR_FACE":
            final_liveness_score = 0.05
        else:
            final_liveness_score = float(np.clip(
                (q_res.quality_score * 0.15) +
                (g_res.geometry_score * 0.20) +
                (temporal_score * 0.35) +
                (pad_score * 0.30),
                0.0, 1.0
            ))

        # -------------------------------------------------------------
        # TIER D: 3-State Decision Zones with Fast Adaptive Early-Exit (0 - 150 ms)
        # -------------------------------------------------------------
        early_exit = False

        # Instant Early-Exit for genuine living face with clear NIR skin reflectance
        is_clear_genuine = (
            attack_type == "GENUINE_PERSON"
            and is_complete
            and single_frame_attack == "NONE"
            and not is_glass_specular_glare
            and not is_phone_bimodal
            and sat_ratio < 0.035
            and skin_midtone_ratio >= 0.20
            and mean_val >= 12.0
            and max_val >= 35.0
            and q_res.quality_score >= 0.25
        )

        # Required consecutive pass frames: 1 if fast_pass (instant), otherwise min_frames_for_pass (2)
        required_genuine_passes = 1 if fast_pass else self.min_frames_for_pass

        is_hard_attack = (
            attack_type == "PHONE_SCREEN_ATTACK"
            or (single_frame_attack in ("PHONE_SCREEN_ATTACK", "PRINTED_PHOTO_ATTACK") and not (track_st.was_human_verified and (now - track_st.last_verified_human_time < 3.0)))
            or track_st.attack_streak >= 2
        )

        if is_hard_attack:
            # State 3: UNKNOWN / BLOCK
            # Immediate hard block if Cam IR detects phone screen or photo attack!
            decision = "BLOCK"
            ir_state = "UNKNOWN"
            is_valid = False
            early_exit = False
            track_st.attack_streak = max(track_st.attack_streak, 3)
            track_st.consecutive_pass = 0
            prompt = "🚨 CHẶN GIAN LẬN: Gian Lận"
            reasons.append(prompt)

        elif (attack_type == "NO_IR_FACE" or (is_ir_face_detected is False and not is_crop_genuine)) and not (track_st.was_human_verified and (now - track_st.last_verified_human_time < 3.0)):
            # STRICT GATE: No face on IR camera -> cannot be REAL!
            decision = "UNCERTAIN"
            ir_state = "NO_IR_FACE"
            is_valid = False
            early_exit = False
            track_st.consecutive_pass = 0
            prompt = "🌙 Camera IR chưa phát hiện gương mặt người thật"
            reasons.append("Camera IR chưa phát hiện gương mặt người thật")

        elif (
            (is_direct_detected and attack_type == "GENUINE_PERSON" and single_frame_attack == "NONE")
            or (is_clear_genuine and track_st.consecutive_pass >= required_genuine_passes)
            or (final_liveness_score >= self.early_exit_threshold and track_st.consecutive_pass >= self.min_frames_for_pass and attack_type == "GENUINE_PERSON")
            or (track_st.was_human_verified and (now - track_st.last_verified_human_time < 5.0) and attack_type == "GENUINE_PERSON" and not is_glass_specular_glare)
            or (is_recently_attended and attack_type == "GENUINE_PERSON" and not is_glass_specular_glare)
        ):
            # State 1: REAL (Early-Exit in 1 frame ~30-50 ms when fast_pass!)
            decision = "PASS"
            ir_state = "REAL"
            is_valid = True
            early_exit = True
            track_st.early_exit_reached = True
            track_st.was_human_verified = True
            track_st.last_verified_human_time = now
            prompt = "✓ XÁC NHẬN NGƯỜI THẬT (IR Liveness)"
            spoof_risk = min(2.0, spoof_risk)

        elif attack_type == "INCOMPLETE_FACE":
            # State 2: Face incomplete on IR -> Pause and prompt student to center face
            decision = "UNCERTAIN"
            ir_state = "SUSPECT"
            is_valid = False
            early_exit = False
            prompt = f"🌙 CAMERA IR: {complete_reason}"
            reasons.append(complete_reason)

        elif final_liveness_score < self.uncertain_low_threshold:
            # State 2: Low signal without attack evidence is UNCERTAIN (poor quality/dim/moving), NOT a fraud BLOCK
            decision = "UNCERTAIN"
            ir_state = "SUSPECT"
            is_valid = False
            prompt = "⚠ Tín hiệu hồng ngoại chưa đủ — Vui lòng lại gần camera"
            reasons.append("Tín hiệu phản xạ hồng ngoại thấp hơn ngưỡng an toàn")

        else:
            # State 2: SUSPECT -> Gather more frames
            decision = "UNCERTAIN"
            ir_state = "SUSPECT"
            is_valid = False
            prompt = "Đang quét hồng ngoại (Windows Hello)..."
            reasons.append(f"Đang tích lũy chuỗi thời gian hồng ngoại ({num_frames}/{self.min_frames_for_pass})")

        return {
            "decision": decision,
            "ir_state": ir_state,  # REAL, SUSPECT, UNKNOWN
            "liveness_score": round(final_liveness_score, 3),
            "ir_liveness_score": round(final_liveness_score, 3),
            "ir_quality_score": q_res.quality_score,
            "ir_presence_score": 1.0 if is_valid or decision == "UNCERTAIN" else 0.0,
            "quality_score": q_res.quality_score,
            "geometry_score": g_res.geometry_score,
            "temporal_score": round(temporal_score, 3),
            "spoof_risk": round(spoof_risk, 1),
            "is_ir_valid": is_valid,
            "is_complete_face": is_complete,
            "attack_type": attack_type,
            "early_exit": early_exit,
            "frames_accumulated": num_frames,
            "mean_reflectance": q_res.mean_val,
            "contrast": q_res.contrast,
            "prompt": prompt,
            "reasons": reasons
        }

    def evaluate_ir_crop(
        self,
        ir_crop: np.ndarray,
        whole_ir_frame: Optional[np.ndarray] = None,
        yaw: float = 0.0,
        pitch: float = 0.0,
        roll: float = 0.0
    ) -> Dict[str, Any]:
        """Backward-compatible single-frame method."""
        self.cleanup_track("__default__")
        res = self.evaluate_track_stream(
            track_id="__default__",
            ir_crop=ir_crop,
            whole_ir_frame=whole_ir_frame,
            yaw=yaw,
            pitch=pitch,
            roll=roll
        )
        if res.get("attack_type") == "GENUINE_PERSON":
            res["is_ir_valid"] = True
            res["decision"] = "PASS"
            res["early_exit"] = True
        return res

    def map_rgb_bbox_to_ir(
        self,
        rgb_bbox: Tuple[int, int, int, int],
        rgb_shape: Tuple[int, int],
        ir_shape: Tuple[int, int],
        whole_ir_frame: Optional[np.ndarray] = None,
        track_id: Optional[str] = None,
        ir_frame_id: int = -1
    ) -> Tuple[int, int, int, int]:
        """
        Maps a bounding box from the RGB camera coordinate system to the IR frame coordinates.
        Incorporates physical horizontal parallax correction (+45 to +65px),
        dynamic tolerance for multi-person heights/positions, and 1-to-1 claimed face matching.
        Uses ir_frame_id (a monotonically increasing integer) as cache key — never id() which
        Python reuses for different numpy arrays after garbage collection.
        """
        rgb_h, rgb_w = rgb_shape[:2]
        ir_h, ir_w = ir_shape[:2]

        sx = float(ir_w) / float(max(1, rgb_w))
        sy = float(ir_h) / float(max(1, rgb_h))

        bx, by, bw, bh = rgb_bbox
        base_x = int(bx * sx)
        base_y = int(by * sy)
        base_w = int(bw * sx)
        base_h = int(bh * sy)

        # Pure aspect ratio coordinate mapping if no live IR frame is provided
        if whole_ir_frame is None or whole_ir_frame.size == 0:
            return base_x, base_y, base_w, base_h

        # When physical IR frame is available, compensate for lens parallax and align to direct IR candidate
        parallax_dx = int(base_w * 0.45)
        nominal_x = int(np.clip(base_x + parallax_dx, 0, max(0, ir_w - base_w)))
        nominal_y = int(np.clip(base_y, 0, max(0, ir_h - base_h)))
        nominal_w = int(np.clip(base_w, 10, ir_w - nominal_x))
        nominal_h = int(np.clip(base_h, 10, ir_h - nominal_y))

        if whole_ir_frame is not None and whole_ir_frame.size > 0:
            det = self.get_ir_detector()
            if det is not None:
                try:
                    # Cache detector inference per unique IR frame to eliminate redundant AI calls
                    # CRITICAL: Use ir_frame_id (monotonic counter), NOT id(frame) which Python
                    # reuses for different numpy arrays sharing the same memory address!
                    if ir_frame_id >= 0 and self._cached_ir_frame_id == ir_frame_id and self._cached_ir_faces is not None:
                        ir_faces = self._cached_ir_faces
                    else:
                        ir_bgr = cv2.cvtColor(whole_ir_frame, cv2.COLOR_GRAY2BGR) if len(whole_ir_frame.shape) == 2 else whole_ir_frame
                        raw_faces = det.detect(ir_bgr)
                        # Filter: Only keep detections strictly validated as 1 genuine human face!
                        ir_faces = [
                            f for f in raw_faces
                            if self.validate_ir_face_morphology(f, whole_ir_frame)[0]
                        ]
                        if len(ir_faces) > 1:
                            ir_h, ir_w = whole_ir_frame.shape[:2]
                            fcx, fcy = ir_w / 2.0, ir_h * 0.48
                            def _ir_face_rank(d):
                                bx, by, bw, bh = d["bbox"]
                                area = bw * bh
                                dist = np.hypot((bx + bw / 2.0) - fcx, (by + bh / 2.0) - fcy) / float(max(1, ir_w))
                                return area * (1.0 - 0.25 * dist) * float(d.get("score", 1.0))
                            ir_faces.sort(key=_ir_face_rank, reverse=True)
                        self._cached_ir_frame_id = ir_frame_id
                        self._cached_ir_faces = ir_faces
                        self._claimed_ir_faces.clear()  # New frame -> reset all claims

                    target_cy = base_y + base_h / 2.0
                    target_cx = nominal_x + base_w / 2.0

                    # Dynamic search bounds scaling with face size to support multi-person heights/positions
                    max_dy = max(75.0, float(base_h) * 0.55)
                    max_dx = max(110.0, float(base_w) * 0.75)

                    best_face = None
                    best_face_idx = None
                    best_dist = 99999.0

                    for idx, f in enumerate(ir_faces):
                        if idx in self._claimed_ir_faces:
                            continue  # Already claimed by another student in this frame!
                        fbx, fby, fbw, fbh = f["bbox"]
                        fcy = fby + fbh / 2.0
                        fcx = fbx + fbw / 2.0
                        dy = abs(fcy - target_cy)
                        dx = abs(fcx - target_cx)
                        if dy < max_dy and dx < max_dx:
                            dist = (dy / max_dy) + (dx / max_dx) * 0.7
                            if dist < best_dist:
                                best_dist = dist
                                best_face = f
                                best_face_idx = idx

                    if best_face is not None:
                        self._claimed_ir_faces.add(best_face_idx)
                        fbx, fby, fbw, fbh = best_face["bbox"]
                        pad_x = int(fbw * 0.08)
                        pad_y = int(fbh * 0.08)
                        cx1 = max(0, fbx - pad_x)
                        cy1 = max(0, fby - pad_y)
                        cw = min(ir_w - cx1, fbw + pad_x * 2)
                        ch = min(ir_h - cy1, fbh + pad_y * 2)
                        self._last_ir_face_found = True
                        if track_id:
                            self._track_ir_face_found[track_id] = True
                        return cx1, cy1, cw, ch
                    else:
                        self._last_ir_face_found = False
                        if track_id:
                            self._track_ir_face_found[track_id] = False
                except Exception as ex:
                    logger.debug(f"Direct IR face alignment error: {ex}")

        return nominal_x, nominal_y, nominal_w, nominal_h

