"""
Antigravity Attendance System V3.0 - Temporal Evidence Queue
Rolling window positive evidence accumulator with absolute veto authority (fail-closed architecture).
"""

from collections import deque
from dataclasses import dataclass
from typing import Optional, List, Dict, Any
import numpy as np


@dataclass
class FrameEvidence:
    """Per-frame multimodal biometric evidence record."""
    timestamp: float
    is_paired: bool
    ir_liveness_score: float
    ir_liveness_pass: bool
    rgb_veto: bool
    ir_veto: bool
    quality_ok: bool
    reason: str = ""


class TemporalEvidenceQueue:
    """
    Maintains a rolling 8-frame temporal queue for a face track.
    Implements the 'Paired-Face Liveness + Veto' fail-closed paradigm:
    - Default state is CLOSED (no attendance allowed).
    - Requires M positive frames (paired face + living NIR reflectance + acceptable quality).
    - Any affirmative spoof signal triggers an immediate VETO that purges history and blocks verification.
    """

    def __init__(
        self,
        window_size: int = 8,
        min_positive_frames: int = 5,
        fast_pass_positive_frames: int = 2,
        fast_pass_threshold: float = 0.88,
        veto_lockout_seconds: float = 8.0
    ):
        self.window_size = window_size
        self.min_positive_frames = min_positive_frames
        self.fast_pass_positive_frames = fast_pass_positive_frames
        self.fast_pass_threshold = fast_pass_threshold
        self.veto_lockout_seconds = veto_lockout_seconds

        self.queue: deque = deque(maxlen=window_size)
        self.veto_active: bool = False
        self.veto_reason: str = ""
        self.veto_until: float = 0.0

    def add_frame(
        self,
        is_paired: bool,
        ir_liveness_score: float,
        ir_liveness_pass: bool,
        rgb_veto: bool,
        ir_veto: bool,
        quality_ok: bool,
        timestamp: float,
        reason: str = ""
    ) -> None:
        """Adds a frame observation and updates the veto and evidence state."""
        # Check for affirmative veto signals
        has_veto = bool(rgb_veto or ir_veto)

        if has_veto:
            self.veto_active = True
            self.veto_until = max(self.veto_until, timestamp + self.veto_lockout_seconds)
            self.veto_reason = reason or ("Veto: Phát hiện điện thoại / màn hình" if rgb_veto else "Veto: Phát hiện lóa quang học / ảnh in IR")
            self.queue.clear()  # Purge all positive evidence immediately upon fraud attempt!
            return

        # Check if previous veto lockout has expired
        if self.veto_active:
            if timestamp >= self.veto_until:
                self.veto_active = False
                self.veto_reason = ""
            else:
                # Still within lockout duration
                return

        evidence = FrameEvidence(
            timestamp=timestamp,
            is_paired=is_paired,
            ir_liveness_score=float(ir_liveness_score),
            ir_liveness_pass=bool(ir_liveness_pass),
            rgb_veto=False,
            ir_veto=False,
            quality_ok=bool(quality_ok),
            reason=reason
        )
        self.queue.append(evidence)

    def is_vetoed(self, current_time: float) -> bool:
        """Returns True if the track is under an active fraud veto or lockout."""
        if self.veto_active:
            if current_time < self.veto_until:
                return True
            else:
                self.veto_active = False
                self.veto_reason = ""
        return False

    def evaluate_consensus(self, current_time: float) -> Dict[str, Any]:
        """
        Evaluates temporal consensus across the rolling evidence window.
        Returns:
            - is_consensus_passed: bool
            - positive_count: int
            - window_size: int
            - mean_ir_liveness: float
            - veto_active: bool
            - reason: str
        """
        if self.is_vetoed(current_time):
            return {
                "is_consensus_passed": False,
                "positive_count": 0,
                "window_size": len(self.queue),
                "mean_ir_liveness": 0.0,
                "veto_active": True,
                "reason": self.veto_reason or "Đang trong thời gian khóa chống gian lận"
            }

        if not self.queue:
            return {
                "is_consensus_passed": False,
                "positive_count": 0,
                "window_size": 0,
                "mean_ir_liveness": 0.0,
                "veto_active": False,
                "reason": "Chưa có khung hình nào trong hàng đợi bằng chứng"
            }

        positive_count = 0
        ir_scores: List[float] = []

        for ev in self.queue:
            ir_scores.append(ev.ir_liveness_score)
            is_positive = (
                ev.is_paired
                and ev.ir_liveness_pass
                and ev.quality_ok
                and not ev.rgb_veto
                and not ev.ir_veto
            )
            if is_positive:
                positive_count += 1

        mean_ir_score = float(np.mean(ir_scores)) if ir_scores else 0.0

        # Fast pass criteria for exceptionally clear bona fide presentations
        if mean_ir_score >= self.fast_pass_threshold and positive_count >= self.fast_pass_positive_frames:
            return {
                "is_consensus_passed": True,
                "positive_count": positive_count,
                "window_size": len(self.queue),
                "mean_ir_liveness": round(mean_ir_score, 3),
                "veto_active": False,
                "reason": f"Xác thực nhanh người thật (IR Fast Pass {positive_count}/{self.fast_pass_positive_frames})"
            }

        # Standard temporal consensus (e.g. 5 out of 8 frames)
        if positive_count >= self.min_positive_frames:
            return {
                "is_consensus_passed": True,
                "positive_count": positive_count,
                "window_size": len(self.queue),
                "mean_ir_liveness": round(mean_ir_score, 3),
                "veto_active": False,
                "reason": f"Đạt đồng thuận chuỗi thời gian ({positive_count}/{self.min_positive_frames} khung)"
            }

        return {
            "is_consensus_passed": False,
            "positive_count": positive_count,
            "window_size": len(self.queue),
            "mean_ir_liveness": round(mean_ir_score, 3),
            "veto_active": False,
            "reason": f"Đang tích lũy bằng chứng dương ({positive_count}/{self.min_positive_frames} khung)"
        }

    def reset(self) -> None:
        """Resets queue state for a newly entering student."""
        self.queue.clear()
        self.veto_active = False
        self.veto_reason = ""
        self.veto_until = 0.0
