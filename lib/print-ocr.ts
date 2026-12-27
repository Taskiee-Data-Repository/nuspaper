// Reads newspaper pages whose text cannot be copied. Two cases:
// 1. The page is a picture: the recognised lines are used as they are.
// 2. The text is there but its letter codes are scrambled. Within one font a code always means the same letter,
//    so every place it appears votes on that letter, and the real text is decoded exactly, with its own positions.
import type { Box, Item } from './print.ts';
import { RUPEE } from './rupee.ts';

export type Word = { s: string; x: number; y: number; w: number; h: number; conf: number };
export type SeenLine = { words: Word[]; base: number; size: number };
export type Glyph = { font: string; code: number; x: number; y: number; w: number; size: number; bold: boolean; known: string };
type M = number[];
const mul = (a: M, b: M): M => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
const LOST = /[\uFFFD\uE000-\uF8FF\u0000-\u001F]/;

/* eslint-disable @typescript-eslint/no-explicit-any */
/** Every printed letter with its code and place, whether or not the code can be read. */
export async function readGlyphs(page: any, OPS: Record<string, number>): Promise<Glyph[]> {
  const ops = await page.getOperatorList();
  const out: Glyph[] = [];
  const stack: any[] = [];
  let s = { ctm: page.getViewport({ scale: 1 }).transform as M, font: '', name: '', size: 0, tc: 0, tw: 0, th: 1, tl: 0, rise: 0 };
  let tm: M = [1, 0, 0, 1, 0, 0], line: M = tm;
  const move = (x: number, y: number) => { line = mul(line, [1, 0, 0, 1, x, y]); tm = line; };
  ops.fnArray.forEach((fn: number, i: number) => {
    const a = ops.argsArray[i];
    switch (fn) {
      case OPS.save: stack.push({ ...s }); break;
      case OPS.restore: s = stack.pop() ?? s; break;
      case OPS.transform: s.ctm = mul(s.ctm, a); break;
      case OPS.paintFormXObjectBegin: stack.push({ ...s }); if (a?.[0]) s.ctm = mul(s.ctm, a[0]); break;
      case OPS.paintFormXObjectEnd: s = stack.pop() ?? s; break;
      case OPS.beginText: tm = line = [1, 0, 0, 1, 0, 0]; break;
      case OPS.setCharSpacing: s.tc = a[0]; break;
      case OPS.setWordSpacing: s.tw = a[0]; break;
      case OPS.setHScale: s.th = a[0] / 100; break;
      case OPS.setLeading: s.tl = -a[0]; break;
      case OPS.setTextRise: s.rise = a[0]; break;
      case OPS.setFont: { s.font = a[0]; s.size = a[1]; try { s.name = page.commonObjs.get(a[0])?.name ?? a[0]; } catch { s.name = a[0]; } break; }
      case OPS.moveText: move(a[0], a[1]); break;
      case OPS.setLeadingMoveText: s.tl = a[1]; move(a[0], a[1]); break;
      case OPS.setTextMatrix: tm = line = [...(a.length === 1 ? a[0] : a)]; break;
      case OPS.nextLine: move(0, s.tl); break;
      case OPS.showText: for (const g of a[0]) {
        if (typeof g === 'number') { tm = mul(tm, [1, 0, 0, 1, (-g / 1000) * s.size * s.th, 0]); continue; }
        if (!g) continue;
        const wide = (g.width / 1000) * s.size, m = mul(s.ctm, mul(tm, [s.size * s.th, 0, 0, s.size, 0, s.rise]));
        const code = g.originalCharCode ?? g.fontChar?.codePointAt(0) ?? 0;
        if (Math.abs(m[1]) < 0.15 * Math.abs(m[0]) && m[0] > 0) out.push({ font: s.name, code, x: m[4], y: m[5], w: (wide / (s.size || 1)) * m[0], size: Math.hypot(m[2], m[3]), bold: /bold|black|heavy|demi/i.test(s.name), known: g.unicode && !LOST.test(g.unicode) ? g.unicode : '' });
        tm = mul(tm, [1, 0, 0, 1, (wide + s.tc + (g.isSpace ? s.tw : 0)) * s.th, 0]);
      } break;
    }
  });
  return out;
}
/** True when there is a lot of text on the page but its letters come out as nonsense. */
export const isScrambled = (g: Glyph[]) => { const ink = g.filter((x) => x.known.trim() || !x.known); return ink.length > 300 && ink.filter((x) => !x.known).length > ink.length * 0.4; };

