import base64
import json
import os
import sys
import threading
import unittest
import urllib.request

import cv2
import numpy as np

BRIDGE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if BRIDGE_DIR not in sys.path:
    sys.path.insert(0, BRIDGE_DIR)

from http.server import ThreadingHTTPServer
from server import FacepassBridgeEngine, make_handler
from supabase_loader import _extract_valid_vectors


class TestFacepassBridge(unittest.TestCase):
    def test_extract_valid_vectors_rejects_legacy_array(self):
        self.assertEqual(_extract_valid_vectors([0.1] * 128), [])
        self.assertEqual(_extract_valid_vectors({"engine": "other", "templates": []}), [])

        vec = np.ones(128, dtype=np.float32).tolist()
        valid = _extract_valid_vectors({
            "engine": "facepass_sface_v1",
            "templates": [{"category": "normal", "vector": vec}],
        })
        self.assertEqual(len(valid), 1)
        self.assertAlmostEqual(float(np.linalg.norm(valid[0][1])), 1.0, places=5)

    def test_bridge_http_health_and_analyze(self):
        engine = FacepassBridgeEngine(preload_templates=False)
        sample_vec = np.zeros(128, dtype=np.float32)
        sample_vec[0] = 1.0
        count = engine.set_subjects([
            {
                "subject_type": "club_member",
                "subject_id": "11111111-1111-1111-1111-111111111111",
                "code": "CLB-001",
                "full_name": "Nguyễn Văn Test",
                "subtitle": "12A1",
                "vectors": [sample_vec],
            }
        ])
        self.assertEqual(count, 1)

        srv = ThreadingHTTPServer(("127.0.0.1", 0), make_handler(engine))
        port = srv.server_address[1]
        t = threading.Thread(target=srv.serve_forever, daemon=True)
        t.start()
        try:
            with urllib.request.urlopen(f"http://127.0.0.1:{port}/api/facepass/health") as resp:
                health = json.loads(resp.read().decode("utf-8"))
            self.assertTrue(health["ok"])
            self.assertEqual(health["templates_count"], 1)

            blank = np.zeros((240, 320, 3), dtype=np.uint8)
            ok, jpg = cv2.imencode(".jpg", blank)
            self.assertTrue(ok)
            b64 = base64.b64encode(jpg.tobytes()).decode("ascii")

            req = urllib.request.Request(
                f"http://127.0.0.1:{port}/api/facepass/analyze-frame",
                data=json.dumps({"image_base64": b64, "context_type": "club_session"}).encode("utf-8"),
                headers={"Content-Type": "application/json"},
                method="POST",
            )
            with urllib.request.urlopen(req) as resp:
                analysis = json.loads(resp.read().decode("utf-8"))
            self.assertTrue(analysis["ok"])
            self.assertEqual(analysis["faces"], [])
        finally:
            srv.shutdown()
            srv.server_close()

    def test_enroll_capture_and_no_wooden_door_false_positive(self):
        engine = FacepassBridgeEngine(preload_templates=False, enable_ir=False)

        # 1. Room-door background false-positive regression on AntiSpoofDetector
        room_bg = np.full((360, 480, 3), 230, dtype=np.uint8)
        # Draw brown wooden door behind right side (warm brown BGR overlapping YCrCb skin range)
        cv2.rectangle(room_bg, (280, 40), (430, 355), (42, 72, 118), -1)
        cv2.rectangle(room_bg, (280, 40), (430, 355), (20, 35, 65), 3)
        cv2.line(room_bg, (75, 45), (90, 330), (170, 175, 180), 2)
        # Simulated clean real face crop inside [160, 90, 130, 160]
        cv2.ellipse(room_bg, (225, 170), (52, 68), 0, 0, 360, (125, 152, 195), -1)
        crop = room_bg[90:250, 160:290]
        sig = engine.anti_spoof.analyze_spoof_signals(crop, whole_frame=room_bg, bbox=(160, 90, 130, 160))
        self.assertFalse(sig["is_affirmative_phone"])

        # 2. HTTP /api/facepass/enroll-capture + /api/facepass/analyze-frame regression on real screenshots if present
        enroll_img = r"C:\Users\LENOVO\.gemini\antigravity\brain\c8cf93eb-b760-40ea-b648-576414e2733c\.user_uploaded\media_1795843206452_19538892.jpg"
        scan_img = r"C:\Users\LENOVO\.gemini\antigravity\brain\c8cf93eb-b760-40ea-b648-576414e2733c\.user_uploaded\media_1795843223200_c6f07314.jpg"
        if os.path.exists(enroll_img) and os.path.exists(scan_img):
            im1 = cv2.imread(enroll_img)[290:680, 60:500]
            im2 = cv2.imread(scan_img)[24:810, 52:1000]
            enr = engine.enroll_capture_bgr(im1, target_pose="frontal", auto_mask_synth=True)
            self.assertTrue(enr["ok"])
            self.assertTrue(enr["valid"], enr.get("reason"))
            self.assertEqual(len(enr["vector"]), 128)
            self.assertEqual(len(enr["auto_mask_templates"]), 2)

            engine.set_subjects([
                {
                    "subject_type": "club_member",
                    "subject_id": "huy-real-1",
                    "code": "CLB-008",
                    "full_name": "Huỳnh Quốc Huy",
                    "subtitle": "11/13",
                    "vectors": [enr["vector"]],
                }
            ])
            scan = engine.analyze_frame_bgr(im2, context_type="club_session")
            self.assertTrue(scan["ok"])
            self.assertEqual(len(scan["faces"]), 1)
            self.assertEqual(scan["faces"][0]["status"], "VERIFIED")
            self.assertEqual(scan["faces"][0]["match"]["code"], "CLB-008")
            self.assertLess(scan["faces"][0]["spoof_risk"], 0.2)

    def test_blocks_real_phone_bezel_with_moire_and_glare(self):
        engine = FacepassBridgeEngine(preload_templates=False, enable_ir=False)
        sample_rgb = r"c:\Users\LENOVO\Downloads\Antigravity-Attendance-V3\test_rgb.jpg"
        if not os.path.exists(sample_rgb):
            return
        face_src = cv2.resize(cv2.imread(sample_rgb), (120, 150))
        # Paint phone screen Moire + bright specular reflection onto face inside dark phone bezel
        yy, xx = np.mgrid[0:150, 0:120]
        moire = (55.0 * np.sin(2.0 * np.pi * (0.31 * xx + 0.23 * yy)))[:, :, None]
        phone_face = np.clip(face_src.astype(np.float32) + moire, 0, 255).astype(np.uint8)
        phone_face[10:40, 20:55] = 250  # bright specular reflection hotspot

        canvas = np.full((360, 480, 3), 210, dtype=np.uint8)
        # Black rectangular smartphone chassis enclosing the face
        cv2.rectangle(canvas, (150, 45), (330, 315), (18, 18, 22), -1)
        canvas[105:255, 180:300] = phone_face
        res = engine.anti_spoof.evaluate(
            canvas[105:255, 180:300], whole_frame=canvas, bbox=(180, 105, 120, 150)
        )
        self.assertTrue(res[0])


if __name__ == "__main__":
    unittest.main()
