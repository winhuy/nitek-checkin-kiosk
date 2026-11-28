"""
Antigravity Attendance System V3.0 - Multi-Face Tracker
Centroid + IoU tracking engine maintaining consistent track IDs across frames.
"""

import numpy as np
from typing import List, Tuple, Dict, Optional, Any
from facepass_core.track_state import FaceTrack, TrackStatus
from facepass_core.assignment import optimal_assignment


def calculate_iou(boxA: Tuple[int, int, int, int], boxB: Tuple[int, int, int, int]) -> float:
    # box format: (x, y, w, h)
    xA = max(boxA[0], boxB[0])
    yA = max(boxA[1], boxB[1])
    xB = min(boxA[0] + boxA[2], boxB[0] + boxB[2])
    yB = min(boxA[1] + boxA[3], boxB[1] + boxB[3])

    interArea = max(0, xB - xA) * max(0, yB - yA)
    boxAArea = boxA[2] * boxA[3]
    boxBArea = boxB[2] * boxB[3]

    unionArea = float(boxAArea + boxBArea - interArea)
    if unionArea <= 0:
        return 0.0
    return interArea / unionArea


class MultiFaceTracker:
    def __init__(self, iou_threshold: float = 0.2, max_lost_frames: int = 8, max_distance: float = 160.0):
        self.iou_threshold = iou_threshold
        self.max_lost_frames = max_lost_frames
        self.max_distance = max_distance
        self.tracks: Dict[str, FaceTrack] = {}
        self._next_id: int = 1

    def update(self, detections: List[Dict[str, Any]]) -> List[FaceTrack]:
        """
        Robust multi-face tracking with dynamic search radius, velocity projection, and smooth ID persistence.
        Optimized for high-speed consecutive student attendance check-ins.
        """
        active_tracks = list(self.tracks.values())

        if not detections:
            for track in active_tracks:
                track.mark_missed()
            self._cleanup_lost()
            return [t for t in self.tracks.values() if t.status != TrackStatus.LOST]

        if not active_tracks:
            for det in detections:
                self._create_track(det["bbox"], det.get("landmarks"))
            return [t for t in self.tracks.values() if t.lost_counter == 0]

        num_tracks = len(active_tracks)
        num_dets = len(detections)

        cost_matrix = np.zeros((num_tracks, num_dets), dtype=np.float32)

        for i, track in enumerate(active_tracks):
            pred_box = track.predict_bbox()
            pred_cx = pred_box[0] + pred_box[2] / 2.0
            pred_cy = pred_box[1] + pred_box[3] / 2.0
            curr_cx = track.bbox[0] + track.bbox[2] / 2.0
            curr_cy = track.bbox[1] + track.bbox[3] / 2.0
            track_sz = max(track.bbox[2], track.bbox[3])

            for j, det in enumerate(detections):
                det_cx = det["bbox"][0] + det["bbox"][2] / 2.0
                det_cy = det["bbox"][1] + det["bbox"][3] / 2.0
                det_sz = max(det["bbox"][2], det["bbox"][3])

                # Max displacement for a human face between adjacent frames (sub-second)
                search_radius = min(self.max_distance, max(track_sz, det_sz) * 1.5)

                dist_pred = np.hypot(pred_cx - det_cx, pred_cy - det_cy)
                dist_curr = np.hypot(curr_cx - det_cx, curr_cy - det_cy)
                min_dist = min(dist_pred, dist_curr)

                iou_raw = calculate_iou(track.bbox, det["bbox"])
                iou_pred = calculate_iou(pred_box, det["bbox"])
                best_iou = max(iou_raw, iou_pred)

                scale_ratio = min(track_sz, det_sz) / max(1, max(track_sz, det_sz))

                # If track has finished attendance, be strict to prevent cross-person contamination
                if track.attendance_marked:
                    # Strict isolation: Attended track only matches the exact same person standing still.
                    # Any movement or new person immediately gets a fresh track.
                    if best_iou < 0.50 or min_dist > (track_sz * 0.25):
                        similarity = 0.0
                    else:
                        dist_score = max(0.0, 1.0 - (min_dist / max(1.0, search_radius)))
                        similarity = best_iou * 0.70 + dist_score * 0.30
                elif min_dist <= search_radius:
                    dist_score = max(0.0, 1.0 - (min_dist / max(1.0, search_radius)))
                    similarity = best_iou * 0.45 + dist_score * 0.40 + scale_ratio * 0.15
                else:
                    similarity = 0.0

                # Zero overlap gate: if IoU is 0 and distance is beyond search radius, do not match
                if best_iou <= 0.0 and min_dist > (track_sz * 1.0):
                    similarity = 0.0

                cost_matrix[i, j] = similarity

        matched_tracks = set()
        matched_dets = set()

        # Optimal 1-to-1 assignment maximizing total similarity
        for i, j in optimal_assignment(cost_matrix, 0.25):
            track = active_tracks[i]
            det = detections[j]

            track.update_bbox(det["bbox"], det.get("landmarks"))
            track.detection_score = float(det.get("score", 1.0))  # persist latest YuNet confidence
            matched_tracks.add(track.track_id)
            matched_dets.add(j)

        # Unmatched tracks
        for track in active_tracks:
            if track.track_id not in matched_tracks:
                track.mark_missed()

        for j, det in enumerate(detections):
            if j not in matched_dets:
                self._create_track(det["bbox"], det.get("landmarks"), det.get("score", 1.0))

        self._cleanup_lost()
        return [t for t in self.tracks.values() if t.status != TrackStatus.LOST]

    def _create_track(self, bbox: Tuple[int, int, int, int], landmarks: Optional[np.ndarray], score: float = 1.0) -> FaceTrack:
        track_id = f"TRK_{self._next_id:03d}"
        self._next_id += 1
        track = FaceTrack(track_id=track_id, bbox=bbox, landmarks=landmarks)
        track.detection_score = float(score)  # store initial YuNet detection confidence
        self.tracks[track_id] = track
        return track

    def _cleanup_lost(self) -> None:
        to_delete = []
        for tid, track in self.tracks.items():
            # A track that finished attendance should be evicted immediately when the subject leaves (lost >= 1)
            # to let the next consecutive student get a clean track instantly
            if track.attendance_marked and track.lost_counter >= 1:
                to_delete.append(tid)
            elif track.status == TrackStatus.LOST or track.lost_counter > self.max_lost_frames:
                to_delete.append(tid)

        for tid in to_delete:
            del self.tracks[tid]