type Run = { g: Glyph[]; x: number; y: number; right: number; size: number };
/** Splits a page's letters into words. Lines can be set very tight, so a space is judged against the usual gap on its own line. */
export function toRuns(glyphs: Glyph[]): Run[] {
  const rows: Glyph[][] = [];
  for (const g of glyphs) {
    const last = rows.at(-1)?.at(-1);
    const gap = last ? g.x - last.x - last.w : 0;
    if (!last || Math.abs(g.y - last.y) > 0.12 * g.size || Math.abs(g.size - last.size) > 0.08 * g.size || gap > 1.2 * g.size || gap < -0.35 * g.size) rows.push([g]); else rows.at(-1)!.push(g);
  }
  return rows.flatMap((row) => {
    const gaps = row.slice(1).map((g, i) => (g.x - row[i].x - row[i].w) / g.size);
    const usual = [...gaps].sort((a, b) => a - b)[Math.floor(gaps.length * 0.4)] ?? 0;
    const out: Run[] = [];
    let r: Run | null = null;
    row.forEach((g, i) => {
      if (g.known && !g.known.trim()) { r = null; return; }
      if (!r || gaps[i - 1] > Math.max(0.035, usual + 0.06)) { r = { g: [], x: g.x, y: g.y, right: g.x, size: g.size }; out.push(r); }
      r.g.push(g); r.right = Math.max(r.right, g.x + g.w);
    });
    return out;
  });
}

const key = (g: Glyph) => `${g.font}|${g.code}`;
export type Votes = Map<string, Map<string, number>>;
const TIDY: Record<string, string> = { '‘': '’', '`': '’', "'": '’', '”': '"', '“': '"', '—': '–', '-': '-' };
/** Matches the decoded words against the recognised ones and counts which letter each code stands for. */
export function vote(runs: Run[], lines: SeenLine[], votes: Votes) {
  const grid = new Map<string, Word[]>();
  const cell = 60;
  for (const l of lines) for (const w of l.words) if (w.conf >= 55) { const k = `${Math.floor((w.x + w.w / 2) / cell)},${Math.floor((w.y + w.h / 2) / cell)}`; grid.set(k, [...(grid.get(k) ?? []), w]); }
  const near = (r: Run) => {
    const cx = (r.x + r.right) / 2, cy = r.y - r.size * 0.3;
    let best: Word | null = null, score = 0;
    for (let i = -2; i <= 2; i++) for (let j = -1; j <= 1; j++) for (const w of grid.get(`${Math.floor(cx / cell) + i},${Math.floor(cy / cell) + j}`) ?? []) {
      if (cy < w.y - r.size * 0.2 || cy > w.y + w.h + r.size * 0.2) continue;
      const over = Math.min(r.right, w.x + w.w) - Math.max(r.x, w.x), all = Math.max(r.right, w.x + w.w) - Math.min(r.x, w.x);
      if (over / all > score) { score = over / all; best = w; }
    }
    return score > 0.8 ? best : null;
  };
  const add = (g: Glyph, s: string, n: number) => { const m = votes.get(key(g)) ?? new Map<string, number>(); m.set(s, (m.get(s) ?? 0) + n); votes.set(key(g), m); };
  const pairs = runs.flatMap((r) => { const w = near(r); return w ? [{ r, s: [...w.s], n: w.conf / 100 }] : []; });
  for (const { r, s, n } of pairs) if (s.length === r.g.length) r.g.forEach((g, i) => add(g, s[i], n));
  // One shape can hold two or three letters, such as fi. It is what is left over when its neighbours are known.
  const sure = alphabet(votes, 2);
  for (const { r, s, n } of pairs) {
    if (s.length <= r.g.length || s.length > r.g.length + 3) continue;
    const text = s.join('');
    r.g.forEach((g, i) => {
      const a = r.g.slice(0, i).map((x) => x.known || sure.get(key(x)) || '\0').join(''), b = r.g.slice(i + 1).map((x) => x.known || sure.get(key(x)) || '\0').join('');
      const mid = text.slice(a.length, text.length - b.length);
      if (text.startsWith(a) && text.endsWith(b) && /^(ff?[il]|ff|ft|tt|Th|ti|ct|st)$/.test(mid)) add(g, mid, n * 2);
    });
  }
}
/** The winning letter for each code. */
export function alphabet(votes: Votes, least = 0.5): Map<string, string> {
  const out = new Map<string, string>();
  for (const [k, m] of votes) { const top = [...m].sort((a, b) => b[1] - a[1]); if (top[0][1] >= least) out.set(k, top[0][0]); }
  return out;
}

