import 'server-only';
import { aiReady } from './ai';
import { sortWithAi } from './analysis';
import { parseFeed, type FeedItem } from './feed';
import { findPlaces, isOutOfScope, sameStory, sortCategory } from './sort';
import { languageOf } from './page';
import { LATER_FEEDS } from './papers';
import { adminDb, must } from './supabase';

type Source = { id: string; publisher: string; url: string; kind: 'official' | 'press'; category: string | null; followed_only: boolean; max_items: number; fail_count: number; etag: string | null; last_modified: string | null };
export type CollectResult = { added: number; updated: number; stories: number; feedsOk: number; feedsFailed: string[]; sortedByAi: number; note?: string };

const INDIAN = /Reserve Bank|SEBI|Press Information|NSE|Economic Times|Mint|Business Standard|Hindu|Inc42/;

async function readFeed(s: Source): Promise<{ xml: string | null; etag: string | null; modified: string | null }> {
  const headers: Record<string, string> = { 'User-Agent': 'Mozilla/5.0 (compatible; NuspaperReader/1.0)', Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.5' };
  if (s.etag) headers['If-None-Match'] = s.etag;
  if (s.last_modified) headers['If-Modified-Since'] = s.last_modified;
  const res = await fetch(s.url, { headers, signal: AbortSignal.timeout(15000), cache: 'no-store' });
  if (res.status === 304) return { xml: null, etag: s.etag, modified: s.last_modified };
  if (!res.ok) throw new Error(`The feed answered with error ${res.status}`);
  const xml = await res.text();
  if (xml.length > 8_000_000) throw new Error('The feed is too large');
  return { xml, etag: res.headers.get('etag'), modified: res.headers.get('last-modified') };
}

async function addLaterFeeds() {
  const db = adminDb();
  const { data } = await db.from('settings').select('value').eq('key', 'feeds_added').maybeSingle();
  const had = (Array.isArray(data?.value) ? data.value : []) as string[];
  const fresh = LATER_FEEDS.filter((f) => !had.includes(f.id));
  if (!fresh.length) return;
  const { error } = await db.from('sources').upsert(fresh, { onConflict: 'id', ignoreDuplicates: true });
  if (error) { console.error('Could not add feeds', error.message); return; }
  await db.from('settings').upsert({ key: 'feeds_added', value: [...had, ...fresh.map((f) => f.id)] });
}

export async function collectNews(): Promise<CollectResult> {
  const db = adminDb();
  const started = Date.now();
  // One run at a time: the schedule and the Collect button can overlap.
  const { data: lock } = await db.from('settings').select('value').eq('key', 'collecting').maybeSingle();
  if (lock?.value && started - Number((lock.value as { at: number }).at) < 4 * 60000) return { added: 0, updated: 0, stories: 0, feedsOk: 0, feedsFailed: [], sortedByAi: 0, note: 'A collection is already running.' };
  await db.from('settings').upsert({ key: 'collecting', value: { at: started } });

  const result: CollectResult = { added: 0, updated: 0, stories: 0, feedsOk: 0, feedsFailed: [], sortedByAi: 0 };
  try {
    await addLaterFeeds();
    const sources = must(await db.from('sources').select('*').eq('active', true).not('url', 'like', 'print:%')) as Source[];
    const terms = (must(await db.from('follows').select('terms')) as { terms: string[] }[]).flatMap((f) => f.terms).map((t) => t.toLowerCase()).filter((t) => t.length > 2);
    const oldest = started - 7 * 86400e3;

    const fetched = await Promise.all(sources.map(async (s) => {
      const checked = new Date().toISOString();
      try {
        const { xml, etag, modified } = await readFeed(s);
        let items = xml ? parseFeed(xml, { publisher: s.publisher, perFiling: s.id.startsWith('nse-') }) : [];
        if (s.followed_only) items = items.filter((i) => terms.some((t) => i.headline.toLowerCase().includes(t)));
        items = items.filter((i) => i.publishedAt.getTime() > oldest && (s.kind === 'official' || (!isOutOfScope(i.url) && languageOf(i.headline) === 'en'))).slice(0, s.max_items);
        result.feedsOk++;
        // Followed-only feeds must be read in full after a new follow, so they skip the shortcut.
        return { s, items, patch: { fail_count: 0, last_error: null, last_checked: checked, last_ok: checked, ...(s.followed_only ? {} : { etag, last_modified: modified }) } };
      } catch (e) {
        const msg = (e as Error).name === 'TimeoutError' ? 'The feed took too long to answer' : (e as Error).message.slice(0, 200);
        result.feedsFailed.push(`${s.publisher}: ${msg}`);
        return { s, items: [] as FeedItem[], patch: { fail_count: s.fail_count + 1, last_error: msg, last_checked: checked } };
      }
    }));

    // Skip what is stored already; keep a version when the publisher changed the text.
    const all = new Map<string, { s: Source; i: FeedItem }>();
    for (const { s, items } of fetched) for (const i of items) if (!all.has(i.key)) all.set(i.key, { s, i });
    const keys = [...all.keys()];
    const known = new Map<string, { id: string; fingerprint: string; story_id: string }>();
    for (let n = 0; n < keys.length; n += 100)
      for (const r of must(await db.from('articles').select('id,item_key,fingerprint,story_id').in('item_key', keys.slice(n, n + 100))) as any[]) known.set(r.item_key, r);

    const touched = new Set<string>();
    for (const [key, { i }] of all) {
      const k = known.get(key);
      if (!k || k.fingerprint === i.fingerprint) continue;
      const { data } = await db.from('article_versions').upsert({ article_id: k.id, headline: i.headline, body: i.body, raw_html: i.rawHtml, fingerprint: i.fingerprint }, { onConflict: 'article_id,fingerprint', ignoreDuplicates: true }).select('id');
      if (data?.length) { result.updated++; touched.add(k.story_id); }
    }

    // Group new items with stories from the last 48 hours.
    const fresh = [...all].filter(([key]) => !known.has(key)).map(([, v]) => v).sort((a, b) => a.i.publishedAt.getTime() - b.i.publishedAt.getTime());
    type Known = { storyId: string; headline: string; at: number; publisher: string };
    const recent: Known[] = [];
    for (let from = 0; from < 3000; from += 1000) {
      const page = must(await db.from('articles').select('story_id,headline,published_at,sources!inner(publisher,url)').not('sources.url', 'like', 'print:%').gte('published_at', new Date(started - 9 * 86400e3).toISOString()).order('published_at', { ascending: false }).order('id').range(from, from + 999)) as any[];
      recent.push(...page.map((r) => ({ storyId: r.story_id, headline: r.headline, at: Date.parse(r.published_at), publisher: r.sources.publisher })));
      if (page.length < 1000) break;
    }
    const newSources = new Set<string>();

    for (const { s, i } of fresh) {
      const at = i.publishedAt.getTime();
      const match = s.id === 'sebi' ? undefined : recent.find((r) => Math.abs(r.at - at) < 48 * 3600e3 && sameStory(r.headline, i.headline, r.publisher === s.publisher));
      let storyId = match?.storyId;
      let createdStory = false;
      if (!storyId) {
        const c = sortCategory(i, s.category);
        if (!c.category && s.kind === 'official') c.category = 'public';
        storyId = crypto.randomUUID();
        createdStory = true;
        must(await db.from('stories').insert({ id: storyId, headline: i.headline, category: c.category, category_by: c.by, places: findPlaces(`${i.headline} ${i.body.slice(0, 600)}`, INDIAN.test(s.publisher)), first_seen: i.publishedAt.toISOString(), last_changed: i.publishedAt.toISOString() }));
      }
      const { data, error } = await db.from('articles').upsert({
        story_id: storyId, source_id: s.id, item_key: i.key, url: i.url, headline: i.headline, body: i.body, raw_html: i.rawHtml,
        author: i.author, publisher_section: i.section, published_at: i.publishedAt.toISOString(), fingerprint: i.fingerprint, image_url: i.image,
      }, { onConflict: 'item_key', ignoreDuplicates: true }).select('id');
      if (error || !data?.length) {
        if (createdStory) await db.from('stories').delete().eq('id', storyId);
        if (error) console.error('Could not store item', s.id, error.message);
        continue;
      }
      if (createdStory) result.stories++;
      result.added++;
      touched.add(storyId);
      newSources.add(s.id);
      recent.unshift({ storyId, headline: i.headline, at, publisher: s.publisher });
    }

    // Refresh each changed story's counts and position.
    const ids = [...touched];
    for (let n = 0; n < ids.length; n += 80) {
      const rows = must(await db.from('articles').select('story_id,headline,published_at,sources(publisher,kind),article_versions(seen_at)').in('story_id', ids.slice(n, n + 80))) as any[];
      await Promise.all(ids.slice(n, n + 80).map(async (id) => {
        const mine = rows.filter((r) => r.story_id === id);
        if (!mine.length) return;
        const latest = Math.max(...mine.flatMap((r) => [Date.parse(r.published_at), ...r.article_versions.map((v: any) => Date.parse(v.seen_at))]));
        await db.from('stories').update({
          article_count: mine.length, publisher_count: new Set(mine.map((r) => r.sources.publisher)).size,
          has_official: mine.some((r) => r.sources.kind === 'official'), last_changed: new Date(latest).toISOString(),
        }).eq('id', id);
      }));
    }

    const now = new Date().toISOString();
    await Promise.all(fetched.map(({ s, patch }) => db.from('sources').update({ ...patch, ...(newSources.has(s.id) ? { last_new_item: now } : {}) }).eq('id', s.id)));

    // AI sorts only what the publisher's own section could not, ten to a request, at most two requests a run.
    if (aiReady() && Date.now() - started < 45000) {
      const waiting = must(await db.from('stories').select('id,headline').is('category', null).order('last_changed', { ascending: false }).limit(20)) as { id: string; headline: string }[];
      if (waiting.length >= 5) for (let n = 0; n < waiting.length; n += 10) {
        const batch = waiting.slice(n, n + 10);
        try {
          const cats = await sortWithAi(batch.map((b) => b.headline));
          for (const [k, c] of cats.entries()) {
            if (!c) continue;
            if (c === 'none') await db.from('stories').update({ category: 'none', category_by: 'ai' }).eq('id', batch[k].id);
            else { await db.from('stories').update({ category: c, category_by: 'ai' }).eq('id', batch[k].id); result.sortedByAi++; }
          }
        } catch { break; }
      }
    }
    await db.from('settings').upsert({ key: 'last_collect', value: { at: now, ...result } });
    return result;
  } finally {
    await db.from('settings').delete().eq('key', 'collecting');
  }
}

