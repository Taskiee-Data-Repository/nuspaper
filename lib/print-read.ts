// Reads one PDF page: its text with positions, and where its photos are. Works in the browser and in tests.
import type { Box, Item, RawPage } from './print.ts';

type M = [number, number, number, number, number, number];
const mul = (a: number[], b: number[]): M => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];

/* eslint-disable @typescript-eslint/no-explicit-any */
export async function readPdfPage(page: any, OPS: Record<string, number>): Promise<RawPage> {
  const view = page.getViewport({ scale: 1 });
  const ops = await page.getOperatorList();
  const content = await page.getTextContent({ disableNormalization: false });
  const bold = new Map<string, boolean>();
  const isBold = (font: string) => {
    if (!bold.has(font)) { let name = ''; try { name = page.commonObjs.get(font)?.name ?? ''; } catch { /* not loaded */ } bold.set(font, /bold|black|heavy|semibold|demi/i.test(name)); }
    return bold.get(font)!;
  };
  const items: Item[] = [];
  for (const t of content.items) {
    if (!('str' in t) || !t.str.trim()) continue;
    const m = mul(view.transform, t.transform);
    if (Math.abs(m[1]) > 0.15 * Math.abs(m[0]) || m[0] <= 0) continue; // sideways text
    items.push({ s: t.str, x: m[4], y: m[5], w: t.width * view.scale, size: Math.hypot(m[2], m[3]), bold: isBold(t.fontName) });
  }
  const photos: Box[] = [];
  const stack: M[] = [];
  let at = view.transform as M;
  ops.fnArray.forEach((fn: number, i: number) => {
    const a = ops.argsArray[i];
    if (fn === OPS.save) stack.push(at);
    else if (fn === OPS.restore) at = stack.pop() ?? at;
    else if (fn === OPS.transform) at = mul(at, a);
    else if (fn === OPS.paintFormXObjectBegin) { stack.push(at); if (a?.[0]) at = mul(at, a[0]); } else if (fn === OPS.paintFormXObjectEnd) at = stack.pop() ?? at;
    else if (fn === OPS.paintImageXObject || fn === OPS.paintInlineImageXObject) {
      const xs = [at[4], at[4] + at[0], at[4] + at[2], at[4] + at[0] + at[2]], ys = [at[5], at[5] + at[1], at[5] + at[3], at[5] + at[1] + at[3]];
      const x = Math.max(0, Math.min(...xs)), y = Math.max(0, Math.min(...ys));
      const box = { x, y, w: Math.min(view.width, Math.max(...xs)) - x, h: Math.min(view.height, Math.max(...ys)) - y };
      // Some files store one photo as many thin strips.
      const strip = photos.find((p) => Math.abs(p.x - box.x) < 2 && Math.abs(p.w - box.w) < 2 && Math.abs(p.y + p.h - box.y) < 2);
      if (strip) strip.h = box.y + box.h - strip.y; else if (box.w > 0 && box.h > 0) photos.push(box);
    }
  });
  return { n: page.pageNumber, w: view.width, h: view.height, items, photos };
}
