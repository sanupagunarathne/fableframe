// Copies Tesseract.js worker + WASM core into client/public/ocr so OCR runs
// fully offline from localhost instead of loading them from a CDN.
import { cpSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'client/public/ocr');
const worker = join(root, 'node_modules/tesseract.js/dist/worker.min.js');
const core = join(root, 'node_modules/tesseract.js-core');

if (!existsSync(worker) || !existsSync(core)) {
  console.warn('[ocr-assets] tesseract.js not installed yet; skipping');
  process.exit(0);
}
mkdirSync(join(out, 'core'), { recursive: true });
cpSync(worker, join(out, 'worker.min.js'));
for (const f of [
  'tesseract-core-lstm.wasm.js',
  'tesseract-core-simd-lstm.wasm.js',
  'tesseract-core-relaxedsimd-lstm.wasm.js',
]) {
  cpSync(join(core, f), join(out, 'core', f));
}
console.log('[ocr-assets] copied Tesseract worker and core to client/public/ocr');
