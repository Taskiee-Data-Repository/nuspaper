import 'server-only';
import { AiError, aiReady } from './ai';
import { analyse, compare, pickImportant, storyFingerprint, translate } from './analysis';
import { storyReports } from './data';
import { AGENT, blockText, countWords, languageOf, LANGUAGES, readPage, robotsAllow, toBlocks, type Block, type Page } from './page';
import { adminDb, must } from './supabase';

type Row = { id: string; story_id: string; url: string; headline: string; body: string; raw_html: string; image_url: string | null; sources: { id: string; kind: string; full_text: boolean } };
type Saved = { state: string; blocks: Block[]; image_url: string | null; image_caption: string | null; author: string | null; words: number; language: string; english_headline?: string | null; english_from?: string | null; english_url?: string | null };
const PHOTO_READER = 2;
const NONE: Saved = { state: 'summary', blocks: [], image_url: null, image_caption: null, author: null, words: 0, language: 'en' };
const HEADERS = { 'User-Agent': `Mozilla/5.0 (compatible; ${AGENT}/1.0; personal reader)`, Accept: 'text/html,application/xhtml+xml', 'Accept-Language': 'en-IN,en;q=0.9' };

const robotsCache = new Map<string, { at: number; text: string | null }>();
async function allowed(url: URL): Promise<boolean> {
  let r = robotsCache.get(url.origin);
  if (!r || Date.now() - r.at > 6 * 3600e3) {
    try {
      const res = await fetch(`${url.origin}/robots.txt`, { headers: HEADERS, signal: AbortSignal.timeout(8000), cache: 'no-store' });
      // No rules file means no restrictions. A server error means wait, not go ahead.
      r = { at: Date.now(), text: res.ok ? (await res.text()).slice(0, 500_000) : res.status < 500 ? '' : null };
    } catch { r = { at: Date.now() - 6 * 3600e3 + 10 * 60000, text: null }; }
    robotsCache.set(url.origin, r);
  }
  return r.text !== null && robotsAllow(r.text, url.pathname + url.search);
}

const privateHost = (h: string) => !process.env.ALLOW_LOCAL_PAGES && (/^(localhost|\[|\d+\.\d+\.\d+\.\d+$)/i.test(h) || !h.includes('.') || /\.(local|internal)$/i.test(h));

async function openPage(raw: string, opts: { official: boolean; headline: string; feedWords?: number }): Promise<Page | 'refused' | 'failed'> {
  const url = new URL(raw);
  if (privateHost(url.hostname)) return 'refused';
  if (!(await allowed(url))) return 'refused';
  try {
    const res = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(15000), cache: 'no-store' });
    if ([401, 402, 403, 404, 410, 429, 451].includes(res.status)) return 'refused';
    if (!res.ok) return 'failed';
    if (!/html/i.test(res.headers.get('content-type') ?? 'text/html')) return 'refused';
    const html = await res.text();
    return html.length > 6_000_000 ? 'refused' : readPage(html, res.url || raw, opts);
  } catch { return 'failed'; }
}
const fromPage = (p: Page): Saved => ({ state: p.state, blocks: p.blocks, image_url: p.image, image_caption: p.caption, author: p.author, words: p.words, language: p.language });

/** Gets one complete article: from the feed when it carries the full text, otherwise from the publisher's page. */
async function readArticle(a: Row): Promise<Saved> {
  const official = a.sources.kind === 'official';
  const inFeed = a.raw_html.length > 400 ? toBlocks(a.raw_html, a.url).filter((b) => !('x' in b) || b.x.toLowerCase() !== a.headline.toLowerCase()) : [];
  const feedWords = countWords(inFeed);
  if (feedWords >= 260 || (a.sources.id.startsWith('rbi-') && feedWords >= 25)) {
    const first = inFeed.find((b) => b.t === 'img') as Extract<Block, { t: 'img' }> | undefined;
    const image = a.image_url ?? first?.s ?? null;
    return { ...NONE, state: 'full', blocks: inFeed.filter((b) => b !== first || image !== first?.s), image_url: image, image_caption: first?.c ?? null, words: feedWords, language: languageOf(blockText(inFeed).slice(0, 4000)) };
  }
  const plain: Saved = { ...NONE, image_url: a.image_url, language: languageOf(`${a.headline} ${a.body}`) };
  if (!a.sources.full_text) return plain;
  const page = await openPage(a.url, { official, headline: a.headline, feedWords: a.body.split(/\s+/).filter(Boolean).length });
  if (page === 'refused' || page === 'failed') return { ...plain, state: page };
  let saved = fromPage(page);
  if (saved.language === 'en' && languageOf(a.headline) !== 'en') saved.english_headline = page.title && languageOf(page.title) === 'en' ? page.title : null;
  if (saved.language !== 'en') {
    if (!official) return { ...saved, state: 'skipped', blocks: [] };
    if (page.englishUrl && new URL(page.englishUrl).hostname.endsWith(new URL(a.url).hostname.replace(/^www\./, ''))) {
      const en = await openPage(page.englishUrl, { official, headline: '' });
      if (typeof en === 'object' && en.state === 'full' && en.language === 'en' && en.title && languageOf(en.title) === 'en') saved = { ...fromPage(en), image_url: en.image ?? page.image, english_headline: en.title, english_from: 'publisher', english_url: page.englishUrl };
    }
  }
  saved.image_url ??= a.image_url;
  return saved;
}

