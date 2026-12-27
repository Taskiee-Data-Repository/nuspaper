// Copies the PDF reader's helper files next to the app, so newspapers are read on your own device.
import { cpSync, mkdirSync, rmSync } from 'node:fs';
const from = new URL('../node_modules/pdfjs-dist/', import.meta.url).pathname, to = new URL('../public/pdf/', import.meta.url).pathname;
rmSync(to, { recursive: true, force: true });
mkdirSync(to, { recursive: true });
cpSync(`${from}build/pdf.worker.min.mjs`, `${to}pdf.worker.min.mjs`);
// The reader for pages that are pictures. The browser takes the one engine it supports, and only when such a page is opened.
const pkg = new URL('../node_modules/', import.meta.url).pathname;
mkdirSync(`${to}ocr`, { recursive: true });
for (const v of ['', '-simd', '-relaxedsimd']) cpSync(`${pkg}tesseract.js-core/tesseract-core${v}-lstm.wasm.js`, `${to}ocr/tesseract-core${v}-lstm.wasm.js`);
cpSync(`${pkg}tesseract.js/dist/worker.min.js`, `${to}ocr/worker.min.js`);
cpSync(`${pkg}@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz`, `${to}ocr/eng.traineddata.gz`);
// The script engine for PDF forms is left out, because newspapers never need it.
for (const d of ['cmaps', 'standard_fonts', 'wasm']) cpSync(`${from}${d}`, `${to}${d}`, { recursive: true, filter: (f) => !/quickjs/.test(f) });
