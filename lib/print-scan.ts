// Reads the pages whose text cannot be copied, on this device. Nothing is sent anywhere and Gemini is not used.
import type { Item, PrintPage, RawPage } from './print.ts';
import { alphabet, decode, findPhotos, fromRecogniser, isScrambled, linesToItems, readGlyphs, restoreRupees, rupeeCodes, rupeeLook, settle, splitJoined, toRuns, unsettled, vote, voteRow, type Glyph, type SeenLine, type Votes } from './print-ocr.ts';
import { toPage } from './print.ts';

/* eslint-disable @typescript-eslint/no-explicit-any */
/** scrambled: letters are there but their codes are nonsense. picture: no letters at all. */
export type Kind = 'scrambled' | 'picture';
export const kindOf = (glyphs: Glyph[]): Kind => (isScrambled(glyphs) ? 'scrambled' : 'picture');

const AT = '/pdf/ocr';
async function startReader() {
  const T = await import('tesseract.js');
  const make = (T as any).createWorker ?? (T as any).default.createWorker;
  const worker = await make('eng', 1, { workerPath: `${AT}/worker.min.js`, corePath: AT, langPath: AT, workerBlobURL: false, cacheMethod: 'none' });
  await worker.setParameters({ tessedit_pageseg_mode: '3' });
  return worker;
}
/** How many pages can be read side by side. Phones and tablets have little memory, so they do one. */
export function readersFor(pages: number): number {
  const cores = navigator.hardwareConcurrency || 2, touch = matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches;
  return Math.max(1, Math.min(pages, touch ? 1 : cores >= 12 ? 4 : cores >= 8 ? 3 : cores >= 4 ? 2 : 1));
}

const settled = (runs: ReturnType<typeof toRuns>, lines: SeenLine[], votes: Votes) => { const letters = alphabet(votes); settle(runs, lines, letters); return letters; };
export type Scan = { raw: Omit<RawPage, 'items'>; items?: Item[]; lines: SeenLine[]; kind: Kind };
const blank = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = Math.round(w); c.height = Math.round(h); return c; };

/** Reads one small piece of the page again, enlarged, with a white edge around it. */
async function closeUp(worker: any, from: HTMLCanvasElement, x: number, y: number, w: number, h: number, tall: number) {
  const zoom = Math.min(4, Math.max(0.3, tall / h)), pad = 12, c = blank(Math.max(8, w * zoom) + pad * 2, Math.max(8, h * zoom) + pad * 2), ctx = c.getContext('2d')!;
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(from, x, y, w, h, pad, pad, w * zoom, h * zoom);
  const { data } = await worker.recognize(c, {}, { blocks: true, text: true });
  c.width = c.height = 0;
  return { data, zoom, pad };
}

export class PageReader {
  private ready: Promise<any>[] = [];
  private closed = false;
  /** One worker, started the first time it is needed. */
  private worker(n: number) { return (this.ready[n] ??= startReader()); }
  async close() { this.closed = true; const all = this.ready; this.ready = []; await Promise.all(all.map((w) => w.then((x) => x.terminate()).catch(() => {}))); }

  /** Draws a page and recognises its words. "part" reads only the top of the page. */
  async read(page: any, OPS: Record<string, number>, n = 0, part = 1): Promise<Scan> {
    const view = page.getViewport({ scale: 1 }), glyphs = await readGlyphs(page, OPS), kind = kindOf(glyphs);
    // Letters need about 20 dots of height. Bigger is slower, and phones refuse very large pictures.
    const scale = Math.min(kind === 'scrambled' ? 3000 / view.width : 2400 / view.width, Math.sqrt(16e6 / (view.width * view.height)));
    const sized = page.getViewport({ scale }), canvas = blank(sized.width, sized.height * part), small = blank(700, (700 * view.height * part) / view.width);
    try {
      await page.render({ canvas, viewport: sized }).promise;
      const worker = await this.worker(n);
      if (this.closed) throw new Error('stopped');
      const seen = await worker.recognize(canvas, {}, { blocks: true, text: false });
      const lines = fromRecogniser(seen.data.blocks, canvas.width / view.width);
      const sctx = small.getContext('2d', { willReadFrequently: true })!; sctx.imageSmoothingQuality = 'high'; sctx.drawImage(canvas, 0, 0, small.width, small.height);
      const px = sctx.getImageData(0, 0, small.width, small.height).data;
      const raw = { n: page.pageNumber, w: view.width, h: view.height };
      if (kind === 'scrambled') {
        // Every page of these files carries its own fonts, so each page is solved on its own.
        const runs = toRuns(glyphs), votes: Votes = new Map();
        vote(runs, lines, votes);
        const again = unsettled(runs, settled(runs, lines, votes)), k = canvas.width / view.width;
        if (again.length && part === 1) {
          await worker.setParameters({ tessedit_pageseg_mode: '7' });
          for (const b of again) {
            const { data, zoom, pad } = await closeUp(worker, canvas, b.x * k, b.y * k, b.w * k, b.h * k, 60);
            const extra = fromRecogniser(data.blocks, k * zoom);
            for (const l of extra) for (const w of l.words) { w.x += b.x - pad / (k * zoom); w.y += b.y - pad / (k * zoom); }
            voteRow(b.row, String(data.text ?? ''), data.confidence, votes); vote(runs, extra, votes); lines.push(...extra);
          }
          await worker.setParameters({ tessedit_pageseg_mode: '3' });
        }
        const letters = settled(runs, lines, votes); const pic = part === 1 ? { px: canvas.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, canvas.width, canvas.height).data, W: canvas.width, H: canvas.height, channels: 4 as const } : null;
        rupeeCodes(runs, votes, letters, pic ? (g) => rupeeLook(pic, view.width, g) : undefined);
        const photos = findPhotos(px, small.width, small.height, 4, view.width, runs.map((r) => ({ x: r.x, y: r.y - r.size, w: r.right - r.x, h: r.size * 1.3 })));
        return { kind, lines, items: decode(runs, letters, lines), raw: { ...raw, photos } };
      }
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
      await worker.setParameters({ tessedit_pageseg_mode: '7' });
      await restoreRupees(lines, { px: ctx.getImageData(0, 0, canvas.width, canvas.height).data, W: canvas.width, H: canvas.height, channels: 4 }, view.width, async (b) => { const { data } = await closeUp(worker, canvas, b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0, 60); return { s: String(data.text ?? '').trim(), conf: data.confidence }; });
      await worker.setParameters({ tessedit_pageseg_mode: '3' });
      return { kind, lines, raw: { ...raw, photos: findPhotos(px, small.width, small.height, 4, view.width, lines.flatMap((l) => l.words.filter((w) => w.conf > 50))) } };
    } finally { canvas.width = canvas.height = small.width = small.height = 0; page.cleanup(); }
  }
}
/** Turns the pages that were read into the same shape as pages with ordinary text. */
export function finish(scans: Scan[]): PrintPage[] {
  splitJoined(scans.filter((s) => s.kind === 'picture').map((s) => s.lines));
  return scans.map((s) => ({ ...toPage({ ...s.raw, items: s.items ?? linesToItems(s.lines) }), ...(s.kind === 'picture' ? { seen: true } : {}) }));
}
