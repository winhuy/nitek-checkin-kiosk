import jsQR from 'jsqr';
import { normalizeScannedMemberCode } from './clubMemberRules.js';

let cachedBarcodeDetector = null;
let barcodeDetectorProbed = false;

function getNativeBarcodeDetector() {
  if (barcodeDetectorProbed) return cachedBarcodeDetector;
  barcodeDetectorProbed = true;
  if (typeof window !== 'undefined' && typeof window.BarcodeDetector === 'function') {
    try {
      cachedBarcodeDetector = new window.BarcodeDetector({ formats: ['qr_code'] });
    } catch (_e) {
      cachedBarcodeDetector = null;
    }
  }
  return cachedBarcodeDetector;
}

function computeQrLocationBbox(location, width, height) {
  if (!location) return null;
  const pts = [
    location.topLeftCorner,
    location.topRightCorner,
    location.bottomRightCorner,
    location.bottomLeftCorner,
  ].filter(Boolean);
  if (pts.length === 0) return null;

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of pts) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  const x = Math.max(0, Math.floor(minX));
  const y = Math.max(0, Math.floor(minY));
  const w = Math.max(1, Math.min(width - x, Math.ceil(maxX - minX)));
  const h = Math.max(1, Math.min(height - y, Math.ceil(maxY - minY)));
  return [x, y, w, h];
}

export function flipRgbaHorizontally(rgba, width, height, outBuffer = null) {
  const expectedLen = width * height * 4;
  const dst =
    outBuffer && outBuffer.length === expectedLen
      ? outBuffer
      : new Uint8ClampedArray(expectedLen);

  for (let y = 0; y < height; y++) {
    const rowOff = y * width * 4;
    for (let x = 0; x < width; x++) {
      const srcIdx = rowOff + x * 4;
      const dstIdx = rowOff + (width - 1 - x) * 4;
      dst[dstIdx] = rgba[srcIdx];
      dst[dstIdx + 1] = rgba[srcIdx + 1];
      dst[dstIdx + 2] = rgba[srcIdx + 2];
      dst[dstIdx + 3] = rgba[srcIdx + 3];
    }
  }
  return dst;
}

export function decodeQrFromRgba(
  rgba,
  width,
  height,
  { attemptBoth = false, tryMirrored = false, mirrorScratch = null } = {}
) {
  if (!rgba || !width || !height) {
    return { found: false, rawValue: null, normalizedCode: '', bbox: null, mirrored: false };
  }

  const inversionAttempts = attemptBoth ? 'attemptBoth' : 'dontInvert';
  const direct = jsQR(rgba, width, height, { inversionAttempts });
  if (direct && typeof direct.data === 'string' && direct.data.trim()) {
    const rawValue = direct.data.trim();
    return {
      found: true,
      rawValue,
      normalizedCode: normalizeScannedMemberCode(rawValue),
      bbox: computeQrLocationBbox(direct.location, width, height),
      mirrored: false,
    };
  }

  if (tryMirrored) {
    const flipped = flipRgbaHorizontally(rgba, width, height, mirrorScratch);
    const mir = jsQR(flipped, width, height, { inversionAttempts });
    if (mir && typeof mir.data === 'string' && mir.data.trim()) {
      const rawValue = mir.data.trim();
      const rawBox = computeQrLocationBbox(mir.location, width, height);
      const bbox = rawBox
        ? [Math.max(0, width - rawBox[0] - rawBox[2]), rawBox[1], rawBox[2], rawBox[3]]
        : null;
      return {
        found: true,
        rawValue,
        normalizedCode: normalizeScannedMemberCode(rawValue),
        bbox,
        mirrored: true,
      };
    }
  }

  return { found: false, rawValue: null, normalizedCode: '', bbox: null, mirrored: false };
}

export async function detectQrFromSource(
  source,
  srcW,
  srcH,
  qrCanvas,
  { frameIndex = 0, mirrorScratchRef = null } = {}
) {
  if (!source || !srcW || !srcH) {
    return { found: false, rawValue: null, normalizedCode: '', bbox: null, mirrored: false };
  }

  // 1. Hardware-accelerated native BarcodeDetector directly on raw unmirrored video/image
  const nativeDetector = getNativeBarcodeDetector();
  if (nativeDetector) {
    try {
      const codes = await nativeDetector.detect(source);
      if (Array.isArray(codes) && codes.length > 0) {
        const hit = codes.find((c) => typeof c?.rawValue === 'string' && c.rawValue.trim());
        if (hit) {
          const rawValue = hit.rawValue.trim();
          const box = hit.boundingBox;
          const bbox = box
            ? [
                Math.max(0, Math.round(box.x)),
                Math.max(0, Math.round(box.y)),
                Math.max(1, Math.round(box.width)),
                Math.max(1, Math.round(box.height)),
              ]
            : null;
          return {
            found: true,
            rawValue,
            normalizedCode: normalizeScannedMemberCode(rawValue),
            bbox,
            mirrored: false,
          };
        }
      }
    } catch (_e) {
      // Fallback cleanly to jsQR canvas path
    }
  }

  // 2. Cross-browser jsQR fallback on unmirrored scratch canvas
  if (!qrCanvas) {
    return { found: false, rawValue: null, normalizedCode: '', bbox: null, mirrored: false };
  }

  const maxScanW = 480;
  const scale = srcW > maxScanW ? maxScanW / srcW : 1;
  const qrW = Math.max(1, Math.round(srcW * scale));
  const qrH = Math.max(1, Math.round(srcH * scale));
  if (qrCanvas.width !== qrW) qrCanvas.width = qrW;
  if (qrCanvas.height !== qrH) qrCanvas.height = qrH;

  const ctx = qrCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    return { found: false, rawValue: null, normalizedCode: '', bbox: null, mirrored: false };
  }

  ctx.drawImage(source, 0, 0, qrW, qrH);
  let imageData;
  try {
    imageData = ctx.getImageData(0, 0, qrW, qrH);
  } catch (_e) {
    return { found: false, rawValue: null, normalizedCode: '', bbox: null, mirrored: false };
  }

  let scratch = null;
  const tryMirrored = frameIndex % 4 === 0;
  if (tryMirrored && mirrorScratchRef) {
    const needed = qrW * qrH * 4;
    if (!mirrorScratchRef.current || mirrorScratchRef.current.length !== needed) {
      mirrorScratchRef.current = new Uint8ClampedArray(needed);
    }
    scratch = mirrorScratchRef.current;
  }

  const decoded = decodeQrFromRgba(imageData.data, qrW, qrH, {
    attemptBoth: frameIndex % 3 === 0,
    tryMirrored,
    mirrorScratch: scratch,
  });

  if (!decoded.found) return decoded;

  const invScale = scale > 0 ? 1 / scale : 1;
  const scaledBbox = decoded.bbox
    ? [
        Math.round(decoded.bbox[0] * invScale),
        Math.round(decoded.bbox[1] * invScale),
        Math.round(decoded.bbox[2] * invScale),
        Math.round(decoded.bbox[3] * invScale),
      ]
    : null;

  return {
    ...decoded,
    bbox: scaledBbox,
  };
}

export function shouldRunFacepassFallback({
  enableFace = true,
  qrFound = false,
  nowMs = 0,
  qrLockUntilMs = 0,
  candidateCount = 0,
} = {}) {
  if (!enableFace) return false;
  if (qrFound) return false;
  if (nowMs < qrLockUntilMs) return false;
  if (candidateCount <= 0) return false;
  return true;
}
