"""
Antigravity Attendance System V3.0 - Self-Calibrating RGB <-> IR Coordinate Projection
Collects clean single-person paired bounding boxes during live attendance and learns an
affine normalized projection from RGB space (u, v, s) to IR space (U, V, S).
"""

import json
import os
import tempfile
from collections import deque
from typing import Any, Deque, Dict, List, Optional, Tuple
import numpy as np

from facepass_core.logger import logger


class RgbIrCalibration:
    """Least-squares spatial calibration mapping normalized RGB face boxes to IR space."""

    MAX_SAMPLES: int = 400
    REFIT_INTERVAL: int = 20
    MIN_SAMPLES: int = 40
    MIN_STD_U: float = 0.05
    MIN_STD_S: float = 0.015
    MAX_RMS_U: float = 0.03
    MAX_RMS_V: float = 0.03
    MAX_RMS_S: float = 0.02
    IR_PAD_SCALE: float = 1.16  # Recover raw IR face width from 8% per-side padding

    def __init__(self, max_samples: int = MAX_SAMPLES):
        self.max_samples = max(self.MIN_SAMPLES, int(max_samples))
        self.samples: Deque[List[float]] = deque(maxlen=self.max_samples)
        self._samples_since_fit: int = 0
        self._coeff_u: Optional[np.ndarray] = None  # [a0, a1, a2] -> U = a0 + a1*u + a2*s
        self._coeff_v: Optional[np.ndarray] = None  # [b0, b1, b2] -> V = b0 + b1*v + b2*s
        self._coeff_s: Optional[np.ndarray] = None  # [c0, c1]     -> S = c0 + c1*s
        self._rms: Dict[str, float] = {"u": 1.0, "v": 1.0, "s": 1.0}
        self._std_u: float = 0.0
        self._std_s: float = 0.0

    def reset(self) -> None:
        """Clears collected samples and fitted affine coefficients."""
        self.samples.clear()
        self._samples_since_fit = 0
        self._coeff_u = None
        self._coeff_v = None
        self._coeff_s = None
        self._rms = {"u": 1.0, "v": 1.0, "s": 1.0}
        self._std_u = 0.0
        self._std_s = 0.0

    def add_sample(
        self,
        rgb_bbox: Tuple[int, int, int, int],
        ir_bbox: Tuple[int, int, int, int],
        rgb_shape: Tuple[int, ...],
        ir_shape: Tuple[int, ...],
        is_padded_ir: bool = True,
    ) -> bool:
        """Records one paired (rgb_bbox, ir_bbox) sample and refits every 20 samples."""
        if not rgb_bbox or not ir_bbox or not rgb_shape or not ir_shape:
            return False
        rgb_h, rgb_w = int(rgb_shape[0]), int(rgb_shape[1])
        ir_h, ir_w = int(ir_shape[0]), int(ir_shape[1])
        bx, by, bw, bh = rgb_bbox
        ibx, iby, ibw, ibh = ir_bbox
        if rgb_w <= 0 or rgb_h <= 0 or ir_w <= 0 or ir_h <= 0:
            return False
        if bw <= 0 or bh <= 0 or ibw <= 0 or ibh <= 0:
            return False

        cx = bx + bw / 2.0
        cy = by + bh / 2.0
        icx = ibx + ibw / 2.0
        icy = iby + ibh / 2.0

        u = float(cx / rgb_w)
        v = float(cy / rgb_h)
        s = float(bw / rgb_w)

        ibw_raw = float(ibw / self.IR_PAD_SCALE) if is_padded_ir else float(ibw)
        U = float(icx / ir_w)
        V = float(icy / ir_h)
        S = float(ibw_raw / ir_w)

        self.samples.append([u, v, s, U, V, S])
        self._samples_since_fit += 1
        if self._samples_since_fit >= self.REFIT_INTERVAL:
            self._samples_since_fit = 0
            if len(self.samples) >= self.MIN_SAMPLES:
                self.fit()
        return True

    def fit(self) -> bool:
        """Fits U, V, S affine projections from stored samples via least squares."""
        n = len(self.samples)
        if n < self.MIN_SAMPLES:
            self._coeff_u = None
            self._coeff_v = None
            self._coeff_s = None
            self._rms = {"u": 1.0, "v": 1.0, "s": 1.0}
            return False

        arr = np.asarray(self.samples, dtype=np.float64)
        u = arr[:, 0]
        v = arr[:, 1]
        s = arr[:, 2]
        U = arr[:, 3]
        V = arr[:, 4]
        S = arr[:, 5]

        self._std_u = float(np.std(u))
        self._std_s = float(np.std(s))

        ones = np.ones_like(u)
        X_u = np.column_stack([ones, u, s])
        X_v = np.column_stack([ones, v, s])
        X_s = np.column_stack([ones, s])

        cu, _, _, _ = np.linalg.lstsq(X_u, U, rcond=None)
        cv_coef, _, _, _ = np.linalg.lstsq(X_v, V, rcond=None)
        cs, _, _, _ = np.linalg.lstsq(X_s, S, rcond=None)

        pred_U = X_u @ cu
        pred_V = X_v @ cv_coef
        pred_S = X_s @ cs

        self._coeff_u = cu
        self._coeff_v = cv_coef
        self._coeff_s = cs
        self._rms = {
            "u": float(np.sqrt(np.mean((U - pred_U) ** 2))),
            "v": float(np.sqrt(np.mean((V - pred_V) ** 2))),
            "s": float(np.sqrt(np.mean((S - pred_S) ** 2))),
        }
        return self.is_valid()

    def is_valid(self) -> bool:
        """Returns True only when enough diverse, low-residual samples have been fitted."""
        if (
            len(self.samples) < self.MIN_SAMPLES
            or self._coeff_u is None
            or self._coeff_v is None
            or self._coeff_s is None
        ):
            return False
        if self._std_u < self.MIN_STD_U or self._std_s < self.MIN_STD_S:
            return False
        return (
            self._rms.get("u", 1.0) <= self.MAX_RMS_U
            and self._rms.get("v", 1.0) <= self.MAX_RMS_V
            and self._rms.get("s", 1.0) <= self.MAX_RMS_S
        )

    def project(
        self,
        rgb_bbox: Tuple[int, int, int, int],
        rgb_shape: Tuple[int, ...],
        ir_shape: Tuple[int, ...],
    ) -> Tuple[int, int, int, int]:
        """Projects an RGB bbox into clamped IR pixel coordinates (x, y, w, h)."""
        if self._coeff_u is None or self._coeff_v is None or self._coeff_s is None:
            raise RuntimeError("RgbIrCalibration.project called before valid fit")

        rgb_h, rgb_w = int(rgb_shape[0]), int(rgb_shape[1])
        ir_h, ir_w = int(ir_shape[0]), int(ir_shape[1])
        bx, by, bw, bh = rgb_bbox

        u = (bx + bw / 2.0) / float(max(1, rgb_w))
        v = (by + bh / 2.0) / float(max(1, rgb_h))
        s = bw / float(max(1, rgb_w))

        pred_U = float(self._coeff_u[0] + self._coeff_u[1] * u + self._coeff_u[2] * s)
        pred_V = float(self._coeff_v[0] + self._coeff_v[1] * v + self._coeff_v[2] * s)
        pred_S = float(self._coeff_s[0] + self._coeff_s[1] * s)

        proj_w = max(10, int(round(pred_S * ir_w)))
        rgb_aspect = float(rgb_h) / float(max(1, rgb_w))
        ir_aspect = float(ir_h) / float(max(1, ir_w))
        proj_h = max(10, int(round(bh * proj_w / float(max(1, bw)) * (ir_aspect / max(1e-6, rgb_aspect)))))

        proj_w = min(proj_w, max(10, ir_w))
        proj_h = min(proj_h, max(10, ir_h))

        proj_cx = pred_U * ir_w
        proj_cy = pred_V * ir_h

        proj_x = int(np.clip(round(proj_cx - proj_w / 2.0), 0, max(0, ir_w - proj_w)))
        proj_y = int(np.clip(round(proj_cy - proj_h / 2.0), 0, max(0, ir_h - proj_h)))
        proj_w = int(np.clip(proj_w, 10, max(10, ir_w - proj_x)))
        proj_h = int(np.clip(proj_h, 10, max(10, ir_h - proj_y)))

        return proj_x, proj_y, proj_w, proj_h

    def to_dict(self) -> Dict[str, Any]:
        return {
            "version": 1,
            "max_samples": self.max_samples,
            "samples": [list(row) for row in self.samples],
            "rms": dict(self._rms),
        }

    @classmethod
    def from_dict(cls, data: Dict[str, Any]) -> Optional["RgbIrCalibration"]:
        if not isinstance(data, dict):
            return None
        raw_samples = data.get("samples")
        if not isinstance(raw_samples, list):
            return None
        max_samples = data.get("max_samples", cls.MAX_SAMPLES)
        try:
            calib = cls(max_samples=int(max_samples))
        except Exception:
            calib = cls()
        for row in raw_samples:
            if isinstance(row, (list, tuple)) and len(row) == 6:
                try:
                    calib.samples.append([float(x) for x in row])
                except (TypeError, ValueError):
                    continue
        if len(calib.samples) >= calib.MIN_SAMPLES:
            calib.fit()
        return calib

    def save(self, path: str) -> None:
        target_dir = os.path.dirname(os.path.abspath(path))
        os.makedirs(target_dir, exist_ok=True)
        payload = self.to_dict()
        tmp_path = None
        try:
            with tempfile.NamedTemporaryFile(
                mode="w",
                encoding="utf-8",
                dir=target_dir,
                prefix=".rgb_ir_calib_",
                suffix=".tmp",
                delete=False,
            ) as tmp:
                tmp_path = tmp.name
                json.dump(payload, tmp, ensure_ascii=False)
                tmp.flush()
                os.fsync(tmp.fileno())
            os.replace(tmp_path, path)
        except Exception as ex:
            logger.warning(f"[RgbIrCalibration] Failed to save calibration to {path}: {ex}")
            if tmp_path and os.path.exists(tmp_path):
                try:
                    os.remove(tmp_path)
                except OSError:
                    pass

    @classmethod
    def load(cls, path: str) -> Optional["RgbIrCalibration"]:
        if not path or not os.path.exists(path):
            return None
        try:
            with open(path, "r", encoding="utf-8") as f:
                data = json.load(f)
            return cls.from_dict(data)
        except Exception as ex:
            logger.warning(f"[RgbIrCalibration] Failed to load calibration from {path}: {ex}")
            return None
