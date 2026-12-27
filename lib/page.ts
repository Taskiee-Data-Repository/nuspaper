import { Readability } from '@mozilla/readability';
import { parseHTML } from 'linkedom';

export type Block =
  | { t: 'p' | 'h' | 'q' | 'li'; x: string }
  | { t: 'img'; s: string; c?: string }
  | { t: 'table'; r: string[][] };
export type Page = { state: 'full' | 'summary' | 'paywall'; blocks: Block[]; image: string | null; caption: string | null; author: string | null; words: number; language: string; englishUrl: string | null; title: string | null };

export const AGENT = 'NuspaperReader';

// ---------------------------------------------------------------- robots.txt
/** Follows a site's own rules for automated readers. The longest matching rule wins; ties allow. */
export function robotsAllow(robots: string, path: string): boolean {
  const groups: { agents: string[]; rules: { allow: boolean; path: string }[] }[] = [];
  let open = false;
  for (const raw of robots.split(/\r?\n/)) {
    const m = raw.replace(/#.*/, '').match(/^\s*(user-agent|allow|disallow)\s*:\s*(.*?)\s*$/i);
    if (!m) continue;
    const key = m[1].toLowerCase();
    if (key === 'user-agent') {
      if (!open) groups.push({ agents: [], rules: [] });
      groups.at(-1)!.agents.push(m[2].toLowerCase());
      open = true;
    } else {
      open = false;
      if (groups.length && m[2]) groups.at(-1)!.rules.push({ allow: key === 'allow', path: m[2] });
    }
  }
  const mine = groups.filter((g) => g.agents.some((a) => a !== '*' && AGENT.toLowerCase().includes(a)));
  const rules = (mine.length ? mine : groups.filter((g) => g.agents.includes('*'))).flatMap((g) => g.rules);
  let best = { len: -1, allow: true };
  for (const r of rules) {
    const re = new RegExp(`^${r.path.replace(/[.+?^{}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\\?\$$/, '$')}`);
    if (re.test(path) && (r.path.length > best.len || (r.path.length === best.len && r.allow))) best = { len: r.path.length, allow: r.allow };
  }
  return best.allow;
}

// ---------------------------------------------------------------- language
const SCRIPTS: [string, RegExp][] = [
  ['hi', /[\u0900-\u097F]/g], ['bn', /[\u0980-\u09FF]/g], ['pa', /[\u0A00-\u0A7F]/g], ['gu', /[\u0A80-\u0AFF]/g], ['or', /[\u0B00-\u0B7F]/g], ['ta', /[\u0B80-\u0BFF]/g],
  ['te', /[\u0C00-\u0C7F]/g], ['kn', /[\u0C80-\u0CFF]/g], ['ml', /[\u0D00-\u0D7F]/g], ['ur', /[\u0600-\u06FF]/g], ['other', /[\u0400-\u04FF\u3040-\u30FF\u4E00-\u9FFF\uAC00-\uD7AF]/g],
];
export const LANGUAGES: Record<string, string> = { hi: 'Hindi', bn: 'Bengali', pa: 'Punjabi', gu: 'Gujarati', or: 'Odia', ta: 'Tamil', te: 'Telugu', kn: 'Kannada', ml: 'Malayalam', ur: 'Urdu', other: 'another language' };
/** Tells English from other scripts. A few foreign words in an English text do not count. */
export function languageOf(text: string): string {
  const latin = (text.match(/[A-Za-z]/g) ?? []).length;
  let best = ['en', 0] as [string, number];
  for (const [code, re] of SCRIPTS) { const n = (text.match(re) ?? []).length; if (n > best[1]) best = [code, n]; }
  return best[1] > 3 && best[1] / (best[1] + latin) > 0.25 ? best[0] : 'en';
}

// ---------------------------------------------------------------- photos
// Judged on whole words in the file name, so "silicon-valley.jpg" and "facebook-office.jpg" are kept.
const NOT_A_PHOTO = /(^|[-_.\d])(logos?|icons?|favicon|avatar|sprite|placeholder|spacer|blank|1x1|transparent|(google-?play|app-?store|whatsapp|facebook|twitter|instagram|youtube|share)([-_](btn|button|icon|share|logo|white|black))?)([-_]?\d+x\d+)?\.[a-z]+$|^default([-_][\w-]*)?\.[a-z]+$|qr-?code|\.(svg|gif)$/i;
const AD_PATH = /\/ads?\/|doubleclick/i;
export function photoUrl(raw: string | null | undefined, base: string): string | null {
  if (!raw || /^data:/i.test(raw)) return null;
  try {
    const u = new URL(raw.trim().replace(/&amp;/g, '&'), base);
    if (u.protocol === 'http:') u.protocol = 'https:';
    if (u.protocol !== 'https:' || AD_PATH.test(u.pathname) || NOT_A_PHOTO.test(u.pathname.split('/').pop() ?? '')) return null;
    return u.toString();
  } catch { return null; }
}
const samePhoto = (a: string, b: string) => { const k = (s: string) => s.split('?')[0].replace(/^https?:\/\/[^/]+/, '').replace(/-\d{2,4}x\d{2,4}(?=\.)/, '').toLowerCase(); return k(a) === k(b); };

// ---------------------------------------------------------------- article body
const NOISE = /^(also read|read (also|more|:)|recommended|must read|related( stories| news)?:?$|advertisement|sponsored|share this|follow us|subscribe|sign up|log ?in|download (the|our)|click here|get (the )?latest|catch all|stay (up|tuned)|join (our|the|us)|disclaimer: (the )?views|first published|published (on|by|:)|last updated|updated:|copyright|©|more from|don.t miss|trending|watch:|topics?:|tags?:|\(?catch )/i;
const clean = (s: string | null | undefined) => (s ?? '').replace(/[\u00a0\s]+/g, ' ').trim();
const wordsIn = (blocks: Block[]) => blocks.reduce((n, b) => n + (b.t === 'img' ? '' : b.t === 'table' ? b.r.flat().join(' ') : b.x).split(/\s+/).filter(Boolean).length, 0);
const biggest = (set: string | null | undefined) => set?.split(/,\s+/).map((p) => p.trim().split(/\s+/)).sort((a, b) => parseFloat(b[1] ?? '0') - parseFloat(a[1] ?? '0'))[0]?.[0];
/** Finds the real photo behind an image tag. Many pages show a blank placeholder and keep the address in another attribute or a <source>. */
const imgSource = (el: any): string | null => {
  const sources = el.parentNode?.tagName?.toLowerCase() === 'picture' ? [...el.parentNode.querySelectorAll('source')] : [];
  const named = ['data-src', 'data-original', 'data-lazy-src', 'data-lazy', 'data-image', 'data-url', 'data-hi-res-src'].map((n) => el.getAttribute(n));
  const sets = [el.getAttribute('data-srcset'), el.getAttribute('srcset'), ...sources.flatMap((x: any) => [x.getAttribute('data-srcset'), x.getAttribute('srcset')])].map(biggest);
  const usable = [...named, ...sets, el.getAttribute('src')].filter((x) => x && !/^data:/i.test(x));
  return usable.find((x) => photoUrl(x, 'https://x.invalid/')) ?? usable[0] ?? null;
};

const CREDIT = /(?:^|\|)\s*(?:photo|image|picture|pic)s?\s*(?:credits?|courtesy|source|by)\s*[:|\-–]?\s*\S/i;
/** A photo's credit line belongs with the photo, not in the middle of the article. */
export function placeCredits(blocks: Block[]): { blocks: Block[]; credit: string | null } {
  const out: Block[] = [];
  let credit: string | null = null;
  for (const b of blocks) {
    if (b.t === 'p' && b.x.length < 300 && CREDIT.test(b.x)) {
      const last = out.at(-1);
      if (last?.t === 'img') { if (!last.c?.includes(b.x)) out[out.length - 1] = { ...last, c: [last.c, b.x].filter(Boolean).join(' ').slice(0, 300) }; continue; }
      if (!credit && out.length <= 2) { credit = b.x; continue; }
    }
    out.push(b);
  }
  return { blocks: out, credit };
}

/** Turns article markup into simple blocks. Words and their order are untouched; only menus, ads and links to other stories go. */
export function toBlocks(html: string, base: string): Block[] {
  const { document } = parseHTML(`<!doctype html><html><body>${html}</body></html>`);
  const out: Block[] = [];
  let run = '';
  const flush = () => { for (const x of run.split('\n').map(clean)) add({ t: 'p', x }); run = ''; };
  const add = (b: Block) => {
    if (b.t === 'img') { if (!out.some((o) => o.t === 'img' && samePhoto(o.s, b.s))) out.push(b); return; }
    if (b.t === 'table') { out.push(b); return; }
    if (!b.x || b.x.length < 2 || (NOISE.test(b.x) && b.x.length < 220) || (b.t !== 'li' && out.some((o) => 'x' in o && o.x === b.x))) return;
    out.push(b);
  };
  const walk = (node: any) => {
    for (const n of [...node.childNodes]) {
      if (n.nodeType === 3) { run += n.textContent.replace(/\s+/g, ' '); continue; }
      if (n.nodeType !== 1) continue;
      const tag = n.tagName.toLowerCase();
      if (/^(script|style|noscript|iframe|form|button|nav|aside|svg|video|audio|input|select|template)$/.test(tag)) continue;
      if (tag === 'br') { run += '\n'; continue; }
      if (tag === 'img' || tag === 'figure' || tag === 'picture') {
        const img = tag === 'img' ? n : n.querySelector('img');
        if (!img) { walk(n); continue; }
        flush();
        const small = Number(img.getAttribute('width')) > 0 && Number(img.getAttribute('width')) < 120;
        const s = small ? null : photoUrl(imgSource(img), base);
        const c = clean(tag === 'figure' ? n.querySelector('figcaption')?.textContent : '') || undefined;
        if (s) add({ t: 'img', s, ...(c ? { c: c.slice(0, 300) } : {}) });
        continue;
      }
      if (tag === 'table') {
        flush();
        const r = [...n.querySelectorAll('tr')].map((tr: any) => [...tr.querySelectorAll('th,td')].map((c: any) => clean(c.textContent))).filter((x: string[]) => x.some(Boolean));
        // Many sites use a one-cell table only for layout.
        if (r.length > 1 && r.some((x: string[]) => x.length > 1)) add({ t: 'table', r: r.slice(0, 80) }); else walk(n);
        flush();
        continue;
      }
      if (/^h[1-6]$/.test(tag)) { flush(); add({ t: 'h', x: clean(n.textContent) }); continue; }
      if (tag === 'li') { flush(); add({ t: 'li', x: clean(n.textContent) }); continue; }
      if (tag === 'blockquote' && !n.querySelector('table,img')) { flush(); add({ t: 'q', x: clean(n.textContent) }); continue; }
      if (/^(p|div|section|article|main|ul|ol|header|footer|center|tbody|tr|td|dd|dt|dl|blockquote)$/.test(tag)) { flush(); walk(n); flush(); continue; }
      walk(n);
    }
  };
  walk(document.body);
  flush();
  while (out.length && out.at(-1)!.t === 'h') out.pop();
  return out;
}

const LOCKED = /(subscribe|sign in|log in|register|become a (member|subscriber))\b[^.]{0,60}\b(to (continue|read|unlock|access)|full (story|article))|this (story|article|content) is (for|available to|exclusive)[^.]{0,30}(subscribers|members)|already a subscriber/i;

function jsonLd(document: any): { body: string; locked: boolean; author: string | null; image: string | null } {
  const found = { body: '', locked: false, author: null as string | null, image: null as string | null };
  const visit = (o: any) => {
    if (!o || typeof o !== 'object') return;
    if (Array.isArray(o)) { o.forEach(visit); return; }
    if (o['@graph']) visit(o['@graph']);
    if (!/Article|Report|BlogPosting/i.test(String(o['@type']))) return;
    if (/^false$/i.test(String(o.isAccessibleForFree))) found.locked = true;
    if (typeof o.articleBody === 'string' && o.articleBody.length > found.body.length) found.body = o.articleBody;
    const a = Array.isArray(o.author) ? o.author[0] : o.author;
    found.author ??= clean(typeof a === 'string' ? a : a?.name) || null;
    const i = Array.isArray(o.image) ? o.image[0] : o.image;
    found.image ??= typeof i === 'string' ? i : i?.url ?? null;
  };
  for (const s of document.querySelectorAll('script[type="application/ld+json"]')) { try { visit(JSON.parse(s.textContent.replace(/[\u0000-\u001f]+/g, ' '))); } catch { /* broken metadata is common */ } }
  return found;
}

/** Reads a complete article from its page. A subscriber-only article is reported as such and never unlocked. */
export function readPage(html: string, url: string, opts: { official?: boolean; headline?: string; feedWords?: number } = {}): Page {
  const { document } = parseHTML(html);
  const meta = (n: string) => document.querySelector(`meta[property="${n}"],meta[name="${n}"]`)?.getAttribute('content') ?? null;
  const ld = jsonLd(document);
  const tier = `${meta('article:content_tier') ?? ''}`.toLowerCase();
  const locked = ld.locked || tier === 'locked';

  let englishUrl: string | null = null;
  for (const a of document.querySelectorAll('a')) if (/^english$/i.test(clean(a.textContent))) { try { englishUrl = new URL(a.getAttribute('href') ?? '', url).toString(); } catch { /* ignore */ } }

  const image = photoUrl(meta('og:image') ?? meta('twitter:image') ?? ld.image, url);
  const author = clean(ld.author ?? meta('author')) || null;
  const pageText = clean(document.body?.textContent).slice(0, 200000);

  let blocks: Block[] = [];
  const pib = document.querySelector('.innner-page-main-about-us-content-right-part, #PdfDiv');
  if (pib) blocks = toBlocks(pib.innerHTML, url).filter((b) => b.t === 'img' || b.t === 'table' || !/^(read this release in|posted on:|\(?release id|ministry of [^.]{0,60}$|visitor counter|\*{3,})/i.test(b.x));
  else {
    const captions = new Map<string, string>();
    for (const f of document.querySelectorAll('figure')) { const i = f.querySelector('img'), c = clean(f.querySelector('figcaption')?.textContent); const s = i && photoUrl(imgSource(i), url); if (s && c) captions.set(s, c); }
    for (const i of document.querySelectorAll('img')) { const s = imgSource(i); if (s) i.setAttribute('src', s); }
    const parsed = new Readability(document as unknown as Document, { charThreshold: 200, keepClasses: false }).parse();
    blocks = parsed?.content ? toBlocks(parsed.content, url) : [];
    blocks = blocks.map((b) => (b.t === 'img' && !b.c && captions.has(b.s) ? { ...b, c: captions.get(b.s) } : b));
  }
  // Some pages draw the text with scripts but publish it openly in their article data.
  if (!locked && ld.body && wordsIn(blocks) < ld.body.split(/\s+/).length * 0.6) {
    const plain = clean(ld.body.replace(/&nbsp;/g, ' '));
    const sentences = plain.match(/[^.!?]+[.!?]+["”’)]*(?=\s+[A-Z"“‘(₹]|$)|[^.!?]+$/g) ?? [plain];
    const paras: Block[] = [];
    for (let i = 0; i < sentences.length; i += 3) paras.push({ t: 'p', x: clean(sentences.slice(i, i + 3).join(' ')) });
    blocks = paras;
  }
  const placed = placeCredits(blocks);
  blocks = placed.blocks;
  if (opts.headline) { const h = clean(opts.headline).toLowerCase(); blocks = blocks.filter((b) => !('x' in b) || b.x.toLowerCase() !== h); }
  const lead = blocks.findIndex((b) => b.t === 'img');
  const first = lead >= 0 ? (blocks[lead] as Extract<Block, { t: 'img' }>) : null;
  const hero = first && lead <= 2 ? first.s : image ?? first?.s ?? null;
  const caption = (blocks.find((b) => b.t === 'img' && hero && samePhoto(b.s, hero)) as { c?: string } | undefined)?.c ?? (hero ? placed.credit : null);
  // With no photo found, the credit stays where the publisher put it.
  if (!hero && placed.credit) blocks = [{ t: 'p', x: placed.credit }, ...blocks];
  // The main photo is shown at the top, so it is not repeated in the text.
  blocks = blocks.filter((b) => !(b.t === 'img' && hero && samePhoto(b.s, hero)));
  const words = wordsIn(blocks);
  // A short agency report is still a whole article when the page clearly says more than the feed did.
  const enough = words >= (opts.official ? 25 : 110) || (words >= 45 && opts.feedWords !== undefined && words >= opts.feedWords * 1.5);
  const cut = LOCKED.test(pageText) && words < 170 && !opts.official;
  return {
    state: locked || cut ? 'paywall' : enough ? 'full' : 'summary',
    blocks: locked || cut ? [] : blocks.slice(0, 400), image: hero, caption, author: author && author.length < 80 && !/^https?:/.test(author) ? author : null, words,
    language: languageOf(blocks.map((b) => ('x' in b ? b.x : '')).join(' ').slice(0, 4000) || opts.headline || ''), englishUrl,
    title: clean(meta('og:title') ?? document.querySelector('h1,h2')?.textContent ?? document.title) || null,
  };
}
export const blockText = (blocks: Block[]) => blocks.map((b) => (b.t === 'img' ? '' : b.t === 'table' ? b.r.map((r) => r.join('  ')).join('\n') : b.x)).filter(Boolean).join('\n\n');
export const countWords = wordsIn;