/** Settles rare letters from the recognised words: "□aishnaw" can only be the "Vaishnaw" read at that spot. */
export function settle(runs: Run[], lines: SeenLine[], letters: Map<string, string>) {
  const words = lines.flatMap((l) => l.words), said = [...new Set(words.filter((w) => w.conf >= 80).map((w) => w.s.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, '')))];
  const add = new Map<string, Map<string, number>>();
  for (const r of runs) {
    const s = r.g.map((g) => g.known || letters.get(key(g)) || '□'), holes = s.filter((c) => c === '□').length;
    if (!holes || holes > 2 || s.length - holes < 2) continue;
    const re = new RegExp(s.map((c) => (c === '□' ? '(\\S)' : c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/[’'‘]/g, '[’\'‘]'))).join(''), 'u'), cy = r.y - r.size * 0.3;
    let m = words.filter((k) => cy > k.y - 2 && cy < k.y + k.h + 2 && Math.min(r.right, k.x + k.w) > Math.max(r.x, k.x)).map((k) => k.s.match(re)).find(Boolean), n = 2;
    // Otherwise a longer word used elsewhere on the page, if only one fits.
    if (!m && holes === 1 && s.length >= 6 && s.every((c) => c === '□' || /\p{L}/u.test(c))) { const fit = said.map((w) => (w.length === s.length ? w.match(re) : null)).filter((x) => x && /\p{L}/u.test(x[1])); if (fit.length === 1) { m = fit[0]; n = 1; } }
    if (!m) continue;
    let i = 1; r.g.forEach((g, at) => { if (s[at] !== '□') return; const v = add.get(key(g)) ?? new Map<string, number>(); v.set(m[i], (v.get(m[i]) ?? 0) + n); i++; add.set(key(g), v); });
  }
  for (const [k, v] of add) letters.set(k, [...v].sort((a, b) => b[1] - a[1])[0][0]);
}

/** Lays a whole line, read from close up, over its printed letters. Spaces are ignored, because they are often read wrongly. */
export function voteRow(row: Run[], text: string, conf: number, votes: Votes) {
  const s = [...text.replace(/\s+/g, '')], g = [...row].sort((a, b) => a.x - b.x).flatMap((r) => r.g), sure = alphabet(votes);
  if (s.length !== g.length || !s.length) return;
  const known = g.map((x) => x.known || sure.get(key(x)) || ''), told = known.filter(Boolean).length, same = known.filter((k, i) => k && k === s[i]).length;
  if (told >= 2 ? same / told < 0.7 : conf < 75) return;
  g.forEach((x, i) => { if (known[i]) return; const m = votes.get(key(x)) ?? new Map<string, number>(); m.set(s[i], (m.get(s[i]) ?? 0) + 1); votes.set(key(x), m); });
}

/** Lines that still hold a letter no vote has settled, so they can be read again from close up. */
export function unsettled(runs: Run[], letters: Map<string, string>, most = 30): (Box & { row: Run[] })[] {
  const out: (Box & { row: Run[] })[] = [];
  const known = (g: Glyph) => !!(g.known || letters.get(key(g)));
  const need = new Map<string, number>();
  for (const r of runs) {
    const missing = r.g.filter((g) => !known(g));
    if (!missing.length || r.g.length < 2 || missing.every((g) => (need.get(key(g)) ?? 0) >= 2)) continue;
    missing.forEach((g) => need.set(key(g), (need.get(key(g)) ?? 0) + 1));
    const row = runs.filter((o) => Math.abs(o.y - r.y) < 0.15 * r.size && Math.abs(o.size - r.size) < 0.1 * r.size && o.right > r.x - 8 * r.size && o.x < r.right + 8 * r.size);
    const x = Math.min(...row.map((o) => o.x)), right = Math.max(...row.map((o) => o.right));
    out.push({ x: x - r.size * 0.15, y: r.y - r.size * 0.95, w: right - x + r.size * 0.3, h: r.size * 1.3, row });
    if (out.length >= most) break;
  }
  return out;
}

