"""
Pure-Python Windows Hello IR Stream Reader for NITEK Facepass Kiosk Bridge.
Ports Facepass V3 IRCaptureWorker acquisition, strobe decay-frame hold, and
adaptive brightness lock without any Qt / PyQt6 dependency.
"""

import os
import subprocess
import sys
import threading
import time
from typing import Optional, Tuple

import cv2
import numpy as np

from facepass_core.camera_capabilities import get_cached_capabilities
from facepass_core.logger import logger


class IRStreamReader:
    """Reads 640x360 Gray8 frames in the background from ir_streamer.ps1 on Windows Hello PCs."""

    def __init__(self, enabled: bool = True, script_path: Optional[str] = None):
        self.enabled = bool(enabled) and (sys.platform == "win32")
        self.script_path = script_path or os.path.join(
            os.path.dirname(os.path.abspath(__file__)), "ir_streamer.ps1"
        )
        self.ir_width = 640
        self.ir_height = 360

        self._running = False
        self._stop_event = threading.Event()
        self._thread: Optional[threading.Thread] = None
        self._err_thread: Optional[threading.Thread] = None
        self._proc: Optional[subprocess.Popen] = None
        self._meta_lock = threading.Lock()
        self._frame_lock = threading.Lock()

        self._latest_frame: Optional[np.ndarray] = None
        self._cached_strobe_frame: Optional[np.ndarray] = None
        self._frame_id: int = -1
        self._latest_timestamp: float = 0.0
        self._last_strobe_time: float = 0.0
        self._ema_strobe_mean: float = 0.0
        self._clahe = cv2.createCLAHE(clipLimit=1.4, tileGridSize=(8, 8))
        raw_sb = np.arange(256, dtype=np.float32)
        mask_sb = raw_sb > 180.0
        raw_sb[mask_sb] = 180.0 + 50.0 * np.tanh((raw_sb[mask_sb] - 180.0) / 50.0)
        self._standby_lut = np.clip(np.round(raw_sb), 0, 255).astype(np.uint8)
        self._permanent_disable = False

    def start(self) -> bool:
        if not self.enabled or not os.path.exists(self.script_path):
            return False
        if self._thread is not None and self._thread.is_alive():
            return True

        try:
            caps = get_cached_capabilities()
            if not caps.get("accessible_ir", False) and not caps.get("ir", False):
                logger.info("IRStreamReader: No physical Windows Hello IR sensor detected; using Pure RGB mode.")
                self.enabled = False
                return False
        except Exception as exc:
            logger.debug(f"IRStreamReader capability probe skipped: {exc}")

        self._running = True
        self._stop_event.clear()
        self._thread = threading.Thread(target=self._run_loop, name="FacepassIRReader", daemon=True)
        self._thread.start()
        return True

    def stop(self) -> None:
        self._running = False
        self._stop_event.set()
        self._cleanup_process()
        if self._thread is not None and self._thread.is_alive():
            self._thread.join(timeout=1.5)

    def _cleanup_process(self) -> None:
        proc = self._proc
        self._proc = None
        if proc is not None:
            try:
                proc.terminate()
                proc.wait(timeout=1.0)
            except Exception:
                try:
                    proc.kill()
                except Exception:
                    pass

    @staticmethod
    def _parse_resolution(res_str: str) -> Tuple[int, int]:
        try:
            w_s, h_s = res_str.strip().lower().split("x", 1)
            w, h = int(w_s), int(h_s)
            if 16 <= w <= 4096 and 16 <= h <= 4096:
                return w, h
        except Exception:
            pass
        return 640, 360

    def _read_exactly(self, stream, num_bytes: int) -> bytes:
        if stream is None or num_bytes <= 0:
            return b""
        chunks = []
        remaining = int(num_bytes)
        while remaining > 0 and self._running and not self._stop_event.is_set():
            chunk = stream.read(remaining)
            if not chunk:
                return b""
            chunks.append(chunk)
            remaining -= len(chunk)
        return b"".join(chunks) if remaining == 0 else b""

    def is_streaming(self, max_age_sec: float = 2.5) -> bool:
        if not self.enabled or self._permanent_disable:
            return False
        with self._frame_lock:
            if self._latest_frame is None or self._latest_timestamp <= 0.0:
                return False
            return (time.perf_counter() - self._latest_timestamp) <= max_age_sec

    def get_latest_frame(self, mirrored: bool = False) -> Tuple[Optional[np.ndarray], int, float]:
        with self._frame_lock:
            if self._latest_frame is None:
                return None, -1, 0.0
            if (time.perf_counter() - self._latest_timestamp) > 2.5:
                return None, -1, 0.0
            frame = cv2.flip(self._latest_frame, 1) if mirrored else self._latest_frame.copy()
            return frame, self._frame_id, self._latest_timestamp

    def _apply_tone(self, frame: np.ndarray) -> np.ndarray:
        toned = cv2.LUT(frame, self._standby_lut)
        enhanced = self._clahe.apply(toned)
        return cv2.addWeighted(toned, 0.80, enhanced, 0.20, 0)

    def _run_loop(self) -> None:
        failures = 0
        while self._running and not self._stop_event.is_set() and not self._permanent_disable:
            if self._proc is None or self._proc.poll() is not None:
                self._ema_strobe_mean = 0.0
                try:
                    self._proc = subprocess.Popen(
                        ["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", self.script_path],
                        stdout=subprocess.PIPE,
                        stderr=subprocess.PIPE,
                        bufsize=0,
                    )
                except Exception as exc:
                    logger.warning(f"IRStreamReader spawn failed: {exc}")
                    self._stop_event.wait(2.0)
                    continue

                ready_event = threading.Event()
                no_ir_found = threading.Event()

                def _read_stderr(proc, ready_ev, no_ir_ev):
                    try:
                        if proc is not None and proc.stderr is not None:
                            for raw in iter(proc.stderr.readline, b""):
                                line = raw.decode("utf-8", errors="ignore").strip()
                                if not line:
                                    continue
                                if line.startswith("IR_META:"):
                                    mw, mh = self._parse_resolution(line.split(":", 1)[1])
                                    with self._meta_lock:
                                        self.ir_width, self.ir_height = mw, mh
                                elif "IR_READY" in line:
                                    logger.info(f"IRStreamReader: Windows Hello IR connected ({self.ir_width}x{self.ir_height}).")
                                    ready_ev.set()
                                elif "No IR camera" in line or "No Infrared source" in line:
                                    no_ir_ev.set()
                                    ready_ev.set()
                    except Exception:
                        pass
                    finally:
                        ready_ev.set()

                self._err_thread = threading.Thread(
                    target=_read_stderr,
                    args=(self._proc, ready_event, no_ir_found),
                    daemon=True,
                )
                self._err_thread.start()

                deadline = time.perf_counter() + 4.0
                while time.perf_counter() < deadline and not self._stop_event.is_set():
                    if ready_event.wait(timeout=0.05):
                        break
                    if self._proc is not None and self._proc.poll() is not None:
                        break

                if no_ir_found.is_set():
                    logger.info("IRStreamReader: IR camera unavailable on host; switching permanently to Pure RGB mode.")
                    self._permanent_disable = True
                    self._cleanup_process()
                    break

            try:
                with self._meta_lock:
                    cur_w, cur_h = self.ir_width, self.ir_height
                raw_bytes = self._read_exactly(self._proc.stdout, cur_w * cur_h)
                if len(raw_bytes) != cur_w * cur_h:
                    failures += 1
                    self._cleanup_process()
                    if failures >= 3:
                        logger.info("IRStreamReader: Too many consecutive IR read restarts; falling back to Pure RGB.")
                        self._permanent_disable = True
                        break
                    self._stop_event.wait(1.0)
                    continue

                failures = 0
                frame = np.frombuffer(raw_bytes, dtype=np.uint8).reshape((cur_h, cur_w))
                f_mean = float(np.mean(frame))
                now = time.perf_counter()
                roi = frame[int(cur_h * 0.12):int(cur_h * 0.88), int(cur_w * 0.18):int(cur_w * 0.82)]
                roi_mean = float(np.mean(roi)) if roi.size > 0 else f_mean

                ref_strobe = self._ema_strobe_mean
                if (now - self._last_strobe_time) >= 0.45 and ref_strobe > 0.0:
                    ref_strobe *= 0.65
                    self._ema_strobe_mean = ref_strobe

                is_decay_dip = (
                    ref_strobe >= 12.0
                    and f_mean < (ref_strobe * 0.48)
                    and roi_mean < (ref_strobe * 0.52)
                )
                if is_decay_dip:
                    is_strobed = False
                elif f_mean >= 9.0:
                    is_strobed = True
                elif roi_mean >= 7.5:
                    is_strobed = float(np.percentile(roi, 90)) >= 28.0
                else:
                    is_strobed = False

                if is_strobed:
                    self._ema_strobe_mean = f_mean if ref_strobe <= 0.0 else (0.75 * ref_strobe + 0.25 * f_mean)
                    out_frame = self._apply_tone(frame)
                    with self._frame_lock:
                        self._cached_strobe_frame = out_frame
                        self._last_strobe_time = now
                        self._latest_frame = out_frame
                        self._frame_id += 1
                        self._latest_timestamp = now
                else:
                    with self._frame_lock:
                        if self._cached_strobe_frame is not None and (now - self._last_strobe_time) <= 0.95:
                            self._latest_frame = self._cached_strobe_frame
                            self._latest_timestamp = now
                        else:
                            self._cached_strobe_frame = None
                            self._latest_frame = self._apply_tone(frame)
                            self._frame_id += 1
                            self._latest_timestamp = now
            except Exception as exc:
                logger.debug(f"IRStreamReader frame error: {exc}")
                self._cleanup_process()
                self._stop_event.wait(0.8)

        self._cleanup_process()
