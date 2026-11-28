"""
Antigravity Attendance System V3.0 - Paired-Face Matcher
Module for 1-to-1 cross-modal pairing of RGB faces with IR physiological faces.
Defends against proxy attendance, photo presentations, and uncoupled spoof attacks.
"""

from dataclasses import dataclass
from typing import List, Tuple, Optional, Dict, Any
import numpy as np
import cv2

from facepass_core.assignment import optimal_assignment
from facepass_core.logger import logger


@dataclass
class PairedFaceResult:
    """Represents cross-modal face pairing result for an RGB track/detection."""
    rgb_track_id: Optional[str] = None
    ir_track_id: Optional[str] = None  # Unified ID shared between RGB and IR cameras
    rgb_bbox: Tuple[int, int, int, int] = (0, 0, 0, 0)
    is_paired: bool = False
    is_orphan: bool = True  # True if face exists in RGB but has no matching IR counterpart
    is_ambiguous: bool = False
    ir_bbox: Optional[Tuple[int, int, int, int]] = None
    ir_landmarks: Optional[np.ndarray] = None
    match_score: float = 0.0
    iou: float = 0.0
    norm_center_dist: float = 1.0
    size_ratio: float = 0.0
    pair_reason: str = ""


class PairedFaceMatcher:
    """
    Cross-Modal Face Pairing Engine (RGB <-> NIR).
    Matches RGB face bounding boxes with IR camera detections via:
    1. Parallax-corrected coordinate projection.
    2. Composite matching metric: IoU + Center Proximity + Size Ratio.
    3. Strict 1-to-1 unicity constraint (no IR face can pair with multiple RGB faces).
    """

    def __init__(
        self,
        parallax_dx_ratio: float = 0.45,
        max_norm_dist: float = 1.15,
        min_size_ratio: float = 0.18,
        min_match_score: float = 0.25,
        ambiguity_margin: float = 0.08,
        calibration: Optional[Any] = None,
    ):
        self.parallax_dx_ratio = parallax_dx_ratio
        self.max_norm_dist = max_norm_dist
        self.min_size_ratio = min_size_ratio
        self.min_match_score = min_match_score
        self.ambiguity_margin = ambiguity_margin
        self.calibration = calibration

    def set_calibration(self, calib: Optional[Any]) -> None:
        self.calibration = calib

    def project_rgb_bbox_to_ir(
        self,
        rgb_bbox: Tuple[int, int, int, int],
        rgb_shape: Tuple[int, int],
        ir_shape: Tuple[int, int]
    ) -> Tuple[int, int, int, int]:
        """
        Projects an RGB bounding box into the IR camera image plane,
        accounting for sensor resolution scaling and optical baseline parallax.
        """
        rgb_h, rgb_w = rgb_shape[:2]
        ir_h, ir_w = ir_shape[:2]

        if self.calibration is not None and self.calibration.is_valid():
            proj_x, proj_y, proj_w, proj_h = self.calibration.project(rgb_bbox, rgb_shape, ir_shape)
            proj_w = int(np.clip(proj_w, 10, max(10, ir_w)))
            proj_h = int(np.clip(proj_h, 10, max(10, ir_h)))
            proj_x = int(np.clip(proj_x, 0, max(0, ir_w - proj_w)))
            proj_y = int(np.clip(proj_y, 0, max(0, ir_h - proj_h)))
            proj_w = int(np.clip(proj_w, 10, max(10, ir_w - proj_x)))
            proj_h = int(np.clip(proj_h, 10, max(10, ir_h - proj_y)))
            return proj_x, proj_y, proj_w, proj_h

        sx = float(ir_w) / float(max(1, rgb_w))
        sy = float(ir_h) / float(max(1, rgb_h))

        bx, by, bw, bh = rgb_bbox
        base_x = int(bx * sx)
        base_y = int(by * sy)
        base_w = int(bw * sx)
        base_h = int(bh * sy)

        # Baseline horizontal parallax compensation
        parallax_dx = int(base_w * self.parallax_dx_ratio)
        proj_x = int(np.clip(base_x + parallax_dx, 0, max(0, ir_w - base_w)))
        proj_y = int(np.clip(base_y, 0, max(0, ir_h - base_h)))
        proj_w = int(np.clip(base_w, 10, ir_w - proj_x))
        proj_h = int(np.clip(base_h, 10, ir_h - proj_y))

        return proj_x, proj_y, proj_w, proj_h

    @staticmethod
    def compute_iou(box_a: Tuple[int, int, int, int], box_b: Tuple[int, int, int, int]) -> float:
        """Computes standard Intersection-over-Union between two (x, y, w, h) boxes."""
        ax, ay, aw, ah = box_a
        bx, by, bw, bh = box_b

        ax2, ay2 = ax + aw, ay + ah
        bx2, by2 = bx + bw, by + bh

        ix1 = max(ax, bx)
        iy1 = max(ay, by)
        ix2 = min(ax2, bx2)
        iy2 = min(ay2, by2)

        iw = max(0, ix2 - ix1)
        ih = max(0, iy2 - iy1)
        intersection = float(iw * ih)

        area_a = float(aw * ah)
        area_b = float(bw * bh)
        union = area_a + area_b - intersection

        if union <= 0.0:
            return 0.0
        return float(np.clip(intersection / union, 0.0, 1.0))

    def compute_composite_metric(
        self,
        proj_bbox: Tuple[int, int, int, int],
        ir_bbox: Tuple[int, int, int, int]
    ) -> Tuple[float, float, float, float]:
        """
        Computes composite similarity between projected RGB box and candidate IR box.
        Returns: (composite_score, iou, norm_center_dist, size_ratio)
        """
        px, py, pw, ph = proj_bbox
        ix, iy, iw, ih = ir_bbox

        iou = self.compute_iou(proj_bbox, ir_bbox)

        # Centers
        pcx = px + pw / 2.0
        pcy = py + ph / 2.0
        icx = ix + iw / 2.0
        icy = iy + ih / 2.0

        dx = abs(pcx - icx)
        dy = abs(pcy - icy)

        max_dx = max(110.0, float(pw) * 0.75)
        max_dy = max(75.0, float(ph) * 0.55)

        norm_center_dist = float((dx / max_dx) * 0.5 + (dy / max_dy) * 0.5)

        rw = min(pw, iw) / float(max(1, max(pw, iw)))
        rh = min(ph, ih) / float(max(1, max(ph, ih)))
        size_ratio = float(rw * rh)

        # Score formulation
        dist_bonus = max(0.0, 1.0 - norm_center_dist)
        composite_score = float(0.40 * iou + 0.40 * dist_bonus + 0.20 * np.sqrt(size_ratio))
        composite_score = float(np.clip(composite_score, 0.0, 1.0))

        return composite_score, iou, norm_center_dist, size_ratio

    def pair_candidates(
        self,
        rgb_items: List[Dict[str, Any]],
        ir_detections: List[Dict[str, Any]],
        rgb_shape: Tuple[int, int],
        ir_shape: Tuple[int, int],
        ir_frame: Optional[np.ndarray] = None
    ) -> List[PairedFaceResult]:
        """
        Pairs a list of RGB candidates (tracks or detections) with IR detections.
        rgb_items must have 'bbox' and optional 'track_id'.
        ir_detections must have 'bbox' and optional 'landmarks'.
        Falls back to projected optical ROI on ir_frame when independent IR detector misses.
        """
        results: List[PairedFaceResult] = []
        if not rgb_items:
            return results

        # Precompute projected bboxes for all RGB candidates
        proj_bboxes = [
            self.project_rgb_bbox_to_ir(item["bbox"], rgb_shape, ir_shape)
            for item in rgb_items
        ]

        # Build candidate score matrix: (rgb_idx, ir_idx) -> metrics
        n_rgb = len(rgb_items)
        n_ir = len(ir_detections)
        multi_candidate = (n_rgb >= 2) or (n_ir >= 2)
        score_matrix = np.full((n_rgb, n_ir), -1.0, dtype=np.float64)
        eligible_metrics: Dict[Tuple[int, int], Tuple[float, float, float, float]] = {}

        if ir_detections:
            for r_idx, (r_item, proj_box) in enumerate(zip(rgb_items, proj_bboxes)):
                r_lm = r_item.get("landmarks")
                rbx, rby, rbw, rbh = r_item["bbox"]
                for i_idx, ir_det in enumerate(ir_detections):
                    ir_box = ir_det["bbox"]
                    score, iou, norm_dist, size_ratio = self.compute_composite_metric(proj_box, ir_box)

                    if multi_candidate:
                        i_lm = ir_det.get("landmarks")
                        if (
                            isinstance(r_lm, np.ndarray) and r_lm.shape == (5, 2) and not np.all(r_lm == 0.0)
                            and isinstance(i_lm, np.ndarray) and i_lm.shape == (5, 2) and not np.all(i_lm == 0.0)
                        ):
                            ibx, iby, ibw, ibh = ir_box
                            norm_r = (r_lm - np.array([rbx, rby], dtype=np.float64)) / np.array(
                                [max(1.0, float(rbw)), max(1.0, float(rbh))], dtype=np.float64
                            )
                            norm_i = (i_lm - np.array([ibx, iby], dtype=np.float64)) / np.array(
                                [max(1.0, float(ibw)), max(1.0, float(ibh))], dtype=np.float64
                            )
                            lm_diff = float(np.mean(np.abs(norm_r - norm_i)))
                            penalty = float(np.clip(1.0 - max(0.0, lm_diff - 0.06) * 2.5, 0.5, 1.0))
                            score = float(np.clip(score * penalty, 0.0, 1.0))

                    is_eligible = (
                        norm_dist <= self.max_norm_dist
                        and size_ratio >= self.min_size_ratio
                        and (iou > 0.0 or norm_dist <= 0.85)
                        and score >= self.min_match_score
                    )
                    if is_eligible:
                        score_matrix[r_idx, i_idx] = score
                        eligible_metrics[(r_idx, i_idx)] = (score, iou, norm_dist, size_ratio)

        assigned = optimal_assignment(score_matrix, self.min_match_score)
        rgb_to_pairing: Dict[int, PairedFaceResult] = {}

        for r_idx, i_idx in assigned:
            score, iou, norm_dist, size_ratio = eligible_metrics[(r_idx, i_idx)]
            r_item = rgb_items[r_idx]
            ir_det = ir_detections[i_idx]

            is_ambiguous = False
            if multi_candidate:
                for j in range(n_ir):
                    if j != i_idx and (r_idx, j) in eligible_metrics:
                        if score_matrix[r_idx, j] >= score - self.ambiguity_margin:
                            is_ambiguous = True
                            break
                if not is_ambiguous:
                    for k in range(n_rgb):
                        if k != r_idx and (k, i_idx) in eligible_metrics:
                            if score_matrix[k, i_idx] >= score - self.ambiguity_margin:
                                is_ambiguous = True
                                break

            if is_ambiguous:
                rgb_to_pairing[r_idx] = PairedFaceResult(
                    rgb_track_id=r_item.get("track_id"),
                    ir_track_id=None,
                    rgb_bbox=r_item["bbox"],
                    is_paired=False,
                    is_orphan=False,
                    is_ambiguous=True,
                    ir_bbox=None,
                    match_score=round(score, 3),
                    iou=round(iou, 3),
                    norm_center_dist=round(norm_dist, 3),
                    size_ratio=round(size_ratio, 3),
                    pair_reason="Mơ hồ ghép cặp RGB-IR (nhiều khuôn mặt quá sát nhau)"
                )
                continue

            ir_box = ir_det["bbox"]
            ir_lm = ir_det.get("landmarks")

            # Add gentle padding to paired IR crop
            ir_h, ir_w = ir_shape[:2]
            fbx, fby, fbw, fbh = ir_box
            pad_x = int(fbw * 0.08)
            pad_y = int(fbh * 0.08)
            cx1 = max(0, fbx - pad_x)
            cy1 = max(0, fby - pad_y)
            cw = min(ir_w - cx1, fbw + pad_x * 2)
            ch = min(ir_h - cy1, fbh + pad_y * 2)
            padded_ir_box = (cx1, cy1, cw, ch)

            rgb_to_pairing[r_idx] = PairedFaceResult(
                rgb_track_id=r_item.get("track_id"),
                ir_track_id=r_item.get("track_id"),  # Unified ID across both cameras
                rgb_bbox=r_item["bbox"],
                is_paired=True,
                is_orphan=False,
                ir_bbox=padded_ir_box,
                ir_landmarks=ir_lm,
                match_score=round(score, 3),
                iou=round(iou, 3),
                norm_center_dist=round(norm_dist, 3),
                size_ratio=round(size_ratio, 3),
                pair_reason="Ghép cặp thành công RGB <-> IR (Chung ID)"
            )

        # Strict Multi-Modal Gating:
        # If Camera IR does NOT detect a human face, NO pairing is allowed!
        # An un-detected IR patch is NEVER falsely paired as a real face.

        # Assemble final list in order of rgb_items
        for r_idx, r_item in enumerate(rgb_items):
            if r_idx in rgb_to_pairing:
                results.append(rgb_to_pairing[r_idx])
            else:
                results.append(PairedFaceResult(
                    rgb_track_id=r_item.get("track_id"),
                    rgb_bbox=r_item["bbox"],
                    is_paired=False,
                    is_orphan=True,
                    ir_bbox=None,
                    match_score=0.0,
                    pair_reason="Mặt không có tương ứng trên IR (Phát hiện ảnh phẳng / proxy / mồ côi)"
                ))

        return results