/** "ABCDEF+FEPensum-Bold-OV-X" and "FEPensum-Regular" are one family. */
const family = (f: string) => f.replace(/^[A-Z]{6}\+/, '').split('-')[0];
/** Decoded words as text pieces. A letter no vote could settle is taken from the recognised word, or shown as □ so it is never lost without a trace. */
export function decode(runs: Run[], letters: Map<string, string>, lines: SeenLine[]): Item[] {
  const words = lines.flatMap((l) => l.words);
  return runs.map((r) => {
    let s = r.g.map((g) => g.known || letters.get(key(g)) || '□').join('');
    if (s.includes('□')) { const cy = r.y - r.size * 0.3; const w = words.find((k) => cy > k.y && cy < k.y + k.h && Math.min(r.right, k.x + k.w) - Math.max(r.x, k.x) > 0.8 * Math.max(k.w, r.right - r.x)); if (w && w.conf > 50) s = w.s; else if (!/[\p{L}\p{N}]/u.test(s)) s = ''; }
    return { s: s && `${s} `, x: r.x, y: r.y, w: r.right - r.x, size: r.size, bold: r.g[0].bold, face: family(r.g[0].font) };
  }).filter((i) => i.s);
}

/** A page that is only a picture: the recognised lines, with noise from photos left out. */
export function linesToItems(lines: SeenLine[]): Item[] {
  const by = new Map<number, number>();
  for (const l of lines) { const k = Math.round(l.size * 4) / 4; by.set(k, (by.get(k) ?? 0) + l.words.reduce((n, w) => n + w.s.length, 0)); }
  const body = [...by].sort((x, y) => y[1] - x[1])[0]?.[0] ?? 6;
  return lines.flatMap((l) => {
    const words = l.words.filter((w) => w.s && !/^[|_~=©®¢«\\/]+$/.test(w.s) && ((w.conf >= 30 && /[\p{L}\p{N}₹$%&]/u.test(w.s)) || w.conf >= 60));
    const letters = words.reduce((n, w) => n + w.s.length, 0);
    if (!words.length || words.reduce((n, w) => n + w.conf * w.s.length, 0) / letters < 52 || l.size < 3) return [];
    // Measured heights wobble a little, so near-body lines are treated as body. They also run a bit under the real type size.
    const size = (Math.abs(l.size - body) < body * 0.22 ? body : l.size) * 1.2;
    const parts: Word[][] = [[words[0]]];
    for (let i = 1; i < words.length; i++) { const last = words[i - 1]; if (words[i].x - last.x - last.w > size * 1.25) parts.push([]); parts.at(-1)!.push(words[i]); }
    return parts.map((p) => { const end = p.at(-1)!; return { s: p.map((w) => w.s.replace(/^\||\|$/g, '')).join(' '), x: p[0].x, y: l.base, w: end.x + end.w - p[0].x, size }; });
  });
}

/**
 * Finds photos that are part of the page's background picture. Works on a small copy of the page:
 * solid, many-coloured areas that no text covers are photos; flat tinted panels are not.
 */
