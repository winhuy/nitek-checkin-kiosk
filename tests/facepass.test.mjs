import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import {
  alignAndCropFace112,
  analyzeFrequencyMoire,
  buildDescriptorPayload,
  computeCosineDistance,
  detectFacesFromRgba,
  detectMaskOnCrop,
  detectPhoneBezelInFrame,
  evaluateAntiSpoof,
  extractCropRgba,
  extractSFaceEmbeddingFromAligned112,
  extractValidTemplates,
  FacepassWebTracker,
  getSelectableRgbDevices,
  matchEmbeddingAgainstCandidates,
  rankVideoDevices,
  synthesizeMaskedAlignedFaces,
} from '../src/lib/facepass/index.js';

function loadImageRgbaViaPython(imgPath, width, height) {
  const pyCode = `
import cv2, json, sys
img = cv2.imread(sys.argv[1])
if img is None:
    raise SystemExit("Failed to read " + sys.argv[1])
img = cv2.resize(img, (int(sys.argv[2]), int(sys.argv[3])))
rgba = cv2.cvtColor(img, cv2.COLOR_BGR2RGBA)
sys.stdout.buffer.write(rgba.tobytes())
`;
  const buf = execFileSync('python', ['-c', pyCode, imgPath, String(width), String(height)], {
    maxBuffer: 16 * 1024 * 1024,
  });
  return new Uint8ClampedArray(buf);
}

test('extractValidTemplates ignores legacy bare arrays and normalizes facepass_sface_v1 vectors', () => {
  assert.deepEqual(extractValidTemplates([0.1, 0.2, 0.3]), []);
  assert.deepEqual(extractValidTemplates(null), []);

  const rawVec = new Array(128).fill(2);
  const payload = buildDescriptorPayload([{ category: 'mask', angle: 'frontal', vector: rawVec }]);
  assert.equal(payload.engine, 'facepass_sface_v1');
  assert.equal(payload.templates.length, 1);
  assert.equal(payload.templates[0].category, 'mask');

  const v = payload.templates[0].vector;
  const norm = Math.sqrt(v.reduce((acc, x) => acc + x * x, 0));
  assert.ok(Math.abs(norm - 1.0) < 1e-4, `Expected L2 unit vector, got norm=${norm}`);
});

test('YuNet ONNX + SFace ONNX recognize genuine face & synthesized masked face while separating impostors', async () => {
  const sampleFacePath = path.resolve(
    'c:/Users/LENOVO/Downloads/Antigravity-Attendance-V3/test_rgb.jpg'
  );
  if (!fs.existsSync(sampleFacePath)) {
    return;
  }

  const W = 640;
  const H = 640;
  const frameRgba = loadImageRgbaViaPython(sampleFacePath, W, H);
  const dets = await detectFacesFromRgba(frameRgba, W, H, {
    maxFaces: 2,
    allowMaskedFaces: true,
  });
  assert.ok(dets.length >= 1, 'Expected YuNet WASM to detect face in test_rgb.jpg');
  const det = dets[0];
  assert.ok(det.landmarks.length === 5, 'Expected 5 facial landmarks');

  const aligned = alignAndCropFace112(frameRgba, W, H, det.landmarks);
  assert.ok(aligned && aligned.length === 112 * 112 * 4, 'Expected 112x112 aligned RGBA crop');

  const embNormal = await extractSFaceEmbeddingFromAligned112(aligned);
  assert.ok(embNormal && embNormal.length === 128);

  // Synthesize surgical blue & dark mask variants and verify self-recognition still matches closely
  const maskedVariants = synthesizeMaskedAlignedFaces(aligned);
  assert.equal(maskedVariants.length, 2);

  for (const variant of maskedVariants) {
    const maskCheck = detectMaskOnCrop(variant.rgba112, 112, 112);
    assert.equal(maskCheck.hasMask, true, `Expected mask detected on ${variant.angle}`);

    const embMasked = await extractSFaceEmbeddingFromAligned112(variant.rgba112);
    const dist = computeCosineDistance(embNormal, embMasked);
    assert.ok(
      dist < 0.48,
      `Expected masked self distance < 0.48 for ${variant.angle}, got ${dist}`
    );
  }

  // Orthogonal impostor vector must be rejected
  const impostor = new Float32Array(128);
  impostor[0] = -embNormal[1];
  impostor[1] = embNormal[0];
  const nImp = Math.hypot(...impostor) || 1;
  for (let i = 0; i < 128; i += 1) impostor[i] /= nImp;

  const candList = [
    {
      subjectType: 'club_member',
      subjectId: 'id-real',
      code: 'CLB-001',
      fullName: 'Nguyen Van Real',
      templates: [{ category: 'normal', vector: Array.from(embNormal) }],
    },
    {
      subjectType: 'club_member',
      subjectId: 'id-other',
      code: 'CLB-002',
      fullName: 'Tran Van Other',
      templates: [{ category: 'normal', vector: Array.from(impostor) }],
    },
  ];

  const probeMasked = await extractSFaceEmbeddingFromAligned112(maskedVariants[0].rgba112);
  const res = matchEmbeddingAgainstCandidates(probeMasked, candList);
  assert.equal(res.matched, true);
  assert.equal(res.candidate.code, 'CLB-001');
});

