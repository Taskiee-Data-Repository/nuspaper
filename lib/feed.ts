import { createHash } from 'node:crypto';
import { XMLParser } from 'fast-xml-parser';
import { photoUrl } from './page.ts';

export type FeedItem = {
  key: string;
  url: string;
  headline: string;
  body: string;
  rawHtml: string;
  author: string | null;
  section: string | null;
  publishedAt: Date;
  fingerprint: string;
  image: string | null;
};

export const sha = (s: string) => createHash('sha256').update(s).digest('hex');

const NAMED: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', lsquo: '‘', rsquo: '’',
  ldquo: '“', rdquo: '”', hellip: '…', pound: '£', euro: '€', yen: '¥', cent: '¢', copy: '©', reg: '®', trade: '™',
  bull: '•', middot: '·', deg: '°', times: '×', frac12: '½', zwnj: '', zwj: '', shy: '',
};

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]*);/gi, (whole, code: string) => {
    if (code[0] === '#') {
      const n = /^#x/i.test(code) ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : whole;
    }
    return NAMED[code.toLowerCase()] ?? whole;
  });
}

/** Removes markup only. The words, figures and their order stay exactly as the publisher sent them. */
export function htmlToText(html: string): string {
  const text = html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style|iframe|svg)\b[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/<\/(td|th)\s*>/gi, ' \t ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<li\b[^>]*>/gi, '\n• ')
    .replace(/<\/(p|div|tr|table|h[1-6]|ul|ol|blockquote|section|article)\s*>/gi, '\n\n')
    .replace(/<\/?[a-z][^>]*>/gi, '');
  return decodeEntities(text)
    .split('\n')
    .map((line) => line.replace(/\s*\t\s*/g, ' \t ').replace(/[ \u00a0]+/g, ' ').replace(/^[\s\t]+|[\s\t]+$/g, '').replace(/ \t /g, '  '))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** Feeds without a time zone (RBI, NSE, SEBI) are Indian, so they are read as IST. */
export function parseFeedDate(input: unknown, now = new Date()): Date {
  const s = String(input ?? '').trim();
  let d: Date | null = null;
  const m = s.match(/(\d{1,2})[\s-]([a-z]{3})[a-z]*,?[\s-](\d{4})(?:[,\s]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?\s*(.*)$/i);
  if (m) {
    const month = MONTHS.indexOf(m[2].toLowerCase());
    const zone = m[7].trim();
    let offset = 330;
    const z = zone.match(/^([+-])(\d{2}):?(\d{2})/);
    if (z) offset = (z[1] === '-' ? -1 : 1) * (Number(z[2]) * 60 + Number(z[3]));
    else if (/^(gmt|utc|z)\b/i.test(zone)) offset = 0;
    else if (/^est\b/i.test(zone)) offset = -300;
    else if (/^edt\b/i.test(zone)) offset = -240;
    if (month >= 0) d = new Date(Date.UTC(+m[3], month, +m[1], +(m[4] ?? 0), +(m[5] ?? 0), +(m[6] ?? 0)) - offset * 60000);
  } else if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
    d = new Date(/(z|[+-]\d{2}:?\d{2})$/i.test(s) ? s : /T|\s\d/.test(s) ? `${s.replace(' ', 'T')}+05:30` : `${s}T00:00:00+05:30`);
  }
  if (!d || Number.isNaN(d.getTime())) return now;
  return d.getTime() > now.getTime() + 60 * 60000 ? now : d;
}

export function cleanUrl(raw: string): string | null {
  try {
    const u = new URL(raw.trim());
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    for (const k of [...u.searchParams.keys()]) if (/^(utm_|at_|from$|ref$|cmpid$|traffic_source$)/i.test(k)) u.searchParams.delete(k);
    u.hash = '';
    return u.toString();
  } catch {
    return null;
  }
}

const parser = new XMLParser({
  ignoreAttributes: false, attributeNamePrefix: '@', textNodeName: '#', trimValues: true,
  parseTagValue: false, parseAttributeValue: false, processEntities: false, htmlEntities: false,
});

const text = (v: unknown): string => {
  if (v == null) return '';
  if (Array.isArray(v)) return text(v[0]);
  if (typeof v === 'object') return text((v as Record<string, unknown>)['#']);
  return String(v);
};
const list = (v: unknown): Record<string, unknown>[] => (v == null ? [] : Array.isArray(v) ? v : [v]) as Record<string, unknown>[];

export function parseFeed(xml: string, opts: { publisher: string; perFiling?: boolean; now?: Date }): FeedItem[] {
  const doc = parser.parse(xml.replace(/^\uFEFF/, '').trim());
  const channel = doc?.rss?.channel ?? doc?.feed ?? doc?.['rdf:RDF'];
  if (!channel) throw new Error('This address did not return a news feed');
  const items = list(channel.item ?? channel.entry ?? doc?.['rdf:RDF']?.item);
  const out: FeedItem[] = [];
  for (const it of items) {
    // CDATA arrives raw; escaped markup needs one decode before tags can be removed.
    const open = (v: unknown) => { const s = text(v); return /<[a-z!/]/i.test(s) ? s : decodeEntities(s); };
    let headline = htmlToText(open(it.title)).replace(/\s+/g, ' ');
    const short = open(it.description ?? it.summary);
    const full = open(it['content:encoded'] ?? it.content);
    let rawHtml = full.length > short.length ? full : short;
    if (rawHtml.length > 200_000) rawHtml = rawHtml.slice(0, 200_000);
    let body = htmlToText(rawHtml);

    let link = text(it.link);
    if (!link && it.link) {
      const links = list(it.link);
      link = String((links.find((l) => !l['@rel'] || l['@rel'] === 'alternate') ?? links[0])?.['@href'] ?? '');
    }
    const url = cleanUrl(decodeEntities(link) || text(it.guid));
    if (!url || !headline) continue;

    let section = htmlToText(open(it['bs:section'] ?? it.category)) || null;
    if (opts.perFiling) {
      const [said, subject] = body.split('|SUBJECT:');
      if (subject) { section = subject.trim(); headline = `${headline}: ${subject.trim()}`; body = said.trim(); }
    }
    if (body.replace(/\s+/g, ' ') === headline) body = '';
    const pictures = [...list(it['media:content']), ...list(it['media:thumbnail']), ...list((it['media:group'] as Record<string, unknown>)?.['media:content']), ...list(it.enclosure)]
      .filter((m) => m && typeof m === 'object' && (!m['@type'] || /^image/i.test(String(m['@type']))) && (!m['@medium'] || m['@medium'] === 'image'))
      .sort((a, b) => Number(b['@width'] ?? 0) - Number(a['@width'] ?? 0));
    const image = photoUrl(String(pictures[0]?.['@url'] ?? '') || rawHtml.match(/<img[^>]+src=["']([^"']+)/i)?.[1], url);
    out.push({
      image,
      key: sha(opts.perFiling ? `${opts.publisher}|${url}|${headline}|${text(it.pubDate)}` : `${opts.publisher}|${url}`),
      url, headline, body, rawHtml,
      author: htmlToText(open(it['dc:creator'] ?? (it.author as Record<string, unknown>)?.name ?? it.author)) || null,
      section,
      publishedAt: parseFeedDate(text(it.pubDate ?? it['dc:date'] ?? it.published ?? it.updated), opts.now),
      fingerprint: sha(`${headline}\n${rawHtml}`),
    });
  }
  return out;
}
