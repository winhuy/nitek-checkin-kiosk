import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const ortDistDir = path.join(rootDir, 'node_modules', 'onnxruntime-web', 'dist');
const publicOrtDir = path.join(rootDir, 'public', 'ort');

if (!fs.existsSync(ortDistDir)) {
  console.warn('[prepare-facepass-assets] onnxruntime-web/dist not found yet; skipping.');
  process.exit(0);
}

fs.mkdirSync(publicOrtDir, { recursive: true });

const files = fs.readdirSync(ortDistDir).filter((name) => {
  return name.endsWith('.wasm') || name.endsWith('.mjs');
});

let copied = 0;
for (const fileName of files) {
  const src = path.join(ortDistDir, fileName);
  const dst = path.join(publicOrtDir, fileName);
  fs.copyFileSync(src, dst);
  copied += 1;
}

console.log(`[prepare-facepass-assets] Copied ${copied} ONNX Runtime WASM/MJS assets to public/ort/`);
