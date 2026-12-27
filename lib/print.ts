// Turns the text of a printed newspaper page into articles. No AI here, and no words are changed:
// AI (or the fallback below) only says which numbered blocks belong together.
import type { Block } from './page.ts';

/** face is the type family, when the file names it. */
export type Item = { s: string; x: number; y: number; w: number; size: number; bold?: boolean; face?: string };
export type Box = { x: number; y: number; w: number; h: number };
export type RawPage = { n: number; w: number; h: number; items: Item[]; photos: Box[] };
export type Line = Box & { size: number; bold: boolean; s: string; base: number; face: string };
export type TextBlock = Box & { id: number; size: number; bold: boolean; lines: Line[]; words: number; boxed: boolean };
/** seen: the words were recognised from a picture, so they may hold small mistakes. */
export type PrintPage = { n: number; w: number; h: number; blocks: TextBlock[]; photos: (Box & { id: number })[]; body: number; seen?: boolean };

export const SECTIONS = [
  ['economy', 'Economy', 'economy'], ['business', 'Business', 'business'], ['markets', 'Markets', 'markets'], ['international', 'International', 'global'],
  ['government', 'Government', 'public'], ['technology', 'Technology', 'technology'], ['consumer', 'Consumer', 'economy'],
] as const;
export type SectionKey = (typeof SECTIONS)[number][0];
export type Part = { headline: number[]; deck: number[]; byline: number[]; body: number[]; captions: number[]; photo: number; graphic: number[]; section: SectionKey | 'other'; importance: number; continues_on: number; continued_from: number };
export type Arrangement = { articles: Part[]; not_news: number[] };
export type PrintArticle = { headline: string; deck: string; author: string; blocks: Block[]; words: number; page: number; section: SectionKey | 'other'; importance: number; photo: Box | null; caption: string; graphic: Box | null; continuesOn: number; continuedFrom: number; jump: string; also?: number };

const count = (s: string) => s.split(/\s+/).filter(Boolean).length;
const union = (b: Box[]): Box => { const x = Math.min(...b.map((i) => i.x)), y = Math.min(...b.map((i) => i.y)); return { x, y, w: Math.max(...b.map((i) => i.x + i.w)) - x, h: Math.max(...b.map((i) => i.y + i.h)) - y }; };

// ---------------------------------------------------------------- lines and blocks
export function toLines(items: Item[]): Line[] {
  const lines: (Line & { right: number })[] = [];
  for (const i of items.filter((t) => t.s.trim()).sort((a, b) => a.y - b.y || a.x - b.x)) {
    // Columns are only a few points apart, so a gap wider than a word space starts a new line.
    const gapMax = Math.max(0.32 * i.size, Math.min(0.9 * i.size, 8));
    const l = lines.findLast((k) => Math.abs(k.base - i.y) < 0.3 * Math.min(k.size, i.size) && i.size / k.size < 1.6 && k.size / i.size < 1.6 && i.x - k.right < gapMax && i.x - k.right > -0.6 * i.size);
    if (l) {
      const gap = i.x - l.right;
      l.s += (gap > 0.13 * i.size && !/\s$/.test(l.s) && !/^\s/.test(i.s) ? ' ' : '') + i.s;
      l.right = Math.max(l.right, i.x + i.w); l.w = l.right - l.x;
      if (i.size > l.size) { l.h += i.size - l.size; l.y -= i.size - l.size; l.size = i.size; }
    } else lines.push({ x: i.x, y: i.y - i.size * 0.8, w: i.w, h: i.size, size: i.size, bold: !!i.bold, face: i.face ?? '', s: i.s, base: i.y, right: i.x + i.w });
  }
  // Justified lines can have very wide word spaces. Pieces of a row are joined again unless a column begins between them:
  // a place where several nearby lines all start.
  const starts = lines.filter((l) => l.size < 16);
  const columnBetween = (from: number, to: number, l: Line) => starts.some((e) => e.x > from + 1 && e.x <= to + 1 && Math.abs(e.base - l.base) < 16 * l.size
    && starts.filter((k) => Math.abs(k.x - e.x) < 1.3 && k.w > 3.5 * k.size && Math.abs(k.base - l.base) < 16 * l.size).length >= 3);
  const joined: typeof lines = [];
  for (const l of lines.sort((a, b) => a.x - b.x)) {
    const left = l.size < 16 ? joined.findLast((k) => Math.abs(k.base - l.base) < 0.3 * l.size && Math.abs(k.size - l.size) < 0.12 * l.size && l.x > k.x && l.x - k.right < 5 * l.size && l.x - k.right > -0.6 * l.size) : undefined;
    if (left && !columnBetween(left.right, l.x, l)) { left.s += ` ${l.s}`; left.right = Math.max(left.right, l.right); left.w = left.right - left.x; } else joined.push(l);
  }
  return joined.map(({ right: _, ...l }) => ({ ...l, s: l.s.replace(/\s+/g, ' ').trim() }));
}

