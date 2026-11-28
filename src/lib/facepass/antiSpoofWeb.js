/**
 * Facepass Web Anti-Spoofing, Quality Gate & Mask Recognition Engine
 * Ported directly from Facepass V3 algorithms to run cleanly in browser & Node tests.
 */

// ─── 1. Mask Heuristic (Upper-face vs Central Lower-face Skin & Texture) ─────────
function rgbToYCrCbAndHsv(r, g, b) {
  const y = 0.299 * r + 0.587 * g + 0.114 * b;
  const cr = (r - y) * 0.713 + 128;
  const cb = (b - y) * 0.564 + 128;

  const rf = r / 255;
  const gf = g / 255;
  const bf = b / 255;
  const max = Math.max(rf, gf, bf);
  const min = Math.min(rf, gf, bf);
  const d = max - min;
  const s = max === 0 ? 0 : (d / max) * 255;
  const v = max * 255;
  let h = 0;
  if (d > 0) {
    if (max === rf) h = ((gf - bf) / d) % 6;
    else if (max === gf) h = (bf - rf) / d + 2;
    else h = (rf - gf) / d + 4;
    h *= 30; // OpenCV 0..180 scale
    if (h < 0) h += 180;
  }
  return { y, cr, cb, h, s, v };
}

function isSkinPixel(r, g, b) {
  const { y, cr, cb, h, s, v } = rgbToYCrCbAndHsv(r, g, b);
  const ycrcbOk = y > 40 && cr >= 128 && cr <= 180 && cb >= 72 && cb <= 135;
  const hsvOk = (h <= 28 || h >= 165) && s >= 15 && s <= 190 && v >= 45;
  return ycrcbOk || hsvOk;
}

function analyzeCropRegion(rgba, width, height, x1, y1, x2, y2) {
  let count = 0;
  let skinCount = 0;
  let blueMaskCount = 0;
  let darkClothCount = 0;
  let brightWhiteCount = 0;
  let sumSat = 0;

  const rx1 = Math.max(0, Math.floor(x1));
  const ry1 = Math.max(0, Math.floor(y1));
  const rx2 = Math.min(width, Math.ceil(x2));
  const ry2 = Math.min(height, Math.ceil(y2));

  for (let py = ry1; py < ry2; py += 1) {
    for (let px = rx1; px < rx2; px += 1) {
      const idx = (py * width + px) * 4;
      const r = rgba[idx];
      const g = rgba[idx + 1];
      const b = rgba[idx + 2];
      const { h, s, v } = rgbToYCrCbAndHsv(r, g, b);
      count += 1;
      sumSat += s;

      if (isSkinPixel(r, g, b)) skinCount += 1;
      if (h >= 82 && h <= 135 && s >= 35 && v >= 55 && b > r + 15) blueMaskCount += 1;
      if (v <= 78 && s <= 65) darkClothCount += 1;
      if (v >= 175 && s <= 38) brightWhiteCount += 1;
    }
  }

  if (count === 0) {
    return { skinRatio: 0, blueRatio: 0, darkRatio: 0, whiteRatio: 0, meanSat: 0 };
  }
  return {
    skinRatio: skinCount / count,
    blueRatio: blueMaskCount / count,
    darkRatio: darkClothCount / count,
    whiteRatio: brightWhiteCount / count,
    meanSat: sumSat / count,
  };
}

/**
 * Evaluates a 112x112 (or arbitrary crop) RGBA face buffer for presence of a face mask.
 * Used both to tag UI `[Khẩu trang]` AND to validate low-confidence YuNet masked candidates.
 */
