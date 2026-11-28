"""
Antigravity Attendance System V3.1 - Face Feature Extractor
Supports:
1. ArcFace (512-D ONNX Runtime, high-precision discriminative feature space).
2. SFace (128-D OpenCV FaceRecognizerSF fallback).
"""

import os
import sys
import cv2
import numpy as np
from typing import Optional, Tuple
from facepass_core.logger import logger

try:
    import onnxruntime as ort
except ImportError:
    ort = None


# Reference landmarks for 112x112 standard face alignment
ARCFACE_REF_PTS = np.array([
    [38.2946, 51.6963],  # left eye
    [73.5318, 51.5014],  # right eye
    [56.0252, 71.7366],  # nose tip
    [41.5493, 92.3655],  # left mouth corner
    [70.7299, 92.2041]   # right mouth corner
], dtype=np.float32)


def enhance_low_light_face(face_bgr: np.ndarray) -> np.ndarray:
    """
    Enhances contrast and dynamic range for low-light face crops using LAB CLAHE + adaptive gamma.
    Preserves natural skin chromaticity (A, B) while recovering facial contours and features from shadows.
    """
    if face_bgr is None or face_bgr.size == 0:
        return face_bgr
    try:
        lab = cv2.cvtColor(face_bgr, cv2.COLOR_BGR2LAB)
        l, a, b = cv2.split(lab)
        mean_l = float(np.mean(l))
        if mean_l < 75.0:
            # Low-light condition detected: apply CLAHE on luminance channel
            clip_limit = float(np.clip((75.0 - mean_l) / 12.0 + 1.6, 1.8, 3.6))
            clahe = cv2.createCLAHE(clipLimit=clip_limit, tileGridSize=(8, 8))
            l_enh = clahe.apply(l)
            if mean_l < 45.0:
                # Lift deep shadow pixels smoothly using gamma curve
                gamma_table = np.array([((i / 255.0) ** 0.65) * 255 for i in np.arange(0, 256)], dtype=np.uint8)
                l_enh = cv2.LUT(l_enh, gamma_table)
            return cv2.cvtColor(cv2.merge([l_enh, a, b]), cv2.COLOR_LAB2BGR)
    except Exception:
        pass
    return face_bgr