export function toPage(raw: RawPage): PrintPage {
  const lines = toLines(raw.items).sort((a, b) => a.base - b.base || a.x - b.x);
  const bySize = new Map<number, number>();
  for (const l of lines) { const k = Math.round(l.size * 2) / 2; bySize.set(k, (bySize.get(k) ?? 0) + l.s.length); }
  const body = [...bySize].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 9;

  const faces = new Map<string, number>();
  for (const l of lines) if (Math.abs(l.size - body) < body * 0.12) faces.set(l.face, (faces.get(l.face) ?? 0) + l.s.length);
  const main = [...faces].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';

  // A large first letter belongs to the paragraph beside it.
  for (const cap of lines.filter((l) => /^["“‘]?[A-Z]$/.test(l.s) && l.size > body * 1.8)) {
    const first = lines.filter((l) => l !== cap && l.size < body * 1.4 && l.x > cap.x && l.x - (cap.x + cap.w) < body * 1.5 && l.base > cap.y - body && l.base < cap.base + body * 0.5).sort((a, b) => a.base - b.base)[0];
    if (first) { first.s = cap.s + (/^[a-z’']/.test(first.s) || /^[A-Z]{2,}/.test(first.s) ? '' : ' ') + first.s; cap.s = ''; }
  }
  type Open = { lines: Line[]; x: number; right: number };
  const open: Open[] = [];
  for (const l of lines.filter((k) => k.s)) {
    let best: Open | null = null, near = Infinity;
    for (const b of open) {
      const last = b.lines.at(-1)!;
      const d = l.base - last.base;
      if (d < 0.5 * l.size || d > 1.6 * Math.max(l.size, last.size) || Math.abs(l.size - last.size) > 0.12 * Math.max(l.size, last.size)) continue;
      // A story often opens with a few words in bold or another face, so only whole later lines are held apart.
      if (l.size < body * 1.3 && (l.bold !== last.bold || l.face !== last.face) && !(b.lines.length <= 2 && l.face === main)) continue;
      const over = Math.min(l.x + l.w, b.right) - Math.max(l.x, b.x);
      if (over < 0.7 * Math.min(l.w, b.right - b.x)) continue;
      if (l.size < body * 1.3 && Math.abs(l.x - b.x) > 3.2 * l.size) continue;
      if (d < near) { near = d; best = b; }
    }
    if (best) { best.lines.push(l); best.x = Math.min(best.x, l.x); best.right = Math.max(best.right, l.x + l.w); } else open.push({ lines: [l], x: l.x, right: l.x + l.w });
  }
  const blocks = open.map((b) => ({ ...union(b.lines), id: 0, size: b.lines[0].size, bold: b.lines[0].bold, lines: b.lines, words: count(b.lines.map((l) => l.s).join(' ')), boxed: !!main && b.lines[0].size < body * 1.4 && b.lines.filter((l) => l.face !== main).length > b.lines.length * 0.6 }))
    .sort((a, b) => a.y - b.y || a.x - b.x).map((b, i) => ({ ...b, id: i + 1 }));
  const area = raw.w * raw.h;
  const photos = raw.photos.filter((p) => p.w * p.h > area * 0.004 && p.w > 50 && p.h > 40 && p.w * p.h < area * 0.7).map((p, i) => ({ ...p, id: i + 1 }));
  return { n: raw.n, w: raw.w, h: raw.h, blocks, photos, body };
}

/** Readable means real English text, not a scan or a page of drawings. */
export const isReadable = (p: PrintPage) => { const s = p.blocks.flatMap((b) => b.lines.map((l) => l.s)).join(' '); return count(s) >= 60 && (s.match(/[A-Za-z]/g)?.length ?? 0) / s.replace(/\s/g, '').length > 0.6 && /\b(the|of|and|to|in)\b/i.test(s); };
const SKIP_PAGE = /^(sports?|the sports page|entertainment|classifieds?|tenders?|public notices?|crossword|horoscope|matrimonials?|advertisement|advertorial)$/i;
export const isSkipped = (p: PrintPage) => p.blocks.some((b) => b.y < p.h * 0.09 && SKIP_PAGE.test(b.lines.map((l) => l.s).join(' ').trim()));

/** What the AI sees: where each block sits, how big its type is, and only its first and last words. */
export function describe(p: PrintPage, max = 22000): string {
  const sx = 1000 / p.w, sy = 1000 / p.h;
  const row = (b: TextBlock, a: number, z: number) => {
    const w = b.lines.map((l) => l.s).join(' ').split(/\s+/);
    const text = w.length <= a + z + 3 ? w.join(' ') : `${w.slice(0, a).join(' ')} … ${w.slice(-z).join(' ')}`;
    return `${b.id} | x${Math.round(b.x * sx)} y${Math.round(b.y * sy)} w${Math.round(b.w * sx)} h${Math.round(b.h * sy)} | ${b.size.toFixed(0)}pt${b.bold ? ' bold' : ''}${b.boxed ? ' box type' : ''} | ${b.words} words | ${text}`;
  };
  const photos = p.photos.map((f) => `P${f.id} | x${Math.round(f.x * sx)} y${Math.round(f.y * sy)} w${Math.round(f.w * sx)} h${Math.round(f.h * sy)}`);
  for (const [a, z, min] of [[14, 9, 1], [10, 6, 1], [8, 5, 2], [6, 4, 4]] as const) {
    const out = `Page ${p.n}. Body type is about ${p.body}pt.\nText blocks:\n${p.blocks.filter((b) => b.words >= min).map((b) => row(b, a, z)).join('\n')}\nPhotos:\n${photos.join('\n') || 'none'}`;
    if (out.length <= max || min === 4) return out.slice(0, max);
  }
  return '';
}

// ---------------------------------------------------------------- joining the printed words
const PREFIX = new Set('non long short high low mid multi self well year post half full cross year-on month first second third one two three four five six seven eight nine ten large small medium anti state centre world cost price debt risk tax duty record market export import'.split(' '));
/** Rejoins words that were split at the end of a printed line. */
export function joinLines(lines: string[], known: Set<string> = new Set()): string {
  let out = '';
  for (const raw of lines) {
    const l = raw.replace(/\u00ad/g, '-').trim();
    if (!l) continue;
    const m = out.match(/([\p{L}-]+)[-‐]$/u);
    if (m && /^\p{Ll}/u.test(l)) {
      const left = m[1].toLowerCase(), right = (l.match(/^[\p{L}]+/u)?.[0] ?? '').toLowerCase();
      const keep = known.has(`${left}-${right}`) ? true : known.has(left + right) ? false : PREFIX.has(left);
      out = (keep ? out : out.slice(0, -1)) + l;
    } else out += (out && !/[–—-]$/.test(out) ? ' ' : out && /\s[–—-]$/.test(out) ? ' ' : '') + l;
  }
  return out.replace(/\s+/g, ' ').replace(/ ([,.;:!?])(?=\s|$)/g, '$1').trim();
}
export function knownWords(pages: PrintPage[]): Set<string> {
  const out = new Set<string>();
  for (const p of pages) for (const b of p.blocks) for (const l of b.lines) { const w = l.s.toLowerCase().match(/\p{L}+(?:-\p{L}+)*/gu) ?? []; w.forEach((x, i) => { if (i < w.length - 1) out.add(x); }); }
  return out;
}

const ENDS = /[.!?:;”"’')\]]$/;
const leftOf = (b: TextBlock) => b.lines.map((l) => l.x).sort((x, y) => x - y)[Math.floor(b.lines.length * 0.3)];
const indents = (b: TextBlock, l: Line) => { const d = l.x - leftOf(b); return d > 0.6 * l.size && d < 3.2 * l.size; };
function paragraphs(b: TextBlock, known: Set<string>): string[] {
  const left = leftOf(b), right = b.x + b.w;
  const out: string[][] = [[]];
  b.lines.forEach((l, i) => {
    const prev = b.lines[i - 1];
    const indented = l.x - left > 0.6 * l.size && l.x - left < 3.2 * l.size;
    const wasIndented = prev && prev.x - left > 0.6 * l.size;
    const shortEnd = prev && ENDS.test(prev.s) && prev.x + prev.w < right - 0.14 * b.w;
    if (prev && ((indented && !wasIndented) || shortEnd)) out.push([]);
    out.at(-1)!.push(l.s);
  });
  return out.map((p) => joinLines(p, known)).filter(Boolean);
}
/** "Public Finance ▶▶ 7": a few key words and the page where the story goes on. Recognition often reads the arrows as other marks. */
const ARROW = /^(.{3,60}?)[\s.]*(?:[▶►»>›)}\]]|&gt;|pp|bb|PP|DP|DD|W|\*){1,4}\s*[:.]?\s*(\d{1,2})$/;
const JUMP = /(?:▶+|►+|>>|»)?\s*(?:continued|turn|see|more)\s+(?:on|to)\s+(?:page|p|pg)\.?\s*(\d+)\s*(?:▶+|►+|»)?$/i;
const JUMPED = /^(?:continued\s+from|from)\s+(?:page|p|pg)\.?\s*(\d+)\s*[:.]?\s*/i;

/** Builds the articles from the block numbers. Unknown or repeated numbers are ignored. */
export function compose(p: PrintPage, a: Arrangement, known: Set<string>): { articles: PrintArticle[]; unplaced: number } {
  const byId = new Map(p.blocks.map((b) => [b.id, b]));
  const used = new Set<number>();
  const take = (ids: number[]) => ids.flatMap((id) => { const b = byId.get(id); if (!b || used.has(id)) return []; used.add(id); return [b]; });
  // Bullets are read as odd marks.
  const bare = (x: string) => x.replace(/^[®©●•■►▪◆*]\s*(?=[\p{Lu}\p{N}₹"“‘'])/u, '');
  const text = (list: TextBlock[]) => bare(joinLines(list.flatMap((b) => b.lines.map((l) => l.s)), known));
  const articles: PrintArticle[] = [];
  const taken = new Set<number>();
  for (const part of a.articles) {
    const graphic = part.graphic.map((id) => byId.get(id)).filter((b): b is TextBlock => !!b && !part.body.includes(b.id) && !part.headline.includes(b.id));
    const headline = text(take(part.headline)), deck = text(take(part.deck)), byline = text(take(part.byline)), caption = text(take(part.captions));
    const body = take(part.body);
    if (graphic.length) take(graphic.map((b) => b.id));
    let continuesOn = part.continues_on, continuedFrom = part.continued_from, jump = '';
    const blocks: Block[] = deck ? [{ t: 'p', x: deck }] : [];
    // Where a paper indents its paragraphs, a column that starts without an indent carries on the last paragraph.
    const indented = body.some((b) => b.lines.slice(1).some((l) => indents(b, l)));
    for (const b of body) {
      let first = true;
      const arrow = b.words <= 8 ? text([b]).match(ARROW) : null;
      if (arrow && Number(arrow[2]) > p.n) { continuesOn ||= Number(arrow[2]); jump = arrow[1]; continue; }
      const heading = b.words <= 12 && b.lines.length <= 3 && (b.size > p.body * 1.12 || b.bold) && !/[.,;]$/.test(b.lines.at(-1)!.s);
      for (const raw of heading ? [text([b])] : paragraphs(b, known)) {
        let x = bare(raw);
        const from = x.match(JUMPED), to = x.match(JUMP);
        if (from) { continuedFrom ||= Number(from[1]); x = x.slice(from[0].length); }
        if (to) { continuesOn ||= Number(to[1]); x = x.slice(0, -to[0].length).trim(); }
        if (!x) continue;
        const last = blocks.at(-1);
        // A paragraph that runs over into the next column is one paragraph.
        const runsOn = first && indented && b.lines.length > 2 && !indents(b, b.lines[0]);
        first = false;
        if (!heading && last?.t === 'p' && blocks.length > (deck ? 1 : 0) && (runsOn || !ENDS.test(last.x))) last.x = joinLines([last.x, x], known);
        else blocks.push({ t: heading ? 'h' : 'p', x });
      }
    }
    const words = blocks.reduce((n, b) => n + ('x' in b ? count(b.x) : 0), 0);
    if ((!headline && !continuedFrom) || words < (continuedFrom ? 10 : 25)) { [...body].forEach((b) => used.delete(b.id)); continue; }
    const photo = p.photos.find((f) => f.id === part.photo && !taken.has(f.id)) ?? null;
    if (photo) taken.add(photo.id);
    let around = graphic.length ? union(graphic) : null;
    // Take in the chart's small labels that sit beside the ones listed.
    if (around) for (let grew = true; grew;) {
      grew = false;
      for (const b of p.blocks) if (!used.has(b.id) && b.words < 14 && b.size < p.body * 1.4 && b.y + b.h > around.y && b.y < around.y + around.h && b.x < around.x + around.w + 60 && b.x + b.w > around.x - 60) { used.add(b.id); around = union([around, b]); grew = true; }
    }
    const inside = around ? p.photos.filter((f) => f !== photo && f.x < around.x + around.w && f.x + f.w > around.x && f.y < around.y + around.h && f.y + f.h > around.y) : [];
    const g = around ? union([around, ...inside]) : null;
    const pad = p.body * 0.9;
    articles.push({
      headline, deck, author: byline.replace(/^by\s+/i, '').replace(/\s*[|•]\s*/g, ', ').slice(0, 90), blocks, words, page: p.n, section: part.section, importance: part.importance, photo, caption,
      graphic: g && g.h > 40 && g.w > 60 ? { x: Math.max(0, g.x - pad), y: Math.max(0, g.y - pad), w: Math.min(p.w - Math.max(0, g.x - pad), g.w + 3.5 * pad), h: Math.min(p.h - Math.max(0, g.y - pad), g.h + 2 * pad) } : null, continuesOn, continuedFrom, jump,
    });
  }
  const ignored = new Set(a.not_news);
  const unplaced = p.blocks.filter((b) => !used.has(b.id) && !ignored.has(b.id) && b.words >= 40 && Math.abs(b.size - p.body) < p.body * 0.25).reduce((n, b) => n + b.words, 0);
  return { articles, unplaced };
}

const key = (s: string) => new Set(s.toLowerCase().match(/[a-z]{4,}/g) ?? []);
/** Joins stories that continue on another page. */
export function joinPages(list: PrintArticle[]): PrintArticle[] {
  const rest = list.filter((a) => a.continuedFrom), firsts = list.filter((a) => !a.continuedFrom);
  for (const r of rest) {
    const options = firsts.filter((f) => f.page === r.continuedFrom && (!f.continuesOn || f.continuesOn === r.page));
    const words = key(`${r.headline} ${'x' in (r.blocks[0] ?? {}) ? (r.blocks[0] as { x: string }).x : ''}`);
    const score = (f: PrintArticle) => [...key(`${f.headline} ${f.deck} ${f.jump} ${f.jump}`)].filter((w) => words.has(w)).length + (f.continuesOn === r.page ? 1.5 : 0);
    const best = options.sort((a, b) => score(b) - score(a))[0];
    if (best && score(best) >= 1) {
      const last = best.blocks.at(-1), next = r.blocks[0];
      if (last?.t === 'p' && next?.t === 'p' && !ENDS.test(last.x)) { last.x = joinLines([last.x, next.x]); best.blocks.push(...r.blocks.slice(1)); } else best.blocks.push(...r.blocks);
      best.words += r.words; best.continuesOn = 0; best.also = r.page;
      best.photo ??= null;
    } else if (r.headline && r.words >= 60) firsts.push(r);
  }
  return firsts;
}

// ---------------------------------------------------------------- without AI
const HINTS: [RegExp, SectionKey][] = [
  [/\b(notice|tender|auction|e-auction|borrower|corrigendum|registered office|branch office|possession)\b/i, 'other' as SectionKey],
  [/\b(cricket|football|ipl|tennis|olympic|bollywood|box office|horoscope|film)\b/i, 'other' as SectionKey],
  [/\b(sensex|nifty|shares?|stocks?|ipo|bond|yields?|rupee|mutual fund|investors?|gold|sebi)\b/i, 'markets'], [/\b(rbi|inflation|gdp|repo|fiscal|economy|bank|credit|loans?|gst|exports?|trade deficit)\b/i, 'economy'],
  [/\b(ai|chip|software|startup|tech|app|data centre|semiconductor|cyber)\b/i, 'technology'], [/\b(us|china|fed|trump|europe|uk|russia|japan|global|opec|imf)\b/i, 'international'],
  [/\b(govt|government|cabinet|ministry|minister|parliament|court|bill|policy|centre)\b/i, 'government'], [/\b(prices?|consumers?|households?|fares?|insurance|salary|jobs)\b/i, 'consumer'],
];
/** Used when Gemini is not available: each headline takes the text beneath it, column by column. */
export function arrangeByLayout(p: PrintPage): Arrangement {
  const isHead = (b: TextBlock) => b.size >= p.body * 1.45 && b.words >= 3 && b.words <= 40 && b.y > p.h * 0.05;
  const across = (a: Box, b: Box) => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const big = p.blocks.filter(isHead);
  // Smaller type straight under a headline is its second line, not another story.
  const above = (b: TextBlock) => big.find((h) => h !== b && h.size > b.size * 1.2 && b.y - (h.y + h.h) < h.size && b.y > h.y && across(h, b) > b.w * 0.6);
  const heads = big.filter((b) => !above(b));
  const decks = new Map(big.flatMap((b) => { const h = above(b); return h ? [[h.id, b.id] as const] : []; }));
  const articles: Part[] = heads.map((h) => ({ headline: [h.id], deck: decks.has(h.id) ? [decks.get(h.id)!] : [], byline: [], body: [], captions: [], photo: 0, graphic: [], section: HINTS.find(([re]) => re.test(h.lines.map((l) => l.s).join(' ')))?.[1] ?? 'business', importance: Math.min(5, Math.max(1, Math.round((h.size / p.body) * 1.4))), continues_on: 0, continued_from: 0 }));
  for (const b of p.blocks) {
    const goesOn = b.words <= 8 && (JUMP.test(b.lines.map((l) => l.s).join(' ')) || ARROW.test(b.lines.map((l) => l.s).join(' ')));
    if (isHead(b) || (b.boxed && !goesOn) || (b.words < 4 && !goesOn) || b.y < p.h * 0.04 || Math.abs(b.size - p.body) > p.body * 0.4) continue;
    // The nearest headline above that covers this column.
    const i = heads.map((h, n) => ({ n, h })).filter(({ h }) => h.y + h.h <= b.y + p.body * 2 && across(h, b) > Math.min(h.w, b.w) * 0.5).sort((x, y) => (y.h.y + y.h.h) - (x.h.y + x.h.h))[0]?.n;
    if (i === undefined) continue;
    if (b.words < 12 && /^by\b|\bbureau\b|\breporter\b|@/i.test(b.lines[0].s)) articles[i].byline.push(b.id); else articles[i].body.push(b.id);
  }
  const at = new Map(p.blocks.map((b) => [b.id, b]));
  articles.forEach((a, i) => {
    a.body.sort((m, n) => { const c = at.get(m)!, d = at.get(n)!; return across(c, d) > Math.min(c.w, d.w) * 0.5 ? c.y - d.y : c.x - d.x; });
    const h = heads[i];
    const zone = union([h, ...a.body.map((id) => at.get(id)!)]);
    a.photo = p.photos.find((f) => across(f, zone) > f.w * 0.7 && f.y > zone.y - f.h - p.body * 4 && f.y + f.h < zone.y + zone.h + p.body * 2 && !articles.slice(0, i).some((x) => x.photo === f.id))?.id ?? 0;
  });
  return { articles: articles.filter((a) => a.section !== ('other' as string)), not_news: articles.filter((a) => a.section === ('other' as string)).flatMap((a) => [...a.headline, ...a.body]) };
}

// ---------------------------------------------------------------- the front page's own date and name
const MONTHS = 'january february march april may june july august september october november december'.split(' ');
export function editionDate(p: PrintPage): string | null {
  const s = p.blocks.filter((b) => b.y < p.h * 0.25).map((b) => b.lines.map((l) => l.s).join(' ')).join(' \n ');
  const iso = (d: string, m: string, y: string) => { const k = MONTHS.findIndex((x) => x.startsWith(m.toLowerCase().slice(0, 3))); return k < 0 || Number(d) > 31 ? null : `${y}-${String(k + 1).padStart(2, '0')}-${d.padStart(2, '0')}`; };
  const a = s.match(/\b(\d{1,2})(?:st|nd|rd|th)?[\s,.-]+([A-Za-z]{3,9})[\s,.-]+(20\d\d)\b/), b = s.match(/\b([A-Za-z]{3,9})\.?\s+(\d{1,2}),?\s+(20\d\d)\b/);
  return (a && iso(a[1], a[2], a[3])) || (b && iso(b[2], b[1], b[3])) || null;
}
export function looksLike(pages: PrintPage[]): 'economic-times' | 'mint' | 'financial-express' | null {
  const s = pages.slice(0, 4).flatMap((p) => p.blocks.flatMap((b) => b.lines.map((l) => l.s))).join(' ');
  const n = { 'economic-times': (s.match(/economic\s?times|economictimes|\bET Bureau\b/gi) ?? []).length, mint: (s.match(/livemint|\bmint\b(?!ed)/gi) ?? []).length, 'financial-express': (s.match(/financial\s?express|\bFE Bureau\b/gi) ?? []).length };
  const [top, next] = (Object.entries(n) as [keyof typeof n, number][]).sort((a, b) => b[1] - a[1]);
  return top[1] >= 2 && top[1] > next[1] * 1.5 ? top[0] : null;
}