export function findPhotos(px: Uint8ClampedArray | Uint8Array, W: number, H: number, channels: 3 | 4, pageW: number, text: Box[]): Box[] {
  const s = W / pageW, covered = new Uint8Array(W * H), on = new Uint8Array(W * H);
  for (const t of text) for (let y = Math.max(0, Math.floor((t.y - 1) * s)); y < Math.min(H, Math.ceil((t.y + t.h + 1) * s)); y++) covered.fill(1, y * W + Math.max(0, Math.floor((t.x - 1) * s)), y * W + Math.min(W, Math.ceil((t.x + t.w + 1) * s)));
  const at = (i: number) => [px[i * channels], px[i * channels + 1], px[i * channels + 2]];
  // A pixel counts when its surroundings change in brightness, or it is mid-toned, as skin, sky and objects are.
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const i = y * W + x; if (covered[i]) continue;
    const [r, g, b] = at(i), l = (r * 3 + g * 6 + b) / 10; if (l > 238) continue;
    let d = 0; for (const j of [i - 1, i + 1, i - W, i + W]) { const [r2, g2, b2] = at(j); d = Math.max(d, Math.abs(r - r2) + Math.abs(g - g2) + Math.abs(b - b2)); }
    if (d > 9) on[i] = 1;
  }
  const cell = Math.max(3, Math.round(W / 130)), cw = Math.floor(W / cell), ch = Math.floor(H / cell), hot = new Uint8Array(cw * ch);
  for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) { let n = 0; for (let j = 0; j < cell; j++) for (let i = 0; i < cell; i++) n += on[(y * cell + j) * W + x * cell + i]; if (n > cell * cell * 0.34) hot[y * cw + x] = 1; }
  const seen = new Uint8Array(cw * ch), out: Box[] = [];
  for (let k = 0; k < cw * ch; k++) {
    if (!hot[k] || seen[k]) continue;
    const list = [k]; seen[k] = 1; let x0 = cw, x1 = 0, y0 = ch, y1 = 0;
    for (let q = 0; q < list.length; q++) { const c = list[q], x = c % cw, y = (c / cw) | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const X = x + dx, Y = y + dy, m = Y * cw + X; if (X >= 0 && Y >= 0 && X < cw && Y < ch && hot[m] && !seen[m]) { seen[m] = 1; list.push(m); } } }
    const w = x1 - x0 + 1, h = y1 - y0 + 1;
    if (w < cw * 0.09 || h < ch * 0.035 || list.length < w * h * 0.5) continue;
    const colours = new Set<number>(); for (const c of list) { const i = (((c / cw) | 0) * cell + (cell >> 1)) * W + (c % cw) * cell + (cell >> 1); const [r, g, b] = at(i); colours.add((r >> 5) * 64 + (g >> 5) * 8 + (b >> 5)); }
    if (colours.size < 18) continue;
    out.push({ x: (x0 * cell) / s, y: (y0 * cell) / s, w: (w * cell) / s, h: (h * cell) / s });
  }
  return out;
}

// ---------------------------------------------------------------- the rupee sign
// The recogniser does not know ₹. It drops it or reads a digit, which would turn ₹862 crore into 2862 crore.
export type Picture = { px: Uint8ClampedArray | Uint8Array; W: number; H: number; channels: 1 | 3 | 4 };
type Mark = { x0: number; x1: number; y0: number; y1: number };
/** How likely one printed mark is a ₹: its shape on a 12 by 18 grid, through a very small network. */
function rupeeScore(ink: Uint8Array, w: number, m: Mark): number {
  const mw = m.x1 - m.x0 + 1, mh = m.y1 - m.y0 + 1;
  if (mh < 9 || mw / mh < 0.35 || mw / mh > 1.1) return 0;
  const sum = new Float64Array((mw + 1) * (mh + 1)), at = (y: number, x: number) => sum[y * (mw + 1) + x];
  for (let y = 0; y < mh; y++) for (let x = 0; x < mw; x++) sum[(y + 1) * (mw + 1) + x + 1] = ink[(m.y0 + y) * w + m.x0 + x] + at(y, x + 1) + at(y + 1, x) - at(y, x);
  const area = (y: number, x: number) => { const y0 = Math.min(mh - 1, Math.floor(y)), x0 = Math.min(mw - 1, Math.floor(x)), fy = y - y0, fx = x - x0; return at(y0, x0) * (1 - fy) * (1 - fx) + at(y0 + 1, x0) * fy * (1 - fx) + at(y0, x0 + 1) * (1 - fy) * fx + at(y0 + 1, x0 + 1) * fy * fx; };
  const f: number[] = [], ch = mh / 18, cw = mw / 12;
  for (let i = 0; i < 18; i++) for (let j = 0; j < 12; j++) f.push((area((i + 1) * ch, (j + 1) * cw) - area(i * ch, (j + 1) * cw) - area((i + 1) * ch, j * cw) + area(i * ch, j * cw)) / (ch * cw));
  f.push(Math.min(2, mw / mh));
  return 1 / (1 + Math.exp(-(RUPEE.w1.reduce((n, row, k) => n + Math.tanh(row.reduce((t, v, i) => t + v * f[i], RUPEE.b1[k])) * RUPEE.w2[k], RUPEE.b2))));
}
const tight = (ink: Uint8Array, w: number, m: Mark): Mark => { let y0 = m.y1, y1 = m.y0; for (let y = m.y0; y <= m.y1; y++) for (let x = m.x0; x <= m.x1; x++) if (ink[y * w + x]) { y0 = Math.min(y0, y); y1 = Math.max(y1, y); } return { ...m, y0, y1 }; };
export type Closer = (box: Mark) => Promise<{ s: string; conf: number }>;
const digitsOf = (s: string) => (s.match(/\d[\d,.]*/)?.[0] ?? '').replace(/\D/g, '');
/**
 * Puts back rupee signs, by looking at the shape in front of every number. The number after the sign is then read once more
 * on its own, and the text changes only when that second reading agrees. Returns how many were put back.
 */