export function detectMaskOnCrop(rgba, width, height) {
  if (!rgba || width < 24 || height < 24) {
    return { hasMask: false, confidence: 0, reason: '' };
  }

  const cx1 = Math.floor(width * 0.12);
  const cx2 = Math.ceil(width * 0.88);
  const upper = analyzeCropRegion(rgba, width, height, cx1, height * 0.15, cx2, height * 0.45);
  const lower = analyzeCropRegion(rgba, width, height, cx1, height * 0.54, cx2, height * 0.94);

  const upperHasSkin = upper.skinRatio >= 0.22;
  const lowerLowSkin = lower.skinRatio <= 0.19;
  const uniformMaskCoverage =
    lower.blueRatio >= 0.35 || lower.darkRatio >= 0.38 || lower.whiteRatio >= 0.38;

  if (lower.blueRatio >= 0.35 && upperHasSkin && lower.skinRatio < 0.28) {
    return { hasMask: true, confidence: Math.min(0.98, 0.72 + lower.blueRatio * 0.4), reason: 'Khẩu trang y tế' };
  }
  if (lower.darkRatio >= 0.42 && upperHasSkin && lowerLowSkin) {
    return { hasMask: true, confidence: Math.min(0.95, 0.7 + lower.darkRatio * 0.35), reason: 'Khẩu trang tối màu' };
  }
  if (lower.whiteRatio >= 0.42 && upperHasSkin && lowerLowSkin) {
    return { hasMask: true, confidence: Math.min(0.95, 0.7 + lower.whiteRatio * 0.35), reason: 'Khẩu trang sáng màu' };
  }
  if (upperHasSkin && lower.skinRatio <= 0.12 && uniformMaskCoverage) {
    return { hasMask: true, confidence: 0.78, reason: 'Đeo khẩu trang' };
  }

  return { hasMask: false, confidence: 0, reason: '' };
}

// ─── 2. Fast Radix-2 Cooley-Tukey 1D/2D FFT for 128x128 Moiré Analysis ─────────
function fft1dInPlace(re, im, n) {
  for (let i = 1, j = 0; i < n; i += 1) {
    let bit = n >> 1;
    while (j & bit) {
      j ^= bit;
      bit >>= 1;
    }
    j ^= bit;
    if (i < j) {
      let tmp = re[i];
      re[i] = re[j];
      re[j] = tmp;
      tmp = im[i];
      im[i] = im[j];
      im[j] = tmp;
    }
  }

  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wlenRe = Math.cos(ang);
    const wlenIm = Math.sin(ang);
    const halfLen = len >> 1;
    for (let i = 0; i < n; i += len) {
      let wRe = 1;
      let wIm = 0;
      for (let j = 0; j < halfLen; j += 1) {
        const idx1 = i + j;
        const idx2 = idx1 + halfLen;
        const uRe = re[idx1];
        const uIm = im[idx1];
        const vRe = re[idx2] * wRe - im[idx2] * wIm;
        const vIm = re[idx2] * wIm + im[idx2] * wRe;
        re[idx1] = uRe + vRe;
        im[idx1] = uIm + vIm;
        re[idx2] = uRe - vRe;
        im[idx2] = uIm - vIm;
        const nextWRe = wRe * wlenRe - wIm * wlenIm;
        wIm = wRe * wlenIm + wIm * wlenRe;
        wRe = nextWRe;
      }
    }
  }
}

