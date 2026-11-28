import { detectMaskOnCrop, extractCropRgba } from './antiSpoofWeb.js';

const YUNET_INPUT_SIZE = 640;
const STRIDES = [8, 16, 32];

let _ortPromise = null;
let _yunetSessionPromise = null;
const _yunetBgrScratch = new Float32Array(3 * YUNET_INPUT_SIZE * YUNET_INPUT_SIZE);

function resolvePublicAssetUrl(relPath) {
  if (typeof window !== 'undefined' && window.location) {
    if (window.location.protocol.startsWith('http')) {
      return `${window.location.origin}/${relPath.replace(/^\/+/, '')}`;
    }
    return new URL(relPath, typeof document !== 'undefined' ? document.baseURI : window.location.href).href;
  }
  return relPath;
}

async function getOrt() {
  if (_ortPromise) return _ortPromise;
  _ortPromise = (async () => {
    const isBrowser = typeof window !== 'undefined' && typeof document !== 'undefined';
    let rawOrt;
    if (isBrowser) {
      const bundleUrl = resolvePublicAssetUrl('ort/ort.wasm.bundle.min.mjs');
      rawOrt = await import(/* @vite-ignore */ bundleUrl);
    } else {
      const nodeSpec = 'onnxruntime-web';
      rawOrt = await import(/* @vite-ignore */ nodeSpec);
    }
    const ort = rawOrt?.InferenceSession ? rawOrt : (rawOrt?.default || rawOrt);
    if (ort?.env?.wasm) {
      if (isBrowser) {
        ort.env.wasm.wasmPaths = resolvePublicAssetUrl('ort/');
        ort.env.wasm.numThreads = typeof crossOriginIsolated !== 'undefined' && crossOriginIsolated ? 2 : 1;
      } else {
        ort.env.wasm.numThreads = 1;
      }
      ort.env.wasm.proxy = false;
    }
    return ort;
  })();
  return _ortPromise;
}

async function fetchModelBytesWithCache(url) {
  if (typeof caches !== 'undefined') {
    try {
      const cache = await caches.open('nitek-facepass-models-v1');
      const cached = await cache.match(url);
      if (cached) return new Uint8Array(await cached.arrayBuffer());
      const resp = await fetch(url);
      if (resp.ok) {
        await cache.put(url, resp.clone());
        return new Uint8Array(await resp.arrayBuffer());
      }
    } catch (_e) {
      // Fall back to regular fetch
    }
  }
  const resp = await fetch(url);
  if (!resp.ok) {
    throw new Error(`Không tải được model YuNet (${resp.status}): ${url}`);
  }
  return new Uint8Array(await resp.arrayBuffer());
}

export function resetYuNetSessionForTests() {
  _yunetSessionPromise = null;
}

export async function getYuNetSession(customModelSource = null) {
  if (_yunetSessionPromise && !customModelSource) return _yunetSessionPromise;

  const loader = (async () => {
    const ort = await getOrt();
    const isBrowser = typeof window !== 'undefined' && typeof document !== 'undefined';
    const modelSource =
      customModelSource ||
      (isBrowser
        ? await fetchModelBytesWithCache(resolvePublicAssetUrl('models/face_detection_yunet_2023mar.onnx'))
        : 'public/models/face_detection_yunet_2023mar.onnx');

    const providers = ['wasm'];
    const session = await ort.InferenceSession.create(modelSource, {
      executionProviders: providers,
      logSeverityLevel: 3,
    });
    return { ort, session };
  })();

  if (!customModelSource) _yunetSessionPromise = loader;
  return loader;
}

/**
 * Letterboxes arbitrary RGBA frame into 640x640 BGR Float32 CHW tensor expected by YuNet.
 */
export function prepareYuNetInputTensor(frameRgba, frameW, frameH) {
  const S = YUNET_INPUT_SIZE;
  const scale = Math.min(S / frameW, S / frameH);
  const newW = Math.max(1, Math.round(frameW * scale));
  const newH = Math.max(1, Math.round(frameH * scale));
  const padX = Math.floor((S - newW) / 2);
  const padY = Math.floor((S - newH) / 2);

  const bgrData = _yunetBgrScratch;
  bgrData.fill(0);
  const planeSize = S * S;

  for (let dy = 0; dy < newH; dy += 1) {
    const sy = Math.min(frameH - 1, Math.floor((dy + 0.5) / scale));
    const ty = dy + padY;
    for (let dx = 0; dx < newW; dx += 1) {
      const sx = Math.min(frameW - 1, Math.floor((dx + 0.5) / scale));
      const tx = dx + padX;
      const srcIdx = (sy * frameW + sx) * 4;
      const dstPixel = ty * S + tx;
      // BGR order, 0..255 float
      bgrData[dstPixel] = frameRgba[srcIdx + 2];
      bgrData[planeSize + dstPixel] = frameRgba[srcIdx + 1];
      bgrData[2 * planeSize + dstPixel] = frameRgba[srcIdx];
    }
  }

  return { bgrData, scale, padX, padY };
}

function computeIoU(a, b) {
  const x1 = Math.max(a[0], b[0]);
  const y1 = Math.max(a[1], b[1]);
  const x2 = Math.min(a[0] + a[2], b[0] + b[2]);
  const y2 = Math.min(a[1] + a[3], b[1] + b[3]);
  const iw = Math.max(0, x2 - x1);
  const ih = Math.max(0, y2 - y1);
  const inter = iw * ih;
  const union = a[2] * a[3] + b[2] * b[3] - inter;
  return union > 0 ? inter / union : 0;
}