/** Works out what each story can show: a complete article, only a headline, or nothing because it is not in English. */
export async function settle(ids: string[]) {
  const db = adminDb();
  for (let n = 0; n < ids.length; n += 40) {
    const rows = must(await db.from('articles').select('id,story_id,headline,excerpt,image_url,published_at,sources(kind),article_pages(state,blocks,image_url,words,language,english_headline,english_from)').in('story_id', ids.slice(n, n + 40)).order('published_at')) as any[];
    await Promise.all(ids.slice(n, n + 40).map(async (id) => {
      const mine = rows.filter((r) => r.story_id === id);
      if (!mine.length) return;
      const english = (r: any) => !!r.article_pages?.english_headline || (languageOf(r.headline) === 'en' && (r.article_pages?.language ?? 'en') === 'en');
      const ready = mine.filter((r) => r.article_pages?.state === 'full' && english(r));
      const lead = ready.find((r) => r.sources.kind === 'press') ?? ready[0];
      const waiting = mine.some((r) => !r.article_pages);
      const plain = mine.find((r) => english(r) && r.article_pages?.state !== 'skipped');
      const from = lead ?? plain ?? mine[0];
      const first = (lead?.article_pages.blocks as Block[] | undefined)?.find((b) => b.t === 'p' && b.x.length > 60) as { x: string } | undefined;
      const summary = languageOf(from.excerpt) === 'en' && from.excerpt.length > 60 ? from.excerpt : '';
      await db.from('stories').update({
        state: lead ? 'complete' : waiting ? 'waiting' : plain ? 'headline' : 'hidden',
        lead_id: from.id, title: from.article_pages?.english_headline ?? from.headline, deck: (summary || first?.x || '').slice(0, 420),
        image_url: from.article_pages?.image_url ?? ready.map((r) => r.article_pages.image_url).find(Boolean) ?? mine.map((r) => r.image_url).find(Boolean) ?? null,
        words: from.article_pages?.words ?? 0,
      }).eq('id', id);
    }));
  }
}

const SELECT = 'id,story_id,url,headline,body,raw_html,image_url,sources!inner(id,kind,full_text)';
async function savePages(rows: Row[], until: number): Promise<number> {
  const db = adminDb();
  // One request at a time to each site, several sites at once.
  const bySite = new Map<string, Row[]>();
  for (const r of rows) { const h = new URL(r.url).host; bySite.set(h, [...(bySite.get(h) ?? []), r]); }
  let done = 0;
  const touched = new Set<string>();
  await Promise.all([...bySite.values()].map(async (list) => {
    for (const r of list) {
      if (Date.now() > until) return;
      const started = Date.now();
      let saved: Saved;
      try { saved = await readArticle(r); } catch (e) { console.error('Could not read', r.url, (e as Error).message); saved = { ...NONE, state: 'failed', image_url: r.image_url }; }
      const { error } = await db.from('article_pages').upsert({ article_id: r.id, ...saved, fetched_at: new Date().toISOString() });
      if (error) console.error('Could not store page', r.url, error.message); else { done++; touched.add(r.story_id); }
      if (Date.now() - started > 150 && !process.env.ALLOW_LOCAL_PAGES) await new Promise((ok) => setTimeout(ok, 600));
    }
  }));
  await settle([...touched]);
  return done;
}