export function analyzeFrequencyMoire(rgba, width, height) {
  if (!rgba || width < 16 || height < 16) {
    return { isScreenMoire: false, papr: 0, hfRatio: 0 };
  }

  const N = 128;
  const reGrid = new Float64Array(N * N);
  const imGrid = new Float64Array(N * N);

  // Bilinear grayscale downsample into 128x128
  const scaleX = width / N;
  const scaleY = height / N;
  for (let y = 0; y < N; y += 1) {
    const sy = Math.min(height - 1, Math.floor((y + 0.5) * scaleY));
    const rowOff = y * N;
    for (let x = 0; x < N; x += 1) {
      const sx = Math.min(width - 1, Math.floor((x + 0.5) * scaleX));
      const pIdx = (sy * width + sx) * 4;
      reGrid[rowOff + x] = 0.299 * rgba[pIdx] + 0.587 * rgba[pIdx + 1] + 0.114 * rgba[pIdx + 2];
    }
  }

  const rowRe = new Float64Array(N);
  const rowIm = new Float64Array(N);
  for (let y = 0; y < N; y += 1) {
    const off = y * N;
    for (let x = 0; x < N; x += 1) {
      rowRe[x] = reGrid[off + x];
      rowIm[x] = 0;
    }
    fft1dInPlace(rowRe, rowIm, N);
    for (let x = 0; x < N; x += 1) {
      reGrid[off + x] = rowRe[x];
      imGrid[off + x] = rowIm[x];
    }
  }

  const colRe = new Float64Array(N);
  const colIm = new Float64Array(N);
  for (let x = 0; x < N; x += 1) {
    for (let y = 0; y < N; y += 1) {
      const off = y * N + x;
      colRe[y] = reGrid[off];
      colIm[y] = imGrid[off];
    }
    fft1dInPlace(colRe, colIm, N);
    for (let y = 0; y < N; y += 1) {
      const off = y * N + x;
      reGrid[off] = colRe[y];
      imGrid[off] = colIm[y];
    }
  }

  const half = N >> 1;
  let totalEnergy = 1e-6;
  let hfEnergy = 0;
  let hfCount = 0;
  let hfMax = 0;
  let mfEnergy = 0;
  let mfCount = 0;
  let mfMax = 0;

  for (let sy = 0; sy < N; sy += 1) {
    // fftshift coordinates
    const y = (sy + half) % N;
    const dy = y - half;
    for (let sx = 0; sx < N; sx += 1) {
      const x = (sx + half) % N;
      const dx = x - half;
      const idx = sy * N + sx;
      const mag = Math.hypot(reGrid[idx], imGrid[idx]);
      totalEnergy += mag;

      if (Math.abs(dx) <= 2 || Math.abs(dy) <= 2) continue;
      const dist = Math.hypot(dx, dy);
      if (dist >= 28 && dist <= 60) {
        hfEnergy += mag;
        hfCount += 1;
        if (mag > hfMax) hfMax = mag;
      } else if (dist >= 14 && dist < 28) {
        mfEnergy += mag;
        mfCount += 1;
        if (mag > mfMax) mfMax = mag;
      }
    }
  }

  const hfRatio = hfEnergy / totalEnergy;
  const mfRatio = mfEnergy / totalEnergy;
  const hfPapr = hfCount > 0 ? hfMax / (hfEnergy / hfCount + 1e-6) : 0;
  const mfPapr = mfCount > 0 ? mfMax / (mfEnergy / mfCount + 1e-6) : 0;

  const isScreenMoire =
    (hfPapr >= 5.2 && hfRatio >= 0.038) ||
    hfPapr >= 6.4 ||
    (mfPapr >= 6.0 && mfRatio >= 0.085) ||
    (hfPapr >= 4.6 && mfPapr >= 4.8);

  return {
    isScreenMoire,
    papr: Number(Math.max(hfPapr, mfPapr * 0.85).toFixed(2)),
    hfRatio: Number(hfRatio.toFixed(3)),
  };
}

// ─── 3. Specular Screen Glare + Bezel Frame Edge Detection ──────────────────────
export function analyzeSpecularGlare(rgba, width, height) {
  const total = width * height;
  if (!rgba || total < 16) return { isGlare: false, ratio: 0 };

  let glarePixels = 0;
  for (let i = 0; i < total; i += 1) {
    const p = i * 4;
    const r = rgba[p];
    const g = rgba[p + 1];
    const b = rgba[p + 2];
    if ((r >= 244 && g >= 244 && b >= 244) || (b >= 220 && b >= r + 28)) {
      glarePixels += 1;
    }
  }
  const ratio = glarePixels / total;
  return {
    isGlare: ratio >= 0.055,
    ratio: Number(ratio.toFixed(3)),
  };
}

/**
 * Checks expanded ROI around face bbox on the full frame for smartphone rectangular chassis edges
 * (strong parallel vertical borders outside left & right of the face paired with horizontal top/bottom borders).
 */
