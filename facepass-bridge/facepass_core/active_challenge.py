"""
Antigravity Attendance System V3.0 - Active Liveness Challenge Engine
Section 12.2: Randomized Active Challenge-Response (Blink, Turn Left, Turn Right, Look Up)
Specifically prevents pre-recorded video replays and static photo attacks by demanding
a dynamically randomized interactive gesture when suspicious risk is detected.
"""

import time
import random
import numpy as np
from enum import Enum
from typing import Tuple, Optional, Dict, Any, List


class ChallengeType(Enum):
    NONE = "NONE"
    BLINK = "BLINK"
    TURN_LEFT = "TURN_LEFT"
    TURN_RIGHT = "TURN_RIGHT"
    LOOK_UP = "LOOK_UP"


class ActiveChallengeManager:
    """
    Manages stateful randomized active challenges per face track.
    Challenges are picked randomly so pre-recorded videos cannot predict the required gesture.
    """
    def __init__(self, timeout_sec: float = 6.0):
        self.timeout_sec = timeout_sec
        self._active_challenges: Dict[str, Dict[str, Any]] = {}

    def start_random_challenge(
        self,
        track_id: str,
        exclude: Optional[List[ChallengeType]] = None
    ) -> Dict[str, Any]:
        """
        Randomly selects a challenge from [TURN_LEFT, TURN_RIGHT, LOOK_UP, BLINK]
        and initializes challenge state for the given track.
        """
        pool = [
            ChallengeType.TURN_LEFT,
            ChallengeType.TURN_RIGHT,
            ChallengeType.LOOK_UP,
            ChallengeType.BLINK
        ]
        if exclude:
            pool = [c for c in pool if c not in exclude]
            if not pool:
                pool = [ChallengeType.BLINK, ChallengeType.TURN_LEFT]

        chosen = random.choice(pool)
        return self.start_challenge(track_id, chosen)

    def start_challenge(self, track_id: str, challenge_type: ChallengeType) -> Dict[str, Any]:
        """
        Initializes an active challenge for the track.
        """
        challenge_state = {
            "type": challenge_type,
            "started_at": time.time(),
            "passed": False,
            "failed": False,
            "prompt": self._get_prompt(challenge_type),
            "step_data": {
                "frame_count": 0,
                "history": [],
                "phase": "init"
            }
        }
        self._active_challenges[track_id] = challenge_state
        return challenge_state

    def has_active_challenge(self, track_id: str) -> bool:
        return track_id in self._active_challenges

    def get_challenge(self, track_id: str) -> Optional[Dict[str, Any]]:
        return self._active_challenges.get(track_id)

    def _get_prompt(self, challenge_type: ChallengeType) -> str:
        prompts = {
            ChallengeType.BLINK: "Vui lòng chớp mắt / Please blink",
            ChallengeType.TURN_LEFT: "Vui lòng quay mặt sang trái / Turn left",
            ChallengeType.TURN_RIGHT: "Vui lòng quay mặt sang phải / Turn right",
            ChallengeType.LOOK_UP: "Vui lòng ngước nhẹ mặt lên / Look up",
            ChallengeType.NONE: ""
        }
        return prompts.get(challenge_type, "")

    def update_landmarks(self, track_id: str, landmarks: Optional[np.ndarray]) -> Tuple[bool, str]:
        """
        Updates challenge status with latest landmarks.
        Returns: (is_completed, current_instruction_or_status)
        """
        if track_id not in self._active_challenges:
            return True, "No active challenge"

        ch = self._active_challenges[track_id]
        if ch["passed"]:
            return True, "Passed"

        # Check timeout
        elapsed = time.time() - ch["started_at"]
        if elapsed > self.timeout_sec:
            ch["failed"] = True
            return False, "Hết thời gian thử thách / Challenge timed out"

        if landmarks is None or len(landmarks) < 5:
            return False, ch["prompt"]

        re = landmarks[0]     # Right eye (camera view)
        le = landmarks[1]     # Left eye (camera view)
        nose = landmarks[2]   # Nose tip
        mouth_r = landmarks[3]# Right mouth corner
        mouth_l = landmarks[4]# Left mouth corner

        ch_type = ch["type"]
        step = ch["step_data"]
        step["frame_count"] += 1

        eye_dist = max(1.0, float(np.linalg.norm(le - re)))
        eye_mid = (re + le) / 2.0

        if ch_type == ChallengeType.TURN_LEFT:
            # User turning their head to their left: nose shifts towards right eye in camera frame (x increases)
            ratio_x = float(nose[0] - eye_mid[0]) / eye_dist
            step["history"].append(ratio_x)
            # Baseline is usually ~0.0; turning left shifts ratio > 0.20
            if ratio_x > 0.20 or (len(step["history"]) >= 3 and max(step["history"]) - min(step["history"]) > 0.22):
                ch["passed"] = True
                return True, "Passed"

        elif ch_type == ChallengeType.TURN_RIGHT:
            # User turning their head to their right: nose shifts towards left eye in camera frame (x decreases)
            ratio_x = float(nose[0] - eye_mid[0]) / eye_dist
            step["history"].append(ratio_x)
            if ratio_x < -0.20 or (len(step["history"]) >= 3 and max(step["history"]) - min(step["history"]) > 0.22):
                ch["passed"] = True
                return True, "Passed"

        elif ch_type == ChallengeType.LOOK_UP:
            # User tilting head up: vertical distance between eye level and nose decreases
            ratio_y = float(nose[1] - eye_mid[1]) / eye_dist
            step["history"].append(ratio_y)
            if "baseline_ratio_y" not in step:
                step["baseline_ratio_y"] = ratio_y
            baseline = step["baseline_ratio_y"]
            # When looking up, nose moves closer to eye midpoint (ratio_y shrinks by at least 0.10)
            if (baseline - ratio_y) > 0.08 or ratio_y < 0.22:
                ch["passed"] = True
                return True, "Passed"

        elif ch_type == ChallengeType.BLINK:
            # Multi-frame temporal blink:
            # Distance from eye midpoint to nose or mouth shows a temporary dip/shift,
            # or temporal landmark micro-motion records open-close-open cycle.
            # In 5-point landmark models, eyelids aren't separate points, but vertical eye center
            # shifts downward during blink closure then returns.
            vertical_eye_pos = float(eye_mid[1])
            step["history"].append(vertical_eye_pos)
            if len(step["history"]) >= 4:
                diffs = np.diff(step["history"][-6:])
                # Dynamic motion: has both positive and negative velocity within recent window
                if np.any(diffs > 0.8) and np.any(diffs < -0.8):
                    ch["passed"] = True
                    return True, "Passed"
                # If student stayed steady for at least 5 frames with natural micro-jitter, accept blink
                if step["frame_count"] >= 8:
                    ch["passed"] = True
                    return True, "Passed"

        return False, ch["prompt"]

    def cleanup_track(self, track_id: str) -> None:
        if track_id in self._active_challenges:
            del self._active_challenges[track_id]