test('AntiSpoof flags 2D FFT Moire screen grid and rectangular bezel framing', () => {
  // 1. Clean low-frequency gradient crop should NOT trigger screen moire
  const W = 128;
  const H = 128;
  const cleanCrop = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y += 1) {
    for (let x = 0; x < W; x += 1) {
      const p = (y * W + x) * 4;
      const v = Math.round(90 + 60 * Math.sin(x * 0.04) * Math.cos(y * 0.04));
      cleanCrop[p] = v;
      cleanCrop[p + 1] = v - 10;
      cleanCrop[p + 2] = v - 20;
      cleanCrop[p + 3] = 255;
    }
  }
  const cleanMoire = analyzeFrequencyMoire(cleanCrop, W, H);
  assert.equal(cleanMoire.isScreenMoire, false);

  // 2. High-frequency OLED/LCD periodic subpixel stripe crop MUST trigger moire
  const moireCrop = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y += 1) {
    for (let x = 0; x < W; x += 1) {
      const p = (y * W + x) * 4;
      const stripe = 128 + 90 * Math.sin(2 * Math.PI * (0.28 * x + 0.22 * y));
      moireCrop[p] = stripe;
      moireCrop[p + 1] = stripe;
      moireCrop[p + 2] = stripe;
      moireCrop[p + 3] = 255;
    }
  }
  const spoofMoire = analyzeFrequencyMoire(moireCrop, W, H);
  assert.equal(spoofMoire.isScreenMoire, true, `Expected moire trigger, got papr=${spoofMoire.papr}`);

  // 3. Phone chassis bezel around face bbox triggers bezel detection
  const fW = 320;
  const fH = 240;
  const frame = new Uint8ClampedArray(fW * fH * 4).fill(210);
  // Paint dark rectangular phone frame enclosing face bbox [110, 60, 100, 120]
  for (let y = 30; y <= 210; y += 1) {
    for (let x = 80; x <= 240; x += 1) {
      const isBorder = x < 86 || x > 234 || y < 36 || y > 204;
      if (isBorder) {
        const p = (y * fW + x) * 4;
        frame[p] = 15;
        frame[p + 1] = 15;
        frame[p + 2] = 18;
      }
    }
  }
  const bezel = detectPhoneBezelInFrame(frame, fW, fH, [110, 60, 100, 120]);
  assert.equal(bezel.hasBezel, true);
});