export function detectPhoneBezelInFrame(frameRgba, frameW, frameH, bbox) {
  if (!frameRgba || !bbox || frameW < 64 || frameH < 64) {
    return { hasBezel: false, confidence: 0 };
  }
  const [bx, by, bw, bh] = bbox;
  if (bw < 30 || bh < 30) return { hasBezel: false, confidence: 0 };

  const x1 = Math.max(1, Math.floor(bx - bw * 0.42));
  const x2 = Math.min(frameW - 2, Math.ceil(bx + bw + bw * 0.42));
  const y1 = Math.max(1, Math.floor(by - bh * 0.55));
  const y2 = Math.min(frameH - 2, Math.ceil(by + bh + bh * 0.55));

  const roiW = x2 - x1;
  const roiH = y2 - y1;
  if (roiW < 40 || roiH < 40) return { hasBezel: false, confidence: 0 };

  // Compute column edge density outside left & right of face bbox
  const faceRelX1 = bx - x1;
  const faceRelX2 = bx + bw - x1;
  const faceRelY1 = by - y1;
  const faceRelY2 = by + bh - y1;

  const colStrength = new Float32Array(roiW);
  const rowStrength = new Float32Array(roiH);

  for (let ry = 1; ry < roiH - 1; ry += 2) {
    const fy = y1 + ry;
    for (let rx = 1; rx < roiW - 1; rx += 2) {
      const fx = x1 + rx;
      const idxL = (fy * frameW + (fx - 1)) * 4;
      const idxR = (fy * frameW + (fx + 1)) * 4;
      const idxU = ((fy - 1) * frameW + fx) * 4;
      const idxD = ((fy + 1) * frameW + fx) * 4;

      const lumL = 0.299 * frameRgba[idxL] + 0.587 * frameRgba[idxL + 1] + 0.114 * frameRgba[idxL + 2];
      const lumR = 0.299 * frameRgba[idxR] + 0.587 * frameRgba[idxR + 1] + 0.114 * frameRgba[idxR + 2];
      const lumU = 0.299 * frameRgba[idxU] + 0.587 * frameRgba[idxU + 1] + 0.114 * frameRgba[idxU + 2];
      const lumD = 0.299 * frameRgba[idxD] + 0.587 * frameRgba[idxD + 1] + 0.114 * frameRgba[idxD + 2];

      const gx = Math.abs(lumR - lumL);
      const gy = Math.abs(lumD - lumU);
      if (gx > 28) colStrength[rx] += 1;
      if (gy > 28) rowStrength[ry] += 1;
    }
  }

  const sampledRows = Math.max(1, Math.floor((roiH - 2) / 2));
  const sampledCols = Math.max(1, Math.floor((roiW - 2) / 2));

  let leftBezelPeak = 0;
  let rightBezelPeak = 0;
  for (let rx = 2; rx < Math.floor(faceRelX1 - bw * 0.08); rx += 1) {
    leftBezelPeak = Math.max(leftBezelPeak, colStrength[rx] / sampledRows);
  }
  for (let rx = Math.ceil(faceRelX2 + bw * 0.08); rx < roiW - 2; rx += 1) {
    rightBezelPeak = Math.max(rightBezelPeak, colStrength[rx] / sampledRows);
  }

  let topBezelPeak = 0;
  let bottomBezelPeak = 0;
  for (let ry = 2; ry < Math.floor(faceRelY1 - bh * 0.08); ry += 1) {
    topBezelPeak = Math.max(topBezelPeak, rowStrength[ry] / sampledCols);
  }
  for (let ry = Math.ceil(faceRelY2 + bh * 0.08); ry < roiH - 2; ry += 1) {
    bottomBezelPeak = Math.max(bottomBezelPeak, rowStrength[ry] / sampledCols);
  }

  const hasParallelSides = leftBezelPeak >= 0.5 && rightBezelPeak >= 0.5;
  const hasTopAndBottom = topBezelPeak >= 0.46 && bottomBezelPeak >= 0.48;
  const hasBezel = hasParallelSides && hasTopAndBottom;
  const confidence = hasBezel
    ? Math.min(0.95, 0.55 + (leftBezelPeak + rightBezelPeak) * 0.25)
    : 0;

  return { hasBezel, confidence };
}

// ─── 4. Quality Gate + Combined Anti-Spoof Decision ─────────────────────────────
export function extractCropRgba(frameRgba, frameW, frameH, bbox) {
  const [bx, by, bw, bh] = bbox;
  const x1 = Math.max(0, Math.floor(bx));
  const y1 = Math.max(0, Math.floor(by));
  const x2 = Math.min(frameW, Math.ceil(bx + bw));
  const y2 = Math.min(frameH, Math.ceil(by + bh));
  const w = Math.max(0, x2 - x1);
  const h = Math.max(0, y2 - y1);
  if (w === 0 || h === 0) return { data: new Uint8ClampedArray(0), width: 0, height: 0 };

  const out = new Uint8ClampedArray(w * h * 4);
  for (let row = 0; row < h; row += 1) {
    const srcStart = ((y1 + row) * frameW + x1) * 4;
    const dstStart = row * w * 4;
    out.set(frameRgba.subarray(srcStart, srcStart + w * 4), dstStart);
  }
  return { data: out, width: w, height: h };
}

