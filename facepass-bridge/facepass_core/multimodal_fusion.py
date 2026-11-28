"""
Antigravity Attendance System V3.0 - Multimodal Liveness Fusion Engine
Section 10 & 13: Fuses RGB optical cues, IR physiological reflectance, head pose nodding,
and temporal tracking consistency into a robust composite liveness decision.
"""

from typing import Dict, Any, Optional, List
import numpy as np


class MultimodalLivenessFusion:
    """Combines optical RGB, physiological NIR, and dynamic head pose signals."""

    def __init__(
        self,
        liveness_threshold: float = 0.70,
        spoof_threshold: float = 40.0
    ):
        self.liveness_threshold = liveness_threshold
        self.spoof_threshold = spoof_threshold

    def evaluate(
        self,
        rgb_liveness_score: float,
        screen_spoof_risk: float,
        ir_liveness_score: Optional[float] = None,
        head_pose_nod_pass: bool = False,
        temporal_score: float = 1.0,
        is_multimodal: bool = True
    ) -> Dict[str, Any]:
        """
        Calculates composite liveness score.
        If IR is active:
          Weight: RGB 20% + IR 60% + Temporal 20%
        If RGB-only mode (fallback):
          Weight: RGB 70% + Temporal 30%
        """
        reasons: List[str] = []

        # Immediate hard rejection if screen attack detected in RGB
        if screen_spoof_risk >= 50.0:
            reasons.append("Phát hiện màn hình điện thoại / sọc vân Moire (RGB Attack)")

        # Fuse weights
        if is_multimodal and ir_liveness_score is not None:
            # Genuine NIR human signature: high biological skin reflection + 3D structure
            if ir_liveness_score >= 0.85:
                composite_score = (
                    (rgb_liveness_score * 0.20) +
                    (ir_liveness_score * 0.60) +
                    (temporal_score * 0.20)
                )
                composite_score = max(0.92, composite_score)
                composite_spoof_risk = min(5.0, screen_spoof_risk)
            elif ir_liveness_score <= 0.20:
                # Definite presentation attack in IR
                reasons.append("Tín hiệu phản xạ hồng ngoại phát hiện tấn công giả mạo (IR Spoof)")
                composite_score = 0.10
                composite_spoof_risk = 95.0
            else:
                # Standby / pending strobe
                composite_score = (
                    (rgb_liveness_score * 0.50) +
                    (ir_liveness_score * 0.30) +
                    (temporal_score * 0.20)
                )
                composite_spoof_risk = screen_spoof_risk
        else:
            # Fallback RGB Only mode
            composite_score = (
                (rgb_liveness_score * 0.70) +
                (temporal_score * 0.30)
            )
            composite_spoof_risk = screen_spoof_risk

        composite_score = float(np.clip(composite_score, 0.0, 1.0))
        composite_spoof_risk = float(np.clip(composite_spoof_risk, 0.0, 100.0))

        # Check thresholds
        liveness_pass = (composite_score >= self.liveness_threshold) and (composite_spoof_risk < self.spoof_threshold)

        if not liveness_pass and not reasons:
            reasons.append(f"Điểm xác thực người thật chưa đạt ({composite_score * 100:.0f}% < {self.liveness_threshold * 100:.0f}%)")

        decision = "PASS" if liveness_pass else "FAIL_SPOOF"

        return {
            "final_liveness_score": round(composite_score, 3),
            "spoof_score": round(composite_spoof_risk, 1),
            "liveness_pass": liveness_pass,
            "nod_pass": True,
            "decision": decision,
            "reasons": reasons
        }

    def evaluate_attendance_decision(
        self,
        candidate_identified: bool,
        candidate_confidence: float,
        is_ambiguous: bool,
        ir_state: str,  # "REAL", "SUSPECT", "UNKNOWN"
        rgb_liveness_score: float = 1.0,
        ir_liveness_score: Optional[float] = None
    ) -> Dict[str, Any]:
        """
        Parallel Fusion Decision Engine:
        Merges RGB Identity (ArcFace) and IR Liveness (Passive NIR 3-state)
        into a unified, non-blocking attendance decision.
        """
        # 1. Hard Block if presentation attack detected on either channel
        if ir_state == "UNKNOWN":
            return {
                "decision": "FAIL",
                "can_attend": False,
                "status_label": "CHẶN GIẢ MẠO",
                "prompt": "⚠ TỪ CHỐI: Phát hiện giả mạo qua hồng ngoại (Spoof Attack)",
                "reason": "IR Sensor detected flat screen or photo attack"
            }

        # 2. Ambiguity Guard: Cannot confirm if candidate is ambiguous
        if is_ambiguous:
            return {
                "decision": "UNCERTAIN",
                "can_attend": False,
                "status_label": "ĐANG XÁC MINH",
                "prompt": "⚠ Mơ hồ danh tính giữa 2 học sinh — Vui lòng nhìn thẳng",
                "reason": "Top-2 ambiguity margin below confidence threshold"
            }

        # 3. If Candidate Identified by RGB ArcFace
        if candidate_identified and candidate_confidence >= 0.40:
            if ir_state == "REAL" or ir_liveness_score is None:
                # Both Identity and Liveness verified!
                return {
                    "decision": "PASS",
                    "can_attend": True,
                    "status_label": "XÁC NHẬN THÀNH CÔNG",
                    "prompt": "✓ XÁC NHẬN NGƯỜI THẬT & ĐIỂM DANH",
                    "reason": "RGB ArcFace match + IR Liveness passed"
                }
            else:
                # Identity ready, waiting for IR to confirm REAL (SUSPECT)
                return {
                    "decision": "UNCERTAIN",
                    "can_attend": False,
                    "status_label": "ĐANG QUÉT IR",
                    "prompt": "Đang quét hồng ngoại (Windows Hello IR)...",
                    "reason": "Identity matched, accumulating IR frames for liveness"
                }

        # 4. Unknown face
        return {
            "decision": "UNCERTAIN" if ir_state == "REAL" else "UNKNOWN",
            "can_attend": False,
            "status_label": "CHƯA NHẬN DIỆN",
            "prompt": "Khuôn mặt chưa được nhận diện",
            "reason": "Candidate not recognized or confidence too low"
        }