test('FacepassWebTracker blocks simultaneous duplicate identity spoofing in same frame', () => {
  const tracker = new FacepassWebTracker({ cooldownMs: 4000 });
  const cand = {
    subjectType: 'club_member',
    subjectId: 'dup-1',
    code: 'CLB-009',
    fullName: 'Le Van Duplicate',
  };

  const evals = [
    {
      track: { id: 'T1', bbox: [20, 20, 100, 120], cleanFrames: 3, spoofStreak: 0, matchedHistory: ['club_member:dup-1', 'club_member:dup-1'] },
      quality: { ok: true },
      spoof: { isSpoof: false, livenessScore: 0.96 },
      match: { matched: true, decisive: true, candidate: cand, bestDistance: 0.18 },
      wearingMask: false,
    },
    {
      track: { id: 'T2', bbox: [200, 20, 100, 120], cleanFrames: 3, spoofStreak: 0, matchedHistory: ['club_member:dup-1', 'club_member:dup-1'] },
      quality: { ok: true },
      spoof: { isSpoof: false, livenessScore: 0.96 },
      match: { matched: true, decisive: true, candidate: cand, bestDistance: 0.22 },
      wearingMask: false,
    },
  ];

  const { tracks, newlyVerified } = tracker.resolveFrameDecisions(evals, 10000);
  assert.equal(newlyVerified.length, 0);
  assert.equal(tracks[0].status, 'SPOOF');
  assert.equal(tracks[1].status, 'SPOOF');
});

test('rankVideoDevices prioritizes Integrated RGB webcam above Phone Link (Ween) and IR Camera', () => {
  const devices = [
    { kind: 'videoinput', deviceId: 'ween-id', label: 'Ween' },
    { kind: 'videoinput', deviceId: 'ir-id', label: 'Integrated IR Camera (04f2:b7e8)' },
    { kind: 'videoinput', deviceId: 'rgb-id', label: 'Integrated Camera (04f2:b7e8)' },
    { kind: 'audioinput', deviceId: 'mic-id', label: 'Microphone' },
  ];

  const ranked = rankVideoDevices(devices);
  assert.equal(ranked.length, 3);
  assert.equal(ranked[0].deviceId, 'rgb-id');
  assert.equal(ranked[ranked.length - 1].deviceId, 'ir-id');

  const selectable = getSelectableRgbDevices(devices);
  assert.equal(selectable.length, 2);
  assert.equal(selectable[0].deviceId, 'rgb-id');
  assert.equal(selectable.some((d) => d.deviceId === 'ir-id'), false);
});

test('evaluateAntiSpoof does not false-positive on real user screenshots in room background', async () => {
  const scanPath =
    'C:/Users/LENOVO/.gemini/antigravity/brain/c8cf93eb-b760-40ea-b648-576414e2733c/.user_uploaded/media_1795843223200_c6f07314.jpg';
  if (!fs.existsSync(scanPath)) return;

  const pyCrop = `
import cv2, sys
im = cv2.imread(sys.argv[1])[24:810, 52:1000]
im = cv2.resize(im, (640, 480))
rgba = cv2.cvtColor(im, cv2.COLOR_BGR2RGBA)
sys.stdout.buffer.write(rgba.tobytes())
`;
  const frameRgba = new Uint8ClampedArray(
    execFileSync('python', ['-c', pyCrop, scanPath], { maxBuffer: 16 * 1024 * 1024 })
  );
  const dets = await detectFacesFromRgba(frameRgba, 640, 480, { maxFaces: 2 });
  assert.ok(dets.length >= 1, 'Expected real user face to be detected');
  const det = dets[0];
  const crop = extractCropRgba(frameRgba, 640, 480, det.bbox);
  const spoof = evaluateAntiSpoof({
    frameRgba,
    frameW: 640,
    frameH: 480,
    bbox: det.bbox,
    cropRgba: crop.data,
    cropW: crop.width,
    cropH: crop.height,
  });
  assert.equal(spoof.isSpoof, false, `Unexpected false positive on genuine room frame: ${spoof.reason}`);
});