class FaceEmbeddingModel:
    def __init__(
        self,
        arcface_path: str = "models/arcface.onnx",
        sface_path: str = "models/face_recognition_sface_2021dec.onnx",
        preferred_model: Optional[str] = None
    ):
        self.arcface_path = arcface_path
        self.sface_path = sface_path
        self.preferred_model = preferred_model or os.environ.get("FACEPASS_MODEL", None)

        self.use_arcface = False
        self.arcface_sess = None
        self.arcface_input_name = None
        self.arcface_input_shape = None

        self.sface_recognizer = None

        self.dimension = 512
        self.model_version = "arcface_v1"
        self.dtype = "float32"

        self._init_models()

    def _init_models(self) -> None:
        # 1. Try initializing ArcFace ONNX (512-D)
        if ort is not None and os.path.exists(self.arcface_path):
            try:
                opts = ort.SessionOptions()
                cpu_cores = os.cpu_count() or 4
                is_arm = sys.platform.startswith("linux") and (os.uname().machine.startswith(("aarch64", "arm")) if hasattr(os, "uname") else False)
                optimal_threads = 2 if (is_arm or cpu_cores <= 4) else min(8, max(2, cpu_cores // 2))
                opts.intra_op_num_threads = optimal_threads
                opts.inter_op_num_threads = 1
                opts.execution_mode = ort.ExecutionMode.ORT_SEQUENTIAL
                opts.enable_cpu_mem_arena = True
                opts.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_ALL
                self.arcface_sess = ort.InferenceSession(self.arcface_path, sess_options=opts)
                inp = self.arcface_sess.get_inputs()[0]
                self.arcface_input_name = inp.name
                self.arcface_input_shape = inp.shape
                self.use_arcface = True
                self.dimension = 512
                self.model_version = "arcface_v1"
                logger.info(f"ArcFace 512-D ONNX initialized successfully ({optimal_threads} CPU threads) from {self.arcface_path}")
            except Exception as e:
                logger.error(f"Failed to initialize ArcFace ONNX: {e}")
                self.use_arcface = False

        # 2. Initialize SFace (128-D) for alignment and/or fallback
        if os.path.exists(self.sface_path):
            try:
                self.sface_recognizer = cv2.FaceRecognizerSF.create(model=self.sface_path, config="")
                logger.info("SFace FaceRecognizerSF initialized successfully.")
            except Exception as e:
                logger.warning(f"Failed to initialize SFace model: {e}")

        # If user explicitly preferred SFace or if ArcFace unavailable, switch to SFace 128-D
        if (self.preferred_model == "sface_v1" or not self.use_arcface) and self.sface_recognizer is not None:
            self.use_arcface = False
            self.dimension = 128
            self.model_version = "sface_v1"
            is_arm = sys.platform.startswith("linux") and (os.uname().machine.startswith(("aarch64", "arm")) if hasattr(os, "uname") else False)
            if is_arm:
                cv2.setNumThreads(2)
            logger.info("Using SFace 128-D as active face embedding engine.")
        elif not self.use_arcface and self.sface_recognizer is None:
            logger.error("No face embedding model could be initialized!")

    def set_active_model(self, model_name: str) -> bool:
        """Dynamically switches active model: 'arcface_v1' (512-D) or 'sface_v1' (128-D)."""
        if model_name == "arcface_v1" and self.arcface_sess is not None:
            self.use_arcface = True
            self.dimension = 512
            self.model_version = "arcface_v1"
            logger.info("FaceEmbeddingModel: Switched active engine to ArcFace (512-D).")
            return True
        elif model_name == "sface_v1" and self.sface_recognizer is not None:
            self.use_arcface = False
            self.dimension = 128
            self.model_version = "sface_v1"
            is_arm = sys.platform.startswith("linux") and (os.uname().machine.startswith(("aarch64", "arm")) if hasattr(os, "uname") else False)
            if is_arm:
                cv2.setNumThreads(2)
            logger.info("FaceEmbeddingModel: Switched active engine to SFace (128-D).")
            return True
        return False

    @property
    def MODEL_VERSION(self) -> str:
        return self.model_version

    @property
    def DIMENSION(self) -> int:
        return self.dimension

    @property
    def DTYPE(self) -> str:
        return self.dtype

    @property
    def recognizer(self):
        """Backward compatibility property returning SFace FaceRecognizerSF instance."""
        return self.sface_recognizer

    def align_and_crop(
        self,
        frame: np.ndarray,
        raw_face: Optional[np.ndarray] = None,
        landmarks: Optional[np.ndarray] = None
    ) -> Optional[np.ndarray]:
        """Aligns and crops face to 112x112 using facial landmarks or SFace alignCrop."""
        if frame is None or frame.size == 0:
            return None

        # 1. Prefer SFace alignCrop if raw_face vector from YuNet is available
        if self.sface_recognizer is not None and raw_face is not None:
            try:
                aligned = self.sface_recognizer.alignCrop(frame, raw_face)
                if aligned is not None and aligned.shape[:2] == (112, 112):
                    return aligned
            except Exception:
                pass

        # 2. Similarity transform using 5 landmarks
        if landmarks is not None and len(landmarks) == 5:
            try:
                pts = landmarks.astype(np.float32)
                M, _ = cv2.estimateAffinePartial2D(pts, ARCFACE_REF_PTS)
                if M is not None:
                    aligned = cv2.warpAffine(frame, M, (112, 112), borderValue=0.0)
                    return aligned
            except Exception as e:
                logger.debug(f"Landmark alignment fallback failed: {e}")

        return None

    def extract_embedding(self, aligned_face: np.ndarray) -> Optional[np.ndarray]:
        """Extracts normalized float32 embedding vector (512-D for ArcFace, 128-D for SFace)."""
        if aligned_face is None or aligned_face.size == 0:
            return None

        # Adaptive low-light illumination enhancement
        aligned_face = enhance_low_light_face(aligned_face)

        if aligned_face.shape[:2] != (112, 112):
            aligned_face = cv2.resize(aligned_face, (112, 112), interpolation=cv2.INTER_LINEAR)

        # Primary: ArcFace 512-D
        if self.use_arcface and self.arcface_sess is not None:
            try:
                # Convert BGR -> RGB
                rgb = cv2.cvtColor(aligned_face, cv2.COLOR_BGR2RGB)
                normalized = (rgb.astype(np.float32) - 127.5) / 128.0

                # Check if NHWC or NCHW
                if len(self.arcface_input_shape) == 4 and self.arcface_input_shape[1] == 3:
                    # NCHW
                    blob = np.transpose(normalized, (2, 0, 1))
                    blob = np.expand_dims(blob, axis=0)
                else:
                    # NHWC (like models/arcface.onnx)
                    blob = np.expand_dims(normalized, axis=0)

                feat = self.arcface_sess.run(None, {self.arcface_input_name: blob})[0]
                embedding = feat.flatten().astype(np.float32)
                norm = np.linalg.norm(embedding)
                if norm > 0:
                    embedding = embedding / norm
                return embedding
            except Exception as e:
                logger.error(f"ArcFace inference error: {e}")

        # Secondary: SFace 128-D
        if self.sface_recognizer is not None:
            try:
                feature = self.sface_recognizer.feature(aligned_face)
                embedding = feature.flatten().astype(np.float32)
                norm = np.linalg.norm(embedding)
                if norm > 0:
                    embedding = embedding / norm
                return embedding
            except Exception as e:
                logger.error(f"SFace inference error: {e}")

        return None

    def compute_distance(self, emb1: np.ndarray, emb2: np.ndarray) -> float:
        """
        Computes cosine distance: 1.0 - cosine_similarity.
        Returns value in [0.0, 2.0], where 0.0 means identical.
        """
        if emb1 is None or emb2 is None:
            return 2.0
        cos_sim = float(np.dot(emb1.flatten(), emb2.flatten()))
        distance = max(0.0, 1.0 - cos_sim)
        return distance