function nmsFaces(detections, iouThreshold = 0.3) {
  const sorted = [...detections].sort((a, b) => b.score - a.score);
  const kept = [];
  for (const det of sorted) {
    let overlaps = false;
    for (const k of kept) {
      if (computeIoU(det.bbox, k.bbox) > iouThreshold) {
        overlaps = true;
        break;
      }
    }
    if (!overlaps) kept.push(det);
  }
  return kept;
}

/**
 * Runs YuNet face detection on raw RGBA buffer.
 * Supports Masked Face Confidence Boost (candidates in [0.58, strictThreshold) kept ONLY if lower face passes mask heuristic).
 */
export async function detectFacesFromRgba(
  frameRgba,
  frameW,
  frameH,
  {
    maxFaces = 4,
    minFaceSize = 56,
    strictThreshold = 0.72,
    maskCandidateThreshold = 0.58,
    allowMaskedFaces = true,
    customModelSource = null,
  } = {}
) {
  if (!frameRgba || frameW < 64 || frameH < 64) return [];

  const { ort, session } = await getYuNetSession(customModelSource);
  const { bgrData, scale, padX, padY } = prepareYuNetInputTensor(frameRgba, frameW, frameH);

  const inputTensor = new ort.Tensor('float32', bgrData, [1, 3, YUNET_INPUT_SIZE, YUNET_INPUT_SIZE]);
  const outputs = await session.run({ input: inputTensor });

  const searchThresh = allowMaskedFaces ? maskCandidateThreshold : strictThreshold;
  const rawDetections = [];

  for (const stride of STRIDES) {
    const cls = outputs[`cls_${stride}`]?.data;
    const obj = outputs[`obj_${stride}`]?.data;
    const bbox = outputs[`bbox_${stride}`]?.data;
    const kps = outputs[`kps_${stride}`]?.data;
    if (!cls || !obj || !bbox || !kps) continue;

    const cols = Math.floor(YUNET_INPUT_SIZE / stride);
    const rows = Math.floor(YUNET_INPUT_SIZE / stride);
    const totalCells = rows * cols;

    for (let idx = 0; idx < totalCells; idx += 1) {
      const cVal = Math.min(1, Math.max(0, cls[idx]));
      const oVal = Math.min(1, Math.max(0, obj[idx]));
      const score = Math.sqrt(cVal * oVal);
      if (score < searchThresh) continue;

      const gx = idx % cols;
      const gy = Math.floor(idx / cols);

      const bOff = idx * 4;
      const cx640 = (gx + bbox[bOff]) * stride;
      const cy640 = (gy + bbox[bOff + 1]) * stride;
      const w640 = Math.exp(bbox[bOff + 2]) * stride;
      const h640 = Math.exp(bbox[bOff + 3]) * stride;

      const x1 = Math.max(0, (cx640 - w640 / 2 - padX) / scale);
      const y1 = Math.max(0, (cy640 - h640 / 2 - padY) / scale);
      const w = w640 / scale;
      const h = h640 / scale;

      if (w < minFaceSize || h < minFaceSize) continue;

      const bx = Math.round(x1);
      const by = Math.round(y1);
      const bw = Math.min(frameW - bx, Math.round(w));
      const bh = Math.min(frameH - by, Math.round(h));
      if (bw < minFaceSize || bh < minFaceSize) continue;

      const kOff = idx * 10;
      const landmarks = [];
      for (let k = 0; k < 5; k += 1) {
        const lx = ((gx + kps[kOff + k * 2]) * stride - padX) / scale;
        const ly = ((gy + kps[kOff + k * 2 + 1]) * stride - padY) / scale;
        landmarks.push([lx, ly]);
      }

      rawDetections.push({
        bbox: [bx, by, bw, bh],
        landmarks,
        score,
        rawScore: score,
        maskBoosted: false,
      });
    }
  }

  let kept = nmsFaces(rawDetections, 0.3);

  // Filter low-confidence candidates through mask check so clutter is rejected
  const validated = [];
  for (const det of kept) {
    if (det.score >= strictThreshold) {
      validated.push(det);
    } else if (allowMaskedFaces && det.score >= maskCandidateThreshold) {
      const crop = extractCropRgba(frameRgba, frameW, frameH, det.bbox);
      const maskCheck = detectMaskOnCrop(crop.data, crop.width, crop.height);
      if (maskCheck.hasMask) {
        validated.push({
          ...det,
          score: Math.max(det.score, 0.76),
          maskBoosted: true,
        });
      }
    }
  }

  // Prioritize larger & centered faces (matches Facepass V3 multi-face ordering)
  const frameCx = frameW / 2;
  const frameCy = frameH / 2;
  const maxDist = Math.hypot(frameCx, frameCy) || 1;
  validated.sort((a, b) => {
    const areaA = a.bbox[2] * a.bbox[3];
    const areaB = b.bbox[2] * b.bbox[3];
    const distA = Math.hypot(a.bbox[0] + a.bbox[2] / 2 - frameCx, a.bbox[1] + a.bbox[3] / 2 - frameCy) / maxDist;
    const distB = Math.hypot(b.bbox[0] + b.bbox[2] / 2 - frameCx, b.bbox[1] + b.bbox[3] / 2 - frameCy) / maxDist;
    const rankA = areaA * (1.25 - 0.35 * distA);
    const rankB = areaB * (1.25 - 0.35 * distB);
    return rankB - rankA;
  });

  return validated.slice(0, maxFaces);
}
