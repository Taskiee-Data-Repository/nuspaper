// Copies the PDF reader's helper files next to the app, so newspapers are read on your own device.
import { cpSync, mkdirSync, rmSync } from 'node:fs';
const from = new URL('../node_modules/pdfjs-dist/', import.meta.url).pathname, to = new URL('../public/pdf/', import.meta.url).pathname;
rmSync(to, { recursive: true, force: true });
mkdirSync(to, { recursive: true });
cpSync(`${from}build/pdf.worker.min.mjs`, `${to}pdf.worker.min.mjs`);
// The script engine for PDF forms is left out, because newspapers never need it.
for (const d of ['cmaps', 'standard_fonts', 'wasm']) cpSync(`${from}${d}`, `${to}${d}`, { recursive: true, filter: (f) => !/quickjs/.test(f) });
