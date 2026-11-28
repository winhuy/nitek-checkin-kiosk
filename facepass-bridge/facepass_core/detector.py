"""
Antigravity Attendance System V3.0 - Face Detector
Section 8: YuNet-based multi-face detection with landmarks and downscaled adaptive inference.
"""

import os
import cv2
import numpy as np
from typing import List, Dict, Any, Tuple, Optional
from facepass_core.logger import logger


class FaceDetector:
    def __init__(
        self,
        model_path: str = "models/face_detection_yunet_2023mar.onnx",
        conf_threshold: float = 0.6,
        nms_threshold: float = 0.3,
        top_k: int = 5000,
        scale_factor: float = 0.40,  # downscale input for ultra-fast <14ms CPU inference
        single_face_mode: bool = True,
        max_faces: Optional[int] = None,
        min_face_px: int = 0,
        allow_masked_faces: bool = False,
        strict_conf_threshold: Optional[float] = None,
    ):
        self.model_path = model_path
        self.allow_masked_faces = bool(allow_masked_faces)
        self.strict_conf_threshold = (
            float(strict_conf_threshold) if strict_conf_threshold is not None else float(conf_threshold)
        )
        self.conf_threshold = min(float(conf_threshold), 0.58) if self.allow_masked_faces else float(conf_threshold)
        self.nms_threshold = nms_threshold
        self.top_k = top_k
        self.scale_factor = scale_factor
        self.single_face_mode = single_face_mode
        self.max_faces = max_faces
        self.min_face_px = min_face_px
        self.detector = None
        self._input_size = (320, 320)
        self._low_light_clahe = cv2.createCLAHE(clipLimit=2.8, tileGridSize=(8, 8))
        self._low_light_gamma_lut = np.array(
            [((i / 255.0) ** 0.65) * 255.0 for i in range(256)],
            dtype=np.uint8,
        )
        self._init_detector()

    def _init_detector(self) -> None:
        if not os.path.exists(self.model_path):
            fallback_path = os.path.abspath(
                os.path.join(
                    os.path.dirname(__file__),
                    "..",
                    "..",
                    "public",
                    "models",
                    os.path.basename(self.model_path),
                )
            )
            if os.path.exists(fallback_path):
                self.model_path = fallback_path
            else:
                logger.warning(f"YuNet model file not found at {self.model_path}. Please download it.")
                return

        try:
            self.detector = cv2.FaceDetectorYN.create(
                model=self.model_path,
                config="",
                input_size=self._input_size,
                score_threshold=self.conf_threshold,
                nms_threshold=self.nms_threshold,
                top_k=self.top_k
            )
            logger.info("YuNet FaceDetectorYN initialized successfully.")
        except Exception as e:
            logger.error(f"Failed to initialize YuNet detector: {e}")
            self.detector = None

    def set_allow_masked_faces(self, enabled: bool) -> None:
        """Dynamically toggles relaxed YuNet detection for verified masked faces."""
        self.allow_masked_faces = bool(enabled)
        eff_thresh = min(float(self.strict_conf_threshold), 0.58) if self.allow_masked_faces else float(self.strict_conf_threshold)
        self.conf_threshold = eff_thresh
        if self.detector is not None and hasattr(self.detector, "setScoreThreshold"):
            try:
                self.detector.setScoreThreshold(eff_thresh)
            except Exception as ex:
                logger.debug(f"Failed to update YuNet score threshold: {ex}")

    def detect(self, frame: np.ndarray) -> List[Dict[str, Any]]:
        """
        Detects faces in frame.
        Returns list of dict: {
            'bbox': (x, y, w, h),
            'landmarks': np.ndarray (5, 2),
            'score': float,
            'raw_face': full face vector for SFace alignment
        }
        """
        if self.detector is None or frame is None or frame.size == 0:
            return []

        h, w = frame.shape[:2]
        # Adaptive scaling: Target infer_w <= 640 for ultra-fast <10ms CPU inference on HD/FHD webcams
        if w > 640:
            eff_scale = min(self.scale_factor, 640.0 / w)
        else:
            eff_scale = self.scale_factor

        infer_w = max(160, int(w * eff_scale))
        infer_h = max(120, int(h * eff_scale))

        # Ensure input size is set
        if (infer_w, infer_h) != self._input_size:
            self._input_size = (infer_w, infer_h)
            self.detector.setInputSize(self._input_size)

        infer_frame = cv2.resize(frame, (infer_w, infer_h), interpolation=cv2.INTER_LINEAR)
        ret, faces = self.detector.detect(infer_frame)

        # Low-light adaptive enhancement fallback:
        # If YuNet finds 0 faces and frame is dimly lit, boost local contrast to catch shadowed faces
        if (ret != 1 or faces is None or len(faces) == 0):
            mean_b = float(np.mean(infer_frame[::4, ::4]))
            if mean_b < 65.0:
                try:
                    lab = cv2.cvtColor(infer_frame, cv2.COLOR_BGR2LAB)
                    l, a, b = cv2.split(lab)
                    l_enh = self._low_light_clahe.apply(l)
                    if mean_b < 40.0:
                        # Lift deep shadows using cached gamma curve LUT
                        l_enh = cv2.LUT(l_enh, self._low_light_gamma_lut)
                    enhanced_infer = cv2.cvtColor(cv2.merge([l_enh, a, b]), cv2.COLOR_LAB2BGR)
                    ret, faces = self.detector.detect(enhanced_infer)
                except Exception:
                    pass

        if ret != 1 or faces is None or len(faces) == 0:
            return []

        results = []
        inv_scale = 1.0 / eff_scale

        for raw_face in faces:
            # YuNet output: [x, y, w, h, x_re, y_re, x_le, y_le, x_nt, y_nt, x_rcm, y_rcm, x_lcm, y_lcm, score]
            x = int(raw_face[0] * inv_scale)
            y = int(raw_face[1] * inv_scale)
            fw = int(raw_face[2] * inv_scale)
            fh = int(raw_face[3] * inv_scale)
            score = float(raw_face[14])

            # Clamp bounding box inside image bounds
            x = max(0, x)
            y = max(0, y)
            fw = min(fw, w - x)
            fh = min(fh, h - y)

            if fw < 20 or fh < 20:
                continue

            if score < float(getattr(self, "strict_conf_threshold", self.conf_threshold)):
                if not getattr(self, "allow_masked_faces", False) or score < 0.58:
                    continue
                from facepass_core.mask_detector import MaskDetector
                crop = frame[y:y + fh, x:x + fw]
                if not MaskDetector.is_likely_masked_crop(crop):
                    continue
                score = max(score, 0.76)

            # Landmarks (scaled back to original frame)
            landmarks = np.zeros((5, 2), dtype=np.float32)
            for k in range(5):
                landmarks[k, 0] = raw_face[4 + k * 2] * inv_scale
                landmarks[k, 1] = raw_face[4 + k * 2 + 1] * inv_scale

            # Create scaled raw_face for SFace alignCrop
            scaled_raw = raw_face.copy()
            scaled_raw[0:4] *= inv_scale
            scaled_raw[4:14] *= inv_scale

            results.append({
                "bbox": (x, y, fw, fh),
                "landmarks": landmarks,
                "score": score,
                "raw_face": scaled_raw
            })

        if len(results) > 1:
            frame_cx, frame_cy = w / 2.0, h * 0.46
            def _face_priority(d):
                bx, by, bw, bh = d["bbox"]
                area = bw * bh
                cx, cy = bx + bw / 2.0, by + bh / 2.0
                dist_norm = np.hypot(cx - frame_cx, cy - frame_cy) / max(1.0, float(w))
                return area * (1.0 - 0.25 * dist_norm)

            results.sort(key=_face_priority, reverse=True)
            if getattr(self, "single_face_mode", True):
                results = [results[0]]
            else:
                min_px = int(getattr(self, "min_face_px", 0) or 0)
                if min_px > 0:
                    filtered = [d for d in results if max(d["bbox"][2], d["bbox"][3]) >= min_px]
                    results = filtered if filtered else [results[0]]
                cap = getattr(self, "max_faces", None)
                if cap is not None:
                    results = results[:max(1, int(cap))]

        return results

