"""
Antigravity Attendance System V3.0 - Hardware Camera & Sensor Discovery Module
Section 4: Detects RGB Camera, IR/NIR Camera, Depth/ToF Sensor, and Windows Hello capabilities
on Windows platforms using PnP Devices, Media Foundation, and MediaFrameSourceGroup APIs.
"""

import sys
import os
import json
import subprocess
from typing import Dict, Any, Optional
import cv2

from facepass_core.logger import logger


class CameraCapabilitiesDetector:
    """Discovers hardware imaging capabilities on the host system without assumptions."""

    @staticmethod
    def detect_capabilities() -> Dict[str, Any]:
        """Scans the system for RGB, IR, Depth, and Windows Hello biometric sensors."""
        caps = {
            "rgb": False,
            "ir": False,
            "depth": False,
            "windows_hello": False,
            "accessible_rgb": False,
            "accessible_ir": False,
            "rgb_device_name": None,
            "rgb_instance_id": None,
            "rgb_index": 0,
            "rgb_resolution": "640x480",
            "rgb_fps": 30.0,
            "ir_device_name": None,
            "ir_instance_id": None,
            "ir_resolution": "640x360",
            "ir_pixel_format": "L8/Gray8",
            "ir_fps": 30.0,
            "depth_device_name": None,
            "recommended_mode": "RGB_ONLY"
        }

        # 1. Device Discovery (Windows PnP or Linux sysfs / V4L2)
        if sys.platform == "win32":
            try:
                ps_cmd = """
                Get-PnpDevice | Where-Object { $_.Class -in @('Camera', 'Image', 'Biometric', 'Sensor') } |
                Select-Object FriendlyName, InstanceId, Status, Class | ConvertTo-Json -Depth 2
                """
                proc = subprocess.run(["powershell", "-NoProfile", "-Command", ps_cmd], capture_output=True, text=True, timeout=5)
                if proc.returncode == 0 and proc.stdout.strip():
                    try:
                        devices = json.loads(proc.stdout.strip())
                        if isinstance(devices, dict):
                            devices = [devices]
                        for d in devices:
                            fname = (d.get("FriendlyName") or "").lower()
                            dclass = (d.get("Class") or "").lower()
                            iid = d.get("InstanceId") or ""
                            status = (d.get("Status") or "").upper()

                            # Windows Hello biometric check
                            if "windows hello" in fname or dclass == "biometric":
                                caps["windows_hello"] = True

                            # IR Camera check
                            if "ir" in fname or "infrared" in fname:
                                caps["ir"] = True
                                caps["ir_device_name"] = d.get("FriendlyName")
                                caps["ir_instance_id"] = iid

                            # Depth / ToF check
                            elif any(k in fname for k in ["depth", "tof", "realsense", "time of flight"]):
                                caps["depth"] = True
                                caps["depth_device_name"] = d.get("FriendlyName")

                            # Standard RGB Camera check
                            elif ("camera" in fname or "webcam" in fname) and status == "OK":
                                if not caps["rgb"]:
                                    caps["rgb"] = True
                                    caps["rgb_device_name"] = d.get("FriendlyName")
                                    caps["rgb_instance_id"] = iid
                    except Exception as ex:
                        logger.warning(f"Error parsing PnP device list: {ex}")
            except Exception as e:
                logger.warning(f"Failed to query PnP devices via PowerShell: {e}")
        elif sys.platform.startswith("linux"):
            # Linux Video Device Discovery (reTerminal DM Kiosk 01)
            # Architectural Policy: reTerminal DM operates in Pure RGB mode with enhanced RGB Anti-Spoofing.
            # IR Camera is deactivated by design on reTerminal DM (only used on Kiosk 02 PC).
            caps["ir"] = False
            caps["accessible_ir"] = False
            caps["windows_hello"] = False

            # 1a. Check reTerminal DM Native Hardware Streamer (CSI) on port 5001 first
            try:
                import urllib.request
                with urllib.request.urlopen("http://127.0.0.1:5001/health", timeout=0.6) as resp:
                    if resp.status == 200:
                        caps["rgb"] = True
                        caps["accessible_rgb"] = True
                        caps["rgb_device_name"] = "reTerminal DM Native CSI Streamer (5001)"
            except Exception:
                pass

            try:
                v4l_sys = "/sys/class/video4linux"
                if os.path.exists(v4l_sys):
                    for vdir in sorted(os.listdir(v4l_sys)):
                        name_file = os.path.join(v4l_sys, vdir, "name")
                        if os.path.exists(name_file):
                            try:
                                with open(name_file, "r") as f:
                                    dev_name = f.read().strip()
                                dev_name_lower = dev_name.lower()
                                if "camera" in dev_name_lower or "webcam" in dev_name_lower or "unicam" in dev_name_lower:
                                    if not caps["rgb"]:
                                        caps["rgb"] = True
                                        caps["accessible_rgb"] = True
                                        caps["rgb_device_name"] = dev_name
                            except Exception:
                                pass
                if not caps["rgb"] and os.path.exists("/dev/video0"):
                    caps["rgb"] = True
                    caps["accessible_rgb"] = True
            except Exception as e:
                logger.warning(f"Error discovering Linux video devices: {e}")

        # 2. Test Accessible RGB Stream via OpenCV
        if not caps["accessible_rgb"]:
            try:
                test_cap = cv2.VideoCapture(0, cv2.CAP_DSHOW)
                if not test_cap.isOpened():
                    test_cap = cv2.VideoCapture(0, cv2.CAP_V4L2)
                if not test_cap.isOpened():
                    test_cap = cv2.VideoCapture(0, cv2.CAP_MSMF)
                if not test_cap.isOpened():
                    test_cap = cv2.VideoCapture(0)
                if test_cap.isOpened():
                    caps["accessible_rgb"] = True
                    caps["rgb"] = True
                    w = int(test_cap.get(cv2.CAP_PROP_FRAME_WIDTH))
                    h = int(test_cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
                    if w > 0 and h > 0:
                        caps["rgb_resolution"] = f"{w}x{h}"
                    fps = test_cap.get(cv2.CAP_PROP_FPS)
                    if fps > 0:
                        caps["rgb_fps"] = float(fps)
                    test_cap.release()
            except Exception as e:
                logger.warning(f"Error probing RGB camera access: {e}")

        # 3. Test Accessible IR Stream via Windows MediaFrameSourceGroup
        if sys.platform == "win32" and caps["ir"] and not caps["accessible_ir"]:
            try:
                ps_ir_test = """
                Add-Type -AssemblyName System.Runtime.WindowsRuntime
                $asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]
                $asActionGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncAction' })[0]
                function AwaitOp($t, $r) { $asTask = $asTaskGeneric.MakeGenericMethod($r); $net = $asTask.Invoke($null, @($t)); $net.Wait(-1) | Out-Null; $net.Result }
                function AwaitAct($a) { $net = $asActionGeneric.Invoke($null, @($a)); $net.Wait(-1) | Out-Null }
                
                [Windows.Media.Capture.Frames.MediaFrameSourceGroup, Windows.Media, ContentType=WindowsRuntime] | Out-Null
                [Windows.Media.Capture.MediaCapture, Windows.Media, ContentType=WindowsRuntime] | Out-Null
                [Windows.Media.Capture.MediaCaptureInitializationSettings, Windows.Media, ContentType=WindowsRuntime] | Out-Null
                
                $op = [Windows.Media.Capture.Frames.MediaFrameSourceGroup]::FindAllAsync()
                $groups = AwaitOp $op ([System.Collections.Generic.IReadOnlyList[Windows.Media.Capture.Frames.MediaFrameSourceGroup]])
                $irGroup = $groups | Where-Object { 
                    $_.DisplayName -like "*IR*" -or 
                    ($_.SourceInfos | Where-Object { "$($_.SourceKind)" -eq "Infrared" })
                } | Select-Object -First 1
                if ($null -ne $irGroup) {
                    Write-Output "IR_ACCESSIBLE_OK"
                }
                """
                proc_ir = subprocess.run(["powershell", "-NoProfile", "-Command", ps_ir_test], capture_output=True, text=True, timeout=6)
                if "IR_ACCESSIBLE_OK" in proc_ir.stdout:
                    caps["accessible_ir"] = True
            except Exception as ex:
                logger.warning(f"Error testing IR stream accessibility: {ex}")

        # 4. Determine Recommended Pipeline Mode
        if caps["accessible_rgb"] and caps["accessible_ir"]:
            caps["recommended_mode"] = "MULTIMODAL"
        elif caps["accessible_rgb"]:
            caps["recommended_mode"] = "RGB_ONLY"
        else:
            caps["recommended_mode"] = "FALLBACK_SIMULATION"

        logger.info(f"Hardware Capabilities: RGB={caps['accessible_rgb']}, IR={caps['accessible_ir']}, Depth={caps['depth']}, Hello={caps['windows_hello']} -> Mode: {caps['recommended_mode']}")
        return caps


def get_cached_capabilities() -> Dict[str, Any]:
    """Retrieves cached capabilities or runs detector once."""
    if not hasattr(get_cached_capabilities, "_cached"):
        get_cached_capabilities._cached = CameraCapabilitiesDetector.detect_capabilities()
    return get_cached_capabilities._cached

