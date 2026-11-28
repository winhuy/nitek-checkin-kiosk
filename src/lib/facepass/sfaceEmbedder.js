const ARCFACE_REF_PTS = [
  [38.2946, 51.6963], // left eye
  [73.5318, 51.5014], // right eye
  [56.0252, 71.7366], // nose tip
  [41.5493, 92.3655], // left mouth corner
  [70.7299, 92.2041], // right mouth corner
];

const ALIGN_SIZE = 112;

let _ortPromise = null;
let _sfaceSessionPromise = null;
const _sfaceRgbScratch = new Float32Array(3 * ALIGN_SIZE * ALIGN_SIZE);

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
    throw new Error(`Không tải được model SFace (${resp.status}): ${url}`);
  }
  return new Uint8Array(await resp.arrayBuffer());
}

export function resetSFaceSessionForTests() {
  _sfaceSessionPromise = null;
}

export async function getSFaceSession(customModelSource = null) {
  if (_sfaceSessionPromise && !customModelSource) return _sfaceSessionPromise;

  const loader = (async () => {
    const ort = await getOrt();
    const isBrowser = typeof window !== 'undefined' && typeof document !== 'undefined';
    const modelSource =
      customModelSource ||
      (isBrowser
        ? await fetchModelBytesWithCache(resolvePublicAssetUrl('models/face_recognition_sface_2021dec.onnx'))
        : 'public/models/face_recognition_sface_2021dec.onnx');

    const providers = ['wasm'];
    const session = await ort.InferenceSession.create(modelSource, {
      executionProviders: providers,
      logSeverityLevel: 3,
    });
    return { ort, session };
  })();

  if (!customModelSource) _sfaceSessionPromise = loader;
  return loader;
}

/**
 * Computes closed-form 2D similarity transform (scale, rotation, translation)
 * mapping 5 detected landmarks -> ARCFACE_REF_PTS on a 112x112 grid (Umeyama closed-form).
 */
export function estimateSimilarityTransform5pt(srcPts) {
  const n = 5;
  let sxMean = 0;
  let syMean = 0;
  let dxMean = 0;
  let dyMean = 0;

  for (let i = 0; i < n; i += 1) {
    sxMean += srcPts[i][0];
    syMean += srcPts[i][1];
    dxMean += ARCFACE_REF_PTS[i][0];
    dyMean += ARCFACE_REF_PTS[i][1];
  }
  sxMean /= n;
  syMean /= n;
  dxMean /= n;
  dyMean /= n;

  let srcVar = 0;
  let a = 0; // sum(dx*sx + dy*sy)
  let b = 0; // sum(dy*sx - dx*sy)
  for (let i = 0; i < n; i += 1) {
    const sx = srcPts[i][0] - sxMean;
    const sy = srcPts[i][1] - syMean;
    const dx = ARCFACE_REF_PTS[i][0] - dxMean;
    const dy = ARCFACE_REF_PTS[i][1] - dyMean;
    srcVar += sx * sx + sy * sy;
    a += dx * sx + dy * sy;
    b += dy * sx - dx * sy;
  }

  if (srcVar < 1e-6) {
    return null;
  }

  // For similarity transform [a_m, -b_m, tx; b_m, a_m, ty]:
  const cosScale = a / srcVar;
  const sinScale = b / srcVar;
  const tx = dxMean - (cosScale * sxMean - sinScale * syMean);
  const ty = dyMean - (sinScale * sxMean + cosScale * syMean);

  return { cosScale, sinScale, tx, ty };
}

/**
 * Aligns source RGBA frame to 112x112 RGBA face crop using bilinear inverse warp.
 */
