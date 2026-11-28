"""
Antigravity Attendance System V3.0 - Hardware IR Emitter & Strobe Controller
Direct hardware control for Windows Hello Infrared (IR) LED Emitters & Illuminators.
Controls UVC Extension Units on Linux (Unit 6, Selectors 4, 5, 6, 19) and holds active sensor handles.
"""

import os
import sys
import time
import glob
import ctypes
import threading
from typing import Optional, List, Dict

try:
    import fcntl
except ImportError:
    fcntl = None

from facepass_core.logger import logger


class UvcXuControlQuery(ctypes.Structure):
    _fields_ = [
        ("unit", ctypes.c_uint8),
        ("selector", ctypes.c_uint8),
        ("query", ctypes.c_uint8),
        ("size", ctypes.c_uint16),
        ("data", ctypes.c_void_p),
    ]


UVCIOC_CTRL_QUERY = 0xC0107521
UVC_SET_CUR = 0x01
UVC_GET_CUR = 0x81


class HardwareIREmitter:
    """Controls physical Infrared LED emitters for Windows Hello cameras."""

    def __init__(self, device_path: Optional[str] = None):
        self.device_path = device_path
        self._is_linux = sys.platform.startswith("linux")
        self._confirmed_devices: List[str] = []
        self._held_fds: Dict[str, int] = {}
        self._lock = threading.RLock()
        self._ctrl_lock = threading.Lock()
        self._cleanup_depth = 0
        self._is_active = False
        self._watchdog_thread: Optional[threading.Thread] = None
        self._watchdog_stop_event: Optional[threading.Event] = None
        self._strobe_thread: Optional[threading.Thread] = None
        self._strobe_stop_event: Optional[threading.Event] = None
        self._stop_event = threading.Event()

    def _disable_usb_autosuspend(self) -> None:
        """Disables USB autosuspend on Linux for camera devices to keep physical LEDs powered."""
        if not self._is_linux:
            return
        try:
            # Prevent autosuspend on all USB devices
            for ctrl_path in glob.glob("/sys/bus/usb/devices/*/power/control"):
                try:
                    with open(ctrl_path, "r+") as f:
                        cur = f.read().strip()
                        if cur != "on":
                            f.write("on")
                except Exception:
                    pass
        except Exception:
            pass

    def _get_candidate_devices(self) -> List[str]:
        if not self._is_linux:
            return []

        candidates: List[str] = []
        if self.device_path and os.path.exists(self.device_path):
            candidates.append(self.device_path)

        # Discover video devices via /sys/class/video4linux
        v4l_sys = "/sys/class/video4linux"
        if os.path.exists(v4l_sys):
            try:
                for vdir in sorted(os.listdir(v4l_sys)):
                    name_path = os.path.join(v4l_sys, vdir, "name")
                    dev_node = os.path.join("/dev", vdir)
                    if not os.path.exists(dev_node) or not os.path.exists(name_path):
                        continue
                    try:
                        with open(name_path, "r") as f:
                            dev_name = f.read().lower()
                        # Exclude platform CSI / unicam / codec / isp devices
                        if any(x in dev_name for x in ["unicam", "bcm2835", "rpivid"]):
                            continue
                        # Match Windows Hello / UVC webcams (USB2.0 FHD UVC WebCam, Chicony, Realtek)
                        if any(x in dev_name for x in ["usb2.0 f", "ir camer", "uvc", "hello"]):
                            if dev_node not in candidates:
                                candidates.append(dev_node)
                    except Exception:
                        pass
            except Exception as e:
                logger.debug(f"[HardwareIREmitter] Error scanning /sys/class/video4linux: {e}")

        # Fallback to standard glob if none found
        if not candidates:
            candidates = sorted(glob.glob("/dev/video*"))

        return candidates

    def _send_xu_control(self, fd: int, unit: int, selector: int, payload: List[int]) -> bool:
        """Sends a UVC Extension Unit control query to the specified file descriptor."""
        if fcntl is None:
            return False
        try:
            buf = (ctypes.c_uint8 * len(payload))(*payload)
            q = UvcXuControlQuery(
                unit=unit,
                selector=selector,
                query=UVC_SET_CUR,
                size=len(payload),
                data=ctypes.cast(ctypes.byref(buf), ctypes.c_void_p).value
            )
            fcntl.ioctl(fd, UVCIOC_CTRL_QUERY, q)
            return True
        except Exception:
            return False

    def _apply_hardware_ir_locked(self, state: bool) -> bool:
        """
        Applies physical IR LED hardware controls ephemerally to all matching UVC nodes.
        Caller must hold self._lock.
        """
        if not self._is_linux or fcntl is None:
            return False

        self._disable_usb_autosuspend()
        candidates = self._get_candidate_devices()
        if not candidates:
            candidates = ["/dev/video0"]

        dev_success = False
        state_byte = 1 if state else 0
        biometric_payload = [0, 8, state_byte, 187, 187, 187, 187, 187]

        for dev in candidates:
            try:
                fd = os.open(dev, os.O_RDWR | os.O_NONBLOCK)
            except Exception:
                continue

            try:
                # Unit 6 Microsoft Extended Controls (Sel 19: FaceAuth, 4: Flash, 5: Torch, 6: Mode)
                for sel in (19, 4, 5, 6):
                    if self._send_xu_control(fd, 6, sel, [state_byte]):
                        dev_success = True

                # Unit 4 Master Biometric Channel (RGB interface)
                if self._send_xu_control(fd, 4, 10, biometric_payload):
                    dev_success = True

                # Unit 10 Master Biometric Channel (IR interface)
                if self._send_xu_control(fd, 10, 10, biometric_payload):
                    dev_success = True
            finally:
                try:
                    os.close(fd)
                except Exception:
                    pass

            if dev_success and dev not in self._confirmed_devices:
                self._confirmed_devices.append(dev)

        return dev_success

    def _apply_hardware_ir(self, state: bool) -> bool:
        """Thread-safe wrapper applying physical IR LED hardware controls."""
        with self._lock:
            return self._apply_hardware_ir_locked(state)

    def _watchdog_loop(self, stop_event: Optional[threading.Event] = None) -> None:
        """Maintains continuous active hardware illumination without interrupting video capture."""
        ev = stop_event if stop_event is not None else self._stop_event
        while not ev.is_set():
            if ev.wait(timeout=1.0):
                break
            if self._is_active and not ev.is_set():
                try:
                    self._apply_hardware_ir(True)
                except Exception:
                    pass

    def turn_on(self) -> bool:
        """Turns physical IR illumination LEDs ON continuously."""
        with self._ctrl_lock:
            if self._cleanup_depth > 0:
                return False
        with self._lock:
            with self._ctrl_lock:
                if self._cleanup_depth > 0:
                    return False
            self._is_active = True
            self._stop_event.clear()
            res = self._apply_hardware_ir_locked(True)
            target_desc = str(self._confirmed_devices or ['/dev/video0']) if self._is_linux else "Windows Hello Camera"
            logger.info(f"[HardwareIREmitter] Physical IR illumination LEDs activated (ON) on {target_desc}.")
            need_watchdog = (
                self._watchdog_thread is None
                or not self._watchdog_thread.is_alive()
                or self._watchdog_stop_event is None
                or self._watchdog_stop_event.is_set()
            )
            if need_watchdog:
                wd_ev = threading.Event()
                with self._ctrl_lock:
                    if self._cleanup_depth > 0:
                        self._is_active = False
                        return False
                    self._watchdog_stop_event = wd_ev
                    self._watchdog_thread = threading.Thread(
                        target=self._watchdog_loop,
                        args=(wd_ev,),
                        name="IREmitterWatchdog",
                        daemon=True
                    )
                    self._watchdog_thread.start()
            return res

    def turn_off(self) -> bool:
        """Turns physical IR illumination LEDs OFF."""
        with self._ctrl_lock:
            wd_ev = self._watchdog_stop_event
            st_ev = self._strobe_stop_event
        self._is_active = False
        self._stop_event.set()
        if wd_ev is not None:
            wd_ev.set()
        if st_ev is not None:
            st_ev.set()
        with self._lock:
            self._is_active = False
            self._stop_event.set()
            if self._watchdog_stop_event is not None:
                self._watchdog_stop_event.set()
            if self._strobe_stop_event is not None:
                self._strobe_stop_event.set()
            res = self._apply_hardware_ir_locked(False)
        logger.info("[HardwareIREmitter] Physical IR illumination LEDs deactivated (OFF).")
        return res

    def is_active(self) -> bool:
        """Returns True if the physical IR illumination LEDs are currently active."""
        return self._is_active

    def strobe(self, pulses: int = 4, interval_sec: float = 0.12) -> None:
        """Pulses physical IR illumination LEDs asynchronously for biometric anti-spoofing verification."""
        if not self._is_linux:
            return

        with self._lock:
            with self._ctrl_lock:
                if self._cleanup_depth > 0:
                    return
            if self._strobe_thread is not None and self._strobe_thread.is_alive():
                return

            st_ev = threading.Event()
            with self._ctrl_lock:
                self._strobe_stop_event = st_ev

            def _worker():
                with self._lock:
                    for _ in range(max(1, int(pulses))):
                        if st_ev.is_set() or self._stop_event.is_set():
                            break
                        self._apply_hardware_ir_locked(True)
                        if st_ev.wait(timeout=interval_sec) or self._stop_event.is_set():
                            break
                        self._apply_hardware_ir_locked(False)
                        if st_ev.wait(timeout=interval_sec) or self._stop_event.is_set():
                            break
                    if not st_ev.is_set() and not self._stop_event.is_set():
                        self._apply_hardware_ir_locked(self._is_active)

            t = threading.Thread(target=_worker, daemon=True, name="IREmitterStrobe")
            self._strobe_thread = t
            t.start()

    def get_active_devices(self) -> List[str]:
        """Returns list of video device nodes currently holding active IR illumination."""
        with self._lock:
            return list(self._confirmed_devices)

    def cleanup(self) -> None:
        """Turns off emitters cleanly, signals threads to stop, and joins background threads."""
        with self._ctrl_lock:
            self._cleanup_depth += 1
            wd_ev = self._watchdog_stop_event
            st_ev = self._strobe_stop_event

        wt = None
        st = None
        try:
            self._is_active = False
            self._stop_event.set()
            if wd_ev is not None:
                wd_ev.set()
            if st_ev is not None:
                st_ev.set()

            with self._lock:
                self._is_active = False
                self._stop_event.set()
                if self._watchdog_stop_event is not None:
                    self._watchdog_stop_event.set()
                if self._strobe_stop_event is not None:
                    self._strobe_stop_event.set()
                self._apply_hardware_ir_locked(False)
                wt = self._watchdog_thread
                self._watchdog_thread = None
                self._watchdog_stop_event = None
                st = self._strobe_thread
                self._strobe_thread = None
                self._strobe_stop_event = None

            cur = threading.current_thread()
            if wt is not None and wt.is_alive() and wt is not cur:
                wt.join(timeout=2.0)
            if st is not None and st.is_alive() and st is not cur:
                st.join(timeout=1.0)
        finally:
            with self._ctrl_lock:
                self._cleanup_depth = max(0, self._cleanup_depth - 1)


# Global singleton instance
_emitter_instance: Optional[HardwareIREmitter] = None


def get_hardware_ir_emitter(device_path: Optional[str] = None) -> HardwareIREmitter:
    global _emitter_instance
    if _emitter_instance is None:
        _emitter_instance = HardwareIREmitter(device_path=device_path)
    elif device_path and not _emitter_instance.device_path:
        _emitter_instance.device_path = device_path
    return _emitter_instance

