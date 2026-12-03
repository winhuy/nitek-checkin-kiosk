import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { QRCodeSVG } from 'qrcode.react';

import {
  decodeQrFromRgba,
  flipRgbaHorizontally,
  shouldRunFacepassFallback,
} from '../src/lib/qrFirstDetector.js';

function rasterizeQrCodeToRgba(value, { scale = 8, invertColors = false } = {}) {
  const svg = renderToStaticMarkup(
    React.createElement(QRCodeSVG, {
      value,
      size: 200,
      level: 'H',
      includeMargin: true,
    })
  );

  const vbMatch = svg.match(/viewBox="0 0 (\d+) (\d+)"/);
  assert.ok(vbMatch, 'QRCodeSVG viewBox must exist');
  const gridW = Number(vbMatch[1]);
  const gridH = Number(vbMatch[2]);

  const pathMatch = svg.match(/<path fill="#000000" d="([^"]+)"/);
  assert.ok(pathMatch, 'QRCodeSVG foreground path must exist');

  const width = gridW * scale;
  const height = gridH * scale;
  const rgba = new Uint8ClampedArray(width * height * 4);
  const bg = invertColors ? 0 : 255;
  const fg = invertColors ? 255 : 0;

  for (let i = 0; i < rgba.length; i += 4) {
    rgba[i] = bg;
    rgba[i + 1] = bg;
    rgba[i + 2] = bg;
    rgba[i + 3] = 255;
  }

  const rectRegex = /M(\d+)[,\s]+(\d+)\s*h(\d+)v(\d+)/g;
  let m;
  while ((m = rectRegex.exec(pathMatch[1])) !== null) {
    const gx = Number(m[1]);
    const gy = Number(m[2]);
    const gw = Number(m[3]);
    const gh = Number(m[4]);
    for (let y = gy * scale; y < (gy + gh) * scale; y++) {
      for (let x = gx * scale; x < (gx + gw) * scale; x++) {
        const idx = (y * width + x) * 4;
        rgba[idx] = fg;
        rgba[idx + 1] = fg;
        rgba[idx + 2] = fg;
        rgba[idx + 3] = 255;
      }
    }
  }

  return { rgba, width, height };
}

test('decodeQrFromRgba decodes real GEN II QR codes (normal, mirrored, and inverted dark mode)', () => {
  // 1. Standard QR code for GEN II member CLB-020
  const normal = rasterizeQrCodeToRgba('CLB-020');
  const resNormal = decodeQrFromRgba(normal.rgba, normal.width, normal.height);
  assert.equal(resNormal.found, true);
  assert.equal(resNormal.rawValue, 'CLB-020');
  assert.equal(resNormal.normalizedCode, 'CLB-020');
  assert.equal(resNormal.mirrored, false);
  assert.ok(Array.isArray(resNormal.bbox) && resNormal.bbox.length === 4);

  // 2. Horizontally mirrored QR (simulates hardware-mirrored camera)
  const mirroredBuf = flipRgbaHorizontally(normal.rgba, normal.width, normal.height);
  const resMirrored = decodeQrFromRgba(mirroredBuf, normal.width, normal.height, {
    tryMirrored: true,
  });
  assert.equal(resMirrored.found, true);
  assert.equal(resMirrored.rawValue, 'CLB-020');
  assert.equal(resMirrored.normalizedCode, 'CLB-020');

  // 3. Inverted dark-mode QR code for GEN II member CLB-029 (Trần Văn Minh Trí)
  const darkQr = rasterizeQrCodeToRgba('CLB-029', { invertColors: true });
  const resDark = decodeQrFromRgba(darkQr.rgba, darkQr.width, darkQr.height, {
    attemptBoth: true,
  });
  assert.equal(resDark.found, true);
  assert.equal(resDark.rawValue, 'CLB-029');
  assert.equal(resDark.normalizedCode, 'CLB-029');
});

test('QR-first priority gate blocks Facepass while QR is present or locked, and falls back to Facepass when no QR is in frame', () => {
  // Blank frame has no QR -> QR returns found=false -> Facepass fallback runs
  const blank = new Uint8ClampedArray(160 * 120 * 4).fill(200);
  const blankQr = decodeQrFromRgba(blank, 160, 120);
  assert.equal(blankQr.found, false);

  assert.equal(
    shouldRunFacepassFallback({
      enableFace: true,
      qrFound: blankQr.found,
      nowMs: 5000,
      qrLockUntilMs: 0,
      candidateCount: 13,
    }),
    true
  );

  // QR found in frame -> Facepass MUST be suppressed
  assert.equal(
    shouldRunFacepassFallback({
      enableFace: true,
      qrFound: true,
      nowMs: 5000,
      qrLockUntilMs: 0,
      candidateCount: 13,
    }),
    false
  );

  // Within QR priority lockout window -> Facepass stays paused even if next frame blurs
  assert.equal(
    shouldRunFacepassFallback({
      enableFace: true,
      qrFound: false,
      nowMs: 5800,
      qrLockUntilMs: 6400,
      candidateCount: 13,
    }),
    false
  );

  // After QR lock window expires and no QR in frame -> Facepass resumes automatically
  assert.equal(
    shouldRunFacepassFallback({
      enableFace: true,
      qrFound: false,
      nowMs: 6401,
      qrLockUntilMs: 6400,
      candidateCount: 13,
    }),
    true
  );

  // QR-only mode or 0 enrolled face templates -> Facepass skipped cleanly
  assert.equal(
    shouldRunFacepassFallback({
      enableFace: false,
      qrFound: false,
      nowMs: 7000,
      qrLockUntilMs: 0,
      candidateCount: 13,
    }),
    false
  );
  assert.equal(
    shouldRunFacepassFallback({
      enableFace: true,
      qrFound: false,
      nowMs: 7000,
      qrLockUntilMs: 0,
      candidateCount: 0,
    }),
    false
  );
});