export async function restoreRupees(lines: SeenLine[], pic: Picture, pageW: number, closer: Closer): Promise<number> {
  const todo: { word: Word; prev?: Word; first: number; inside: boolean; money: boolean; box: Mark }[] = [];
  const s = pic.W / pageW, c = pic.channels;
  for (const l of lines) l.words.forEach((word, at) => {
    const first = word.s.search(/\d/);
    if (first < 0 || first > 6 || /[A-Za-z]-$/.test(word.s.slice(0, first)) || /\d%/.test(word.s) || /^(%|per\b)/i.test(l.words[at + 1]?.s ?? '')) return;
    const h = word.h * s, x0 = Math.max(0, Math.floor(word.x * s - 1.1 * h)), x1 = Math.min(pic.W, Math.ceil((word.x + word.w) * s + 2)), y0 = Math.max(0, Math.floor(word.y * s - 2)), y1 = Math.min(pic.H, Math.ceil((word.y + word.h) * s + 2));
    const w = x1 - x0, hh = y1 - y0; if (w < 6 || hh < 9) return;
    const g = new Uint8Array(w * hh); let lo = 255, hi = 0;
    for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) { const i = ((y0 + y) * pic.W + x0 + x) * c; const v = c === 1 ? pic.px[i] : (pic.px[i] * 3 + pic.px[i + 1] * 6 + pic.px[i + 2]) / 10; g[y * w + x] = v; lo = Math.min(lo, v); hi = Math.max(hi, v); }
    if (hi - lo < 60) return;
    // Dark letters on light, or light on dark.
    const mid = (lo + hi) / 2, dark = g.reduce((n, v) => n + (v < mid ? 1 : 0), 0) < g.length / 2;
    const ink = g.map((v) => ((dark ? v < mid + (hi - lo) * 0.08 : v > mid - (hi - lo) * 0.08) ? 1 : 0));
    const marks: Mark[] = []; let open: Mark | null = null;
    for (let x = 0; x < w; x++) {
      let a = -1, b = -1; for (let y = 0; y < hh; y++) if (ink[y * w + x]) { if (a < 0) a = y; b = y; }
      if (a < 0) { open = null; continue; }
      if (!open) { open = { x0: x, x1: x, y0: a, y1: b }; marks.push(open); } else { open.x1 = x; open.y0 = Math.min(open.y0, a); open.y1 = Math.max(open.y1, b); }
    }
    // In tight type the sign can touch the first digit. Try cutting it free where the ink is thinnest.
    if (!/\b(19|20)\d\d\b/.test(word.s)) for (let k = 0; k < marks.length; k++) {
      const m = marks[k], mh = m.y1 - m.y0 + 1, mw = m.x1 - m.x0 + 1;
      if (mh < 9 || mw / mh < 0.8 || mw / mh > 2.6) continue;
      let best = 0, cutAt = 0;
      for (let x = Math.round(m.x0 + mh * 0.38); x < Math.min(m.x1 - 3, m.x0 + mh * 0.95); x++) { const v = rupeeScore(ink, w, tight(ink, w, { ...m, x1: x })); if (v > best) { best = v; cutAt = x; } }
      if (best >= 0.95) marks.splice(k++, 1, tight(ink, w, { ...m, x1: cutAt }), tight(ink, w, { ...m, x0: cutAt + 1 }));
    }
    const from = word.x * s - x0;
    // Years and ages are never money. A one or two digit amount needs a unit after it, or a very clear sign.
    const said = word.s.slice(first), unit = /^(lakh|lac|crore|cr\b|million|mn\b|billion|bn\b|trillion|tn\b|thousand|a (kilo|kg|litre|share|month|year|day|piece|plate|night)|per\b|each\b|only\b|[LK]\b)/i.test(`${said.replace(/^[\d.,]+/, '')}${l.words[at + 1]?.s ?? ''} ${l.words[at + 2]?.s ?? ''}`);
    if (!unit && (/^\d?(19|20)\d\d(?![\d,])/.test(said) || /^\d+-?(year|day|month|week|hour)/i.test(said))) return;
    const least = unit || /\d{3}|\d[.,]\d/.test(said) ? 0.9 : 0.985;
    marks.some((m, k) => {
      const next = marks[k + 1];
      if (!next || next.x0 - m.x1 > 0.55 * h || rupeeScore(ink, w, m) < least) return false;
      const inside = (m.x0 + m.x1) / 2 > from - 1, grouped = /^\d{1,3}(,\d{2,3})+/.test(said) || /\d,\d{3}\b/.test(said);
      const lead = /^(rs|for|at|to|cost|costs|worth|around|about|pay|paid|over|under|below|above|from|than|price|priced|only|rice)\W?$/i.test(l.words[at - 1]?.s ?? '') || /[^\d\s([“"'‘]$/.test(word.s.slice(0, first));
      if (/^[\d.,]+-\p{L}/u.test(said) || !(unit || grouped || (digitsOf(said).length >= 3 && (lead || !inside)))) return true;
      todo.push({ word, prev: l.words[at - 1], first, inside, money: unit || grouped, box: { x0: x0 + next.x0 - 1, x1, y0, y1 } });
      return true;
    });
  });
  let found = 0;
  for (const t of todo) {
    const again = await closer(t.box), now = digitsOf(again.s), rest = t.word.s.slice(t.first), was = digitsOf(rest);
    if (!now || again.conf < 60 || /₹/.test(t.word.s)) continue;
    let before = t.word.s.slice(0, t.first);
    if (now === was) { if (/[^\p{L}\s([“"'‘–—-]$/u.test(before)) before = before.slice(0, -1); t.word.s = `${before}₹${rest}`; if (t.prev && /^[^\p{L}\p{N}]$/u.test(t.prev.s)) t.prev.s = ''; } else if (t.inside && t.money && was.length > 1 && now === was.slice(1)) t.word.s = `${before}₹${rest.slice(1).replace(/^,/, '')}`; else continue;
    found++;
  }
  return found;
}
/** How much one printed letter looks like a ₹, from the picture of the page. */
export function rupeeLook(pic: Picture, pageW: number, g: Glyph): number {
  const s = pic.W / pageW, c = pic.channels, x0 = Math.max(0, Math.floor(g.x * s)), x1 = Math.min(pic.W, Math.ceil((g.x + g.w) * s)), y0 = Math.max(0, Math.floor((g.y - g.size * 0.95) * s)), y1 = Math.min(pic.H, Math.ceil((g.y + g.size * 0.2) * s));
  const w = x1 - x0, h = y1 - y0; if (w < 6 || h < 9) return 0;
  const v = new Uint8Array(w * h); let lo = 255, hi = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = ((y0 + y) * pic.W + x0 + x) * c, l = c === 1 ? pic.px[i] : (pic.px[i] * 3 + pic.px[i + 1] * 6 + pic.px[i + 2]) / 10; v[y * w + x] = l; lo = Math.min(lo, l); hi = Math.max(hi, l); }
  if (hi - lo < 60) return 0;
  const mid = (lo + hi) / 2, dark = v.reduce((n, l) => n + (l < mid ? 1 : 0), 0) < v.length * 0.6, ink = v.map((l) => ((dark ? l < mid : l > mid) ? 1 : 0));
  let a = w, b = -1; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (ink[y * w + x]) { a = Math.min(a, x); b = Math.max(b, x); }
  return b < 0 ? 0 : rupeeScore(ink, w, tight(ink, w, { x0: a, x1: b, y0: 0, y1: h - 1 }));
}
/** For decoded pages: a code that only ever stands right before a number, and that the votes do not settle, is ₹. */
export function rupeeCodes(runs: Run[], votes: Votes, letters: Map<string, string>, look?: (g: Glyph) => number) {
  const seen = new Map<string, Glyph[]>();
  const use = new Map<string, { n: number; lead: number; font: string }>();
  for (const r of runs) { const number = r.g.some((g) => /\d/.test(letters.get(key(g)) ?? '')); r.g.forEach((g, i) => {
    seen.set(key(g), [...(seen.get(key(g)) ?? []), g].slice(0, 5));
    const e = use.get(key(g)) ?? { n: 0, lead: 0, font: g.font }; e.n++;
    const prev = i ? letters.get(key(r.g[i - 1])) ?? '' : '', next = r.g[i + 1] ? letters.get(key(r.g[i + 1])) ?? (number ? '0' : '') : '';
    if ((!i || /^[(~–\-“"’:]$/.test(prev)) && /^\d$/.test(next)) e.lead++;
    use.set(key(g), e);
  }); }
  for (const [k, e] of use) {
    if (e.lead / e.n < 0.8) continue;
    // A sign used once or twice, in a headline, can be read as a digit. Its shape decides.
    if (look) { const all = seen.get(k)!.map(look); if (all.reduce((a, b) => a + b, 0) / all.length > 0.9) { letters.set(k, '₹'); continue; } }
    const m = votes.get(k), won = letters.get(k) ?? '', strength = (m?.get(won) ?? 0) / e.n;
    const twin = won && [...letters].some(([k2, s]) => k2 !== k && s === won && use.get(k2)?.font === e.font && (votes.get(k2)?.get(won) ?? 0) > (m?.get(won) ?? 0) * 1.5);
    if (/^[¥=%XxFRTZ?&@<{*§]$/.test(won) || (/^[£€\d]$/.test(won) && (twin || strength < 0.35)) || !won) letters.set(k, '₹');
  }
}

// ---------------------------------------------------------------- words read without their spaces
const LITTLE = new Set('a an the to of in is and as by for on it at be that with was his her who my are or from has have not but its their this which had were he she we you they into than'.split(' '));
/** Splits "agreedtopay" only when every part is a word this paper uses elsewhere and at least one is a small everyday word. */
export function splitJoined(pages: SeenLine[][]) {
  const seen = new Map<string, number>();
  const plain = (s: string) => s.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, '');
  for (const p of pages) for (const l of p) for (const w of l.words) if (w.conf >= 80) { const k = plain(w.s).toLowerCase(); if (/^[a-z]+$/.test(k)) seen.set(k, (seen.get(k) ?? 0) + 1); }
  const ok = (k: string, long: boolean) => LITTLE.has(k) || (k.length > 2 && (seen.get(k) ?? 0) >= (long && k.length > 3 ? 1 : 2));
  for (const p of pages) for (const l of p) for (const w of l.words) {
    const core = plain(w.s), low = core.toLowerCase();
    if (core.length < 8 || !/^[A-Za-z]+$/.test(core) || (seen.get(low) ?? 0) >= 2 || (w.conf >= 93 && core.length < 13)) continue;
    // Fewest parts wins.
    const best: (number[] | null)[] = Array(core.length + 1).fill(null); best[0] = [];
    for (let i = 1; i <= core.length; i++) for (let j = Math.max(0, i - 16); j < i; j++) { const b = best[j]; if (b && b.length < 7 && ok(low.slice(j, i), core.length > 12) && (!best[i] || b.length + 1 < best[i]!.length)) best[i] = [...b, i]; }
    const cuts = best[core.length];
    if (!cuts || cuts.length < 2) continue;
    const parts = cuts.map((c, i) => core.slice(i ? cuts[i - 1] : 0, c));
    if (parts.some((x) => LITTLE.has(x.toLowerCase())) && parts.filter((x) => x.length === 1).length <= 1) w.s = w.s.replace(core, parts.join(' '));
  }
}

/** The recogniser's answer, in page units. Type size is evened out within each paragraph. */
/* eslint-disable @typescript-eslint/no-explicit-any */
export function fromRecogniser(blocks: any[], scale: number): SeenLine[] {
  return (blocks ?? []).flatMap((b) => b.paragraphs.flatMap((p: any) => {
    const heights = p.lines.map((l: any) => l.rowAttributes?.rowHeight || l.bbox.y1 - l.bbox.y0).sort((x: number, y: number) => x - y);
    const size = heights[Math.floor(heights.length / 2)] / scale;
    return p.lines.map((l: any) => ({ size, base: (l.baseline.y0 + l.baseline.y1) / 2 / scale, words: l.words.map((w: any) => ({ s: w.text, conf: w.confidence, x: w.bbox.x0 / scale, y: w.bbox.y0 / scale, w: (w.bbox.x1 - w.bbox.x0) / scale, h: (w.bbox.y1 - w.bbox.y0) / scale })) }));
  }));
}