/** Once after an update to the photo reader: finds photos missed in recent articles. The text used for Nuspaper's versions stays valid. */
async function repairPhotos(until: number) {
  const db = adminDb();
  const { data: done } = await db.from('settings').select('value').eq('key', 'photo_reader').maybeSingle();
  if (Number(done?.value ?? 0) >= PHOTO_READER) return;
  const rows = must(await db.from('articles').select(`${SELECT},article_pages!inner(state,image_url,image_caption,blocks)`).eq('article_pages.state', 'full').is('article_pages.english_from', null).gte('published_at', new Date(Date.now() - 3 * 86400e3).toISOString()).order('published_at', { ascending: false }).limit(400)) as unknown as (Row & { article_pages: { image_url: string | null; blocks: Block[] } })[];
  const touched = new Set<string>();
  for (const r of rows) {
    const old = r.article_pages;
    if (old.image_url && !old.blocks.slice(0, 4).some((b) => b.t === 'p' && b.x.length < 300 && /photo credit|image credit/i.test(b.x))) continue;
    if (Date.now() > until) { await settle([...touched]); return; }
    try {
      const p = await readArticle(r);
      if (p.state === 'full' && p.language === 'en' && p.image_url) { await db.from('article_pages').update({ blocks: p.blocks, image_url: p.image_url, image_caption: p.image_caption }).eq('article_id', r.id); touched.add(r.story_id); }
    } catch (e) { console.error('Photo repair skipped', r.url, (e as Error).message); }
    if (!process.env.ALLOW_LOCAL_PAGES) await new Promise((ok) => setTimeout(ok, 400));
  }
  await settle([...touched]);
  await db.from('settings').upsert({ key: 'photo_reader', value: PHOTO_READER });
}

/** Makes sure one story's articles have been read, for a story opened before the schedule reached it. */
export async function readStoryNow(storyId: string) {
  const rows = must(await adminDb().from('articles').select(`${SELECT},article_pages(article_id)`).eq('story_id', storyId).is('article_pages', null)) as unknown as Row[];
  if (rows.length) await savePages(rows, Date.now() + 40000);
}

async function translateOfficial(until: number) {
  const db = adminDb();
  const rows = must(await db.from('article_pages').select('article_id,blocks,language,articles!inner(headline,story_id)').eq('state', 'full').neq('language', 'en').is('english_from', null).gte('fetched_at', new Date(Date.now() - 2 * 86400e3).toISOString()).order('fetched_at', { ascending: false }).limit(20)) as any[];
  if (!rows.length || Date.now() > until) return;
  const picks = await pickImportant(rows.map((r) => r.articles.headline));
  const skip = rows.filter((_, i) => !picks[i].important || picks[i].category === 'none');
  if (skip.length) await db.from('article_pages').update({ state: 'skipped', blocks: [] }).in('article_id', skip.map((r) => r.article_id));
  for (const [i, r] of rows.entries()) {
    if (skip.includes(r) || Date.now() > until) continue;
    const blocks = (r.blocks as Block[]).slice(0, 60);
    const at = blocks.map((b, n) => ('x' in b ? n : -1)).filter((n) => n >= 0);
    const t = await translate(r.articles.headline, at.map((n) => (blocks[n] as { x: string }).x), LANGUAGES[r.language] ?? 'non-English');
    if (!t) { await db.from('article_pages').update({ state: 'skipped' }).eq('article_id', r.article_id); continue; }
    at.forEach((n, k) => { blocks[n] = { ...(blocks[n] as { t: 'p'; x: string }), x: t.parts[k] }; });
    await db.from('article_pages').update({ blocks: blocks.filter((b) => b.t !== 'table'), english_headline: t.headline, english_from: 'ai', words: countWords(blocks) }).eq('article_id', r.article_id);
    await db.from('stories').update({ category: picks[i].category, category_by: 'ai' }).eq('id', r.articles.story_id);
  }
  await settle([...new Set(rows.map((r) => r.articles.story_id as string))]);
}

export type Explained = { ok: boolean; busy?: boolean; message?: string };
/** Writes Nuspaper's version of a story and saves it. Does nothing if a current one exists. */
export async function explainStory(story: string, opts: { tier?: 'deep' | 'light'; background?: boolean } = {}): Promise<Explained> {
  const db = adminDb();
  const reports = (await storyReports(db, story)).filter((r) => r.complete).sort((a, b) => b.words - a.words);
  if (!reports.length) return { ok: false, message: 'The full article is not available, so there is nothing to explain.' };
  const key = { story_id: story, source_fingerprint: storyFingerprint(reports) };
  const now = new Date().toISOString();
  const { data: row } = await db.from('analyses').select('id,status,started_at').match(key).maybeSingle();
  if (row && row.status !== 'working') return { ok: true };
  if (row && Date.now() - Date.parse(row.started_at) < 3 * 60000) return { ok: false, busy: true };
  if (row) await db.from('analyses').update({ started_at: now }).eq('id', row.id);
  else if ((await db.from('analyses').insert({ ...key, status: 'working', started_at: now })).error) return { ok: false, busy: true };
  try {
    const { data: s } = await db.from('stories').select('category').eq('id', story).single();
    const { value, provider, model } = await analyse(reports, s?.category ?? null, opts);
    must(await db.from('analyses').update({ status: 'unreviewed', payload: value, provider, model }).match(key));
    return { ok: true };
  } catch (e) {
    await db.from('analyses').delete().match(key).eq('status', 'working');
    return { ok: false, message: e instanceof AiError ? e.message : 'This version could not be written just now.' };
  }
}
export async function compareStory(analysisId: string): Promise<Explained> {
  const db = adminDb();
  const { data } = await db.from('analyses').select('id,payload,comparison').eq('id', analysisId).maybeSingle();
  if (!data) return { ok: false, message: 'That version no longer exists.' };
  if (data.comparison) return { ok: true };
  try { must(await db.from('analyses').update({ comparison: await compare(data.payload) }).eq('id', data.id)); return { ok: true }; } catch (e) { return { ok: false, message: (e as Error).message }; }
}