export function alignAndCropFace112(frameRgba, frameW, frameH, landmarks) {
  const sim = estimateSimilarityTransform5pt(landmarks);
  if (!sim) return null;

  const { cosScale, sinScale, tx, ty } = sim;
  const det = cosScale * cosScale + sinScale * sinScale;
  if (det < 1e-8) return null;

  // Inverse affine: [cosScale, sinScale; -sinScale, cosScale] / det applied to (dst - t)
  const inv00 = cosScale / det;
  const inv01 = sinScale / det;
  const inv10 = -sinScale / det;
  const inv11 = cosScale / det;

  const out = new Uint8ClampedArray(ALIGN_SIZE * ALIGN_SIZE * 4);
  for (let y = 0; y < ALIGN_SIZE; y += 1) {
    const dy = y - ty;
    for (let x = 0; x < ALIGN_SIZE; x += 1) {
      const dx = x - tx;
      const sx = inv00 * dx + inv01 * dy;
      const sy = inv10 * dx + inv11 * dy;

      const x0 = Math.floor(sx);
      const y0 = Math.floor(sy);
      const dstIdx = (y * ALIGN_SIZE + x) * 4;

      if (x0 < 0 || y0 < 0 || x0 >= frameW - 1 || y0 >= frameH - 1) {
        // Clamp border
        const cx = Math.min(frameW - 1, Math.max(0, Math.round(sx)));
        const cy = Math.min(frameH - 1, Math.max(0, Math.round(sy)));
        const p = (cy * frameW + cx) * 4;
        out[dstIdx] = frameRgba[p];
        out[dstIdx + 1] = frameRgba[p + 1];
        out[dstIdx + 2] = frameRgba[p + 2];
        out[dstIdx + 3] = 255;
        continue;
      }

      const fx = sx - x0;
      const fy = sy - y0;
      const w00 = (1 - fx) * (1 - fy);
      const w10 = fx * (1 - fy);
      const w01 = (1 - fx) * fy;
      const w11 = fx * fy;

      const p00 = (y0 * frameW + x0) * 4;
      const p10 = p00 + 4;
      const p01 = p00 + frameW * 4;
      const p11 = p01 + 4;

      out[dstIdx] = Math.round(
        frameRgba[p00] * w00 + frameRgba[p10] * w10 + frameRgba[p01] * w01 + frameRgba[p11] * w11
      );
      out[dstIdx + 1] = Math.round(
        frameRgba[p00 + 1] * w00 + frameRgba[p10 + 1] * w10 + frameRgba[p01 + 1] * w01 + frameRgba[p11 + 1] * w11
      );
      out[dstIdx + 2] = Math.round(
        frameRgba[p00 + 2] * w00 + frameRgba[p10 + 2] * w10 + frameRgba[p01 + 2] * w01 + frameRgba[p11 + 2] * w11
      );
      out[dstIdx + 3] = 255;
    }
  }

  return out;
}

function applyAdaptiveLowLightGain(alignedRgba) {
  const total = ALIGN_SIZE * ALIGN_SIZE;
  let sumLum = 0;
  for (let i = 0; i < total; i += 1) {
    const p = i * 4;
    sumLum += 0.299 * alignedRgba[p] + 0.587 * alignedRgba[p + 1] + 0.114 * alignedRgba[p + 2];
  }
  const meanLum = sumLum / total;
  if (meanLum >= 75) return alignedRgba;

  // Lift shadows smoothly while preserving color balance
  const gain = Math.min(1.65, 82 / Math.max(22, meanLum));
  const gamma = meanLum < 45 ? 0.72 : 0.85;
  const out = new Uint8ClampedArray(alignedRgba.length);
  for (let i = 0; i < total; i += 1) {
    const p = i * 4;
    for (let c = 0; c < 3; c += 1) {
      const lifted = Math.pow(Math.min(1, (alignedRgba[p + c] * gain) / 255), gamma) * 255;
      out[p + c] = Math.min(255, Math.max(0, Math.round(lifted)));
    }
    out[p + 3] = 255;
  }
  return out;
}

/**
 * Extracts L2-normalized 128-D SFace embedding from a 112x112 aligned RGBA face crop.
 * Matches cv2.FaceRecognizerSF.feature() with cosine similarity ~1.0 (RGB [0..255] NCHW input 'data').
 */