export function evaluateFaceQuality(cropRgba, cropW, cropH, landmarks = null) {
  if (!cropRgba || cropW < 52 || cropH < 52) {
    return { ok: false, reason: 'Hãy đứng gần camera hơn', sharpness: 0, brightness: 0 };
  }

  // Subsample to ~64x64 for instant Laplacian sharpness & brightness estimate
  const S = 64;
  const gray = new Float32Array(S * S);
  let sumLum = 0;
  for (let y = 0; y < S; y += 1) {
    const sy = Math.min(cropH - 1, Math.floor(((y + 0.5) * cropH) / S));
    for (let x = 0; x < S; x += 1) {
      const sx = Math.min(cropW - 1, Math.floor(((x + 0.5) * cropW) / S));
      const p = (sy * cropW + sx) * 4;
      const lum = 0.299 * cropRgba[p] + 0.587 * cropRgba[p + 1] + 0.114 * cropRgba[p + 2];
      gray[y * S + x] = lum;
      sumLum += lum;
    }
  }
  const brightness = sumLum / (S * S);

  let lapSum = 0;
  let lapSqSum = 0;
  let lapN = 0;
  for (let y = 1; y < S - 1; y += 1) {
    for (let x = 1; x < S - 1; x += 1) {
      const c = gray[y * S + x];
      const lap =
        gray[(y - 1) * S + x] +
        gray[(y + 1) * S + x] +
        gray[y * S + (x - 1)] +
        gray[y * S + (x + 1)] -
        4 * c;
      lapSum += lap;
      lapSqSum += lap * lap;
      lapN += 1;
    }
  }
  const lapMean = lapSum / Math.max(1, lapN);
  const sharpness = lapSqSum / Math.max(1, lapN) - lapMean * lapMean;

  if (brightness < 35) {
    return { ok: false, reason: 'Ánh sáng quá tối', sharpness, brightness };
  }
  if (brightness > 242) {
    return { ok: false, reason: 'Ánh sáng quá chói', sharpness, brightness };
  }
  if (sharpness < 24) {
    return { ok: false, reason: 'Ảnh bị mờ — vui lòng giữ yên', sharpness, brightness };
  }

  if (Array.isArray(landmarks) && landmarks.length >= 2) {
    const le = landmarks[0];
    const re = landmarks[1];
    const rollDeg = Math.abs((Math.atan2(re[1] - le[1], re[0] - le[0]) * 180) / Math.PI);
    if (rollDeg > 28) {
      return { ok: false, reason: 'Giữ đầu thẳng hơn', sharpness, brightness };
    }
  }

  return { ok: true, reason: '', sharpness, brightness };
}

export function evaluateAntiSpoof({ frameRgba, frameW, frameH, bbox, cropRgba, cropW, cropH }) {
  const moire = analyzeFrequencyMoire(cropRgba, cropW, cropH);
  const glare = analyzeSpecularGlare(cropRgba, cropW, cropH);
  const bezel = detectPhoneBezelInFrame(frameRgba, frameW, frameH, bbox);

  let spoofRisk = 0.05;
  const reasons = [];

  const hasMoireAndGlare = moire.isScreenMoire && glare.isGlare;
  const hasBezelWithScreenCue = bezel.hasBezel && (moire.isScreenMoire || glare.isGlare);
  const hasExtremeSubpixelGrid =
    moire.papr >= 12.0 && moire.hfRatio >= 0.095 && glare.ratio >= 0.012;

  if (bezel.hasBezel) {
    spoofRisk += 0.48;
    if (hasBezelWithScreenCue) reasons.push('Phát hiện khung viền màn hình / ảnh chụp');
  }
  if (moire.isScreenMoire) {
    spoofRisk += glare.isGlare || bezel.hasBezel ? 0.45 : 0.18;
    if (hasMoireAndGlare || hasExtremeSubpixelGrid) {
      reasons.push('Phát hiện vân sọc màn hình điện thoại (Moiré)');
    }
  }
  if (glare.isGlare) {
    spoofRisk += 0.28;
    if (reasons.length === 0) reasons.push('Phản xạ lóa kính màn hình');
  }

  spoofRisk = Math.min(0.99, spoofRisk);
  const isSpoof = Boolean(
    hasBezelWithScreenCue ||
    hasMoireAndGlare ||
    hasExtremeSubpixelGrid ||
    (bezel.hasBezel && bezel.confidence >= 0.88 && spoofRisk >= 0.72)
  );
  const livenessScore = Math.max(0.01, Number((1 - spoofRisk).toFixed(2)));

  return {
    isSpoof,
    spoofRisk: Number(spoofRisk.toFixed(2)),
    livenessScore,
    reason: isSpoof ? reasons[0] || 'Phát hiện tấn công giả mạo' : '',
    details: { moire, glare, bezel },
  };
}