export type Prepared = { read: number; left: number; written: number; note?: string };
/** Reads full articles, translates important official releases, then writes the top stories ahead of time. */
export async function prepareNews(budgetMs: number, write = 5): Promise<Prepared> {
  const db = adminDb();
  const until = Date.now() + budgetMs;
  const result: Prepared = { read: 0, left: 0, written: 0 };
  const { data: lock } = await db.from('settings').select('value').eq('key', 'preparing').maybeSingle();
  if (lock?.value && Date.now() < Number((lock.value as { until: number }).until)) return { ...result, left: -1, note: 'Already preparing' };
  await db.from('settings').upsert({ key: 'preparing', value: { until: until + 45000 } });
  try {
    const since = new Date(Date.now() - 3 * 86400e3).toISOString();
    const waiting = () => db.from('articles').select(`${SELECT},article_pages(article_id)`, { count: 'exact' }).is('article_pages', null).gte('published_at', since).order('published_at', { ascending: false });
    while (Date.now() < until - 6000) {
      const rows = must(await waiting().limit(60)) as unknown as Row[];
      if (!rows.length) break;
      const n = await savePages(rows, until - 5000);
      result.read += n;
      if (!n) break;
    }
    result.left = (await waiting().limit(1)).count ?? 0;
    // A page that failed on a network error gets two more chances.
    const retry = must(await db.from('article_pages').select('article_id,tries').eq('state', 'failed').lt('tries', 3).lt('fetched_at', new Date(Date.now() - 20 * 60000).toISOString()).limit(10)) as { article_id: string; tries: number }[];
    if (retry.length && Date.now() < until - 20000) {
      await savePages(must(await db.from('articles').select(SELECT).in('id', retry.map((r) => r.article_id))) as unknown as Row[], until - 10000);
      for (const r of retry) await db.from('article_pages').update({ tries: r.tries + 1 }).eq('article_id', r.article_id);
    }
    if (!result.left && Date.now() < until - 15000) await repairPhotos(until - 12000);
    if (!aiReady()) return result;
    try { if (Date.now() < until - 25000) await translateOfficial(until - 15000); } catch (e) { console.error('Translation stopped:', (e as Error).message); }
    if (!result.left && write > 0) {
      const rows = must(await db.from('stories').select('id,publisher_count,has_official,image_url,words,last_changed,analyses(status,v:payload->v)').eq('state', 'complete').or('category.is.null,category.neq.none').gte('last_changed', new Date(Date.now() - 20 * 3600e3).toISOString()).order('last_changed', { ascending: false }).limit(120)) as any[];
      const todo = rows.filter((r) => !r.analyses.some((a: any) => a.v === 2 || a.status === 'working')).sort((a, b) => score(b) - score(a)).slice(0, write);
      for (let n = 0; n < todo.length && Date.now() < until - 30000; n += 2) {
        const made = await Promise.all(todo.slice(n, n + 2).map((s, k) => explainStory(s.id, { background: true, tier: n + k === 0 && s.publisher_count > 1 ? 'deep' : 'light' })));
        result.written += made.filter((m) => m.ok).length;
        if (made.every((m) => !m.ok)) break;
      }
    }
    return result;
  } finally { await db.from('settings').delete().eq('key', 'preparing'); }
}
/** The published rule for Top stories: more publishers first, then an official source, a photo and a full-length report. */
export const score = (s: { publisher_count: number; has_official: boolean; image_url: string | null; words: number }) => s.publisher_count * 10 + (s.has_official ? 4 : 0) + (s.image_url ? 5 : 0) + (s.words > 300 ? 2 : 0);