export async function extractSFaceEmbeddingFromAligned112(alignedRgba, { customModelSource = null } = {}) {
  if (!alignedRgba || alignedRgba.length < ALIGN_SIZE * ALIGN_SIZE * 4) return null;

  const enhanced = applyAdaptiveLowLightGain(alignedRgba);
  const { ort, session } = await getSFaceSession(customModelSource);

  const plane = ALIGN_SIZE * ALIGN_SIZE;
  const rgbData = _sfaceRgbScratch;
  for (let i = 0; i < plane; i += 1) {
    const p = i * 4;
    rgbData[i] = enhanced[p]; // R
    rgbData[plane + i] = enhanced[p + 1]; // G
    rgbData[2 * plane + i] = enhanced[p + 2]; // B
  }

  const tensor = new ort.Tensor('float32', rgbData, [1, 3, ALIGN_SIZE, ALIGN_SIZE]);
  const outputs = await session.run({ data: tensor });
  const raw = outputs.fc1?.data || Object.values(outputs)[0]?.data;
  if (!raw || raw.length !== 128) return null;

  const emb = new Float32Array(128);
  let normSq = 0;
  for (let i = 0; i < 128; i += 1) {
    emb[i] = raw[i];
    normSq += raw[i] * raw[i];
  }
  const norm = Math.sqrt(normSq);
  if (norm > 1e-6) {
    for (let i = 0; i < 128; i += 1) {
      emb[i] /= norm;
    }
  }
  return emb;
}

/**
 * Synthesizes 2 masked variants (surgical medical blue & matte dark) from a frontal 112x112 RGBA crop
 * so enrolled normal faces immediately gain additional masked template robustness if opted in.
 */
export function synthesizeMaskedAlignedFaces(frontalAligned112) {
  if (!frontalAligned112 || frontalAligned112.length < ALIGN_SIZE * ALIGN_SIZE * 4) return [];

  const variants = [
    { angle: 'mask_auto_surgical', rgb: [195, 175, 110] }, // crisp RGB surgical blue-teal [R,G,B]
    { angle: 'mask_auto_dark', rgb: [42, 42, 46] }, // matte charcoal cloth mask
  ];

  // Surgical mask contour covering nose bridge -> cheeks -> chin
  // Adjust RGB ordering explicitly: medical blue has higher B, slightly lower R:
  variants[0].rgb = [95, 165, 225];

  return variants.map((v) => {
    const copy = new Uint8ClampedArray(frontalAligned112);
    for (let y = 58; y < ALIGN_SIZE; y += 1) {
      // Taper sides near nose bridge y=58..70, full coverage across jaw y>=70
      const t = Math.min(1, (y - 58) / 14);
      const xStart = Math.round(24 - 14 * t);
      const xEnd = Math.round(88 + 14 * t);
      const yTopCurve = 58 + Math.round(4 * Math.abs((xEnd + xStart) / 2 - 56));
      if (y < yTopCurve) continue;

      for (let x = xStart; x <= xEnd; x += 1) {
        const p = (y * ALIGN_SIZE + x) * 4;
        // Subtle vertical pleat shading so crop remains natural to SFace convolutions
        const pleat = Math.sin((y - 58) * 0.45) * 8;
        copy[p] = Math.min(255, Math.max(0, Math.round(v.rgb[0] + pleat)));
        copy[p + 1] = Math.min(255, Math.max(0, Math.round(v.rgb[1] + pleat)));
        copy[p + 2] = Math.min(255, Math.max(0, Math.round(v.rgb[2] + pleat)));
        copy[p + 3] = 255;
      }
    }
    return {
      angle: v.angle,
      rgba112: copy,
    };
  });
}

export function aligned112ToDataUrl(alignedRgba112) {
  if (typeof document === 'undefined' || !alignedRgba112) return null;
  const c = document.createElement('canvas');
  c.width = ALIGN_SIZE;
  c.height = ALIGN_SIZE;
  const ctx = c.getContext('2d');
  const imgData = new ImageData(new Uint8ClampedArray(alignedRgba112), ALIGN_SIZE, ALIGN_SIZE);
  ctx.putImageData(imgData, 0, 0);
  return c.toDataURL('image/jpeg', 0.86);
}
