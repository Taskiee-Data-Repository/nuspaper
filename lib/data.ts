import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { blockText, languageOf, type Block } from './page';
import { adminDb, must } from './supabase';

export type StoryCard = {
  id: string; headline: string; category: string | null; places: string[]; last_changed: string; first_seen: string; state: 'waiting' | 'complete' | 'headline' | 'hidden';
  article_count: number; publisher_count: number; has_official: boolean; excerpt: string; publisher: string; url: string; image_url: string | null; words: number; saved: boolean;
  /** Set when the card stands for one publisher's own report. */
  article?: string; full?: boolean; printPage?: string;
};
const CARD = 'id,headline,title,deck,state,lead_id,image_url,words,category,places,last_changed,first_seen,article_count,publisher_count,has_official,articles(id,headline,excerpt,url,published_at,sources(publisher,kind)),saved_stories(story_id)';

export type Filter = { when?: string; category?: string; place?: string; ids?: string[]; limit?: number; offset?: number; sinceHours?: number; state?: 'complete' | 'headline' | 'any' };

/** Start of a day in India, as UTC. */
export function istDay(daysAgo = 0, now = new Date()): Date {
  const ist = new Date(now.getTime() + 330 * 60000);
  return new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate() - daysAgo) - 330 * 60000);
}

function toCard(r: any): StoryCard {
  const lead = r.articles.find((a: any) => a.id === r.lead_id) ?? r.articles.find((a: any) => a.headline === r.headline) ?? r.articles[0];
  const saved = Array.isArray(r.saved_stories) ? r.saved_stories.length > 0 : !!r.saved_stories;
  return { ...r, headline: r.title ?? r.headline, excerpt: r.deck ?? lead?.excerpt ?? '', publisher: lead?.sources?.publisher ?? '', url: lead?.url ?? '', saved };
}

export async function listStories(db: SupabaseClient, f: Filter): Promise<StoryCard[]> {
  if (f.ids && !f.ids.length) return [];
  let q = db.from('stories').select(CARD).order('last_changed', { ascending: false }).order('id').range(f.offset ?? 0, (f.offset ?? 0) + (f.limit ?? 30) - 1);
  if (f.ids) q = q.in('id', f.ids.slice(0, 100));
  else q = f.category ? q.eq('category', f.category) : q.or('category.is.null,category.neq.none');
  // Only finished, English articles by default.
  if (f.state === 'any' || f.ids) q = q.neq('state', 'hidden');
  else q = q.eq('state', f.state ?? 'complete');
  // Uploaded papers stay in their own section. Search and links still find them.
  if (!f.ids) q = q.not('places', 'cs', '{Print}');
  if (f.place) q = q.contains('places', [f.place]);
  if (f.when === 'today') q = q.gte('last_changed', istDay(0).toISOString());
  if (f.when === 'yesterday') q = q.gte('last_changed', istDay(1).toISOString()).lt('last_changed', istDay(0).toISOString());
  if (f.when === 'week') q = q.gte('last_changed', istDay(6).toISOString());
  if (f.sinceHours) q = q.gte('last_changed', new Date(Date.now() - f.sinceHours * 3600e3).toISOString());
  return (must(await q) as any[]).filter((r) => r.articles.length).map(toCard);
}

export async function searchStories(db: SupabaseClient, q: string, max = 60): Promise<string[]> {
  const rows = must(await db.rpc('search_articles', { q, max_rows: max })) as { story_id: string }[];
  return [...new Set(rows.map((r) => r.story_id))];
}
export const orTerms = (terms: string[]) => terms.map((t) => `"${t.replace(/"/g, '')}"`).join(' or ');

export type StoryReport = {
  id: string; url: string; headline: string; body: string; author: string | null; publisher_section: string | null; published_at: string; fingerprint: string;
  publisher: string; kind: string; terms: string; versions: { headline: string; body: string; seen_at: string; fingerprint: string }[];
  complete: boolean; blocks: Block[]; image: string | null; caption: string | null; words: number; pageState: string | null; english: { from: 'publisher' | 'ai'; language: string; url: string | null } | null;
};

/** Every report on a story in English, with the complete text where the publisher allows it. */
export async function storyReports(db: SupabaseClient, id: string): Promise<StoryReport[]> {
  const rows = must(await db.from('articles').select('id,url,headline,body,author,image_url,publisher_section,published_at,fingerprint,sources(publisher,kind,terms),article_versions(headline,body,seen_at,fingerprint),article_pages(*)').eq('story_id', id).order('published_at')) as any[];
  return rows.flatMap((r) => {
    const p = r.article_pages;
    const later = [...r.article_versions].sort((a: any, b: any) => (a.seen_at < b.seen_at ? 1 : -1));
    const first = { headline: r.headline, body: r.body, seen_at: r.published_at, fingerprint: r.fingerprint };
    const newest = later[0] ?? first;
    const english = p?.english_headline ? { from: (p.english_from ?? 'publisher') as 'publisher' | 'ai', language: languageOf(r.headline), url: p.english_url ?? null } : null;
    if (!english && (languageOf(newest.headline) !== 'en' || (p && p.language !== 'en'))) return [];
    const complete = p?.state === 'full';
    return [{
      ...r, headline: p?.english_headline ?? newest.headline, body: complete ? blockText(p.blocks) : newest.body, fingerprint: newest.fingerprint, author: p?.author ?? r.author,
      publisher: r.sources.publisher, kind: r.sources.kind, terms: r.sources.terms, versions: later.length ? [...later.slice(1), first] : [],
      complete, blocks: complete ? p.blocks : [], image: p?.image_url ?? r.image_url, caption: p?.image_caption ?? null, words: complete ? p.words : 0, pageState: p?.state ?? null, english,
    }];
  });
}

export async function relatedStories(db: SupabaseClient, story: { id: string; headline: string; category: string | null }): Promise<StoryCard[]> {
  const names = [...new Set(story.headline.match(/\b[A-Z][\w&-]{2,}/g) ?? [])].slice(1, 7);
  const ids = names.length ? (await searchStories(db, names.join(' or '), 12)).filter((x) => x !== story.id) : [];
  const found = (await listStories(db, { ids: ids.slice(0, 8) })).filter((s) => s.state === 'complete');
  if (found.length >= 4 || !story.category) return found.slice(0, 4);
  const more = (await listStories(db, { category: story.category, limit: 8 })).filter((s) => s.id !== story.id && !found.some((f) => f.id === s.id));
  return [...found, ...more].slice(0, 4);
}

export async function lastCollect() {
  const { data } = await adminDb().from('settings').select('value').eq('key', 'last_collect').maybeSingle();
  return (data?.value as { at: string; added: number; feedsFailed: string[] } | undefined) ?? null;
}

export async function countWaiting(db: SupabaseClient): Promise<number> {
  const { count } = await db.from('stories').select('id', { count: 'exact', head: true }).eq('state', 'waiting').or('category.is.null,category.neq.none').gte('last_changed', new Date(Date.now() - 3 * 86400e3).toISOString());
  return count ?? 0;
}
/** The first checked key point of each story that already has a Nuspaper version, in the order given. */
export async function briefPoints(db: SupabaseClient, stories: StoryCard[]): Promise<{ id: string; text: string }[]> {
  const rows = must(await db.from('analyses').select('story_id,status,started_at,points:payload->points').in('story_id', stories.map((s) => s.id)).neq('status', 'working').order('started_at', { ascending: false })) as { story_id: string; points: { text: string; label: string }[] | null }[];
  return stories.flatMap((s) => { const t = rows.find((r) => r.story_id === s.id && r.points)?.points?.find((p) => p.label === 'fact')?.text; return t ? [{ id: s.id, text: t }] : []; });
}
/** The newest photo in each category, for the Explore page. */
export async function categoryPhotos(db: SupabaseClient): Promise<Record<string, string>> {
  const rows = must(await db.from('stories').select('category,image_url').eq('state', 'complete').not('places', 'cs', '{Print}').not('image_url', 'is', null).order('last_changed', { ascending: false }).limit(200)) as { category: string | null; image_url: string }[];
  const out: Record<string, string> = {};
  for (const r of rows) if (r.category && !out[r.category]) out[r.category] = r.image_url;
  return out;
}

/** Everything collected from one newspaper, newest first, under that paper's own headline and photo. */
export async function listPaper(db: SupabaseClient, publisher: string, f: { print?: boolean; edition?: string; when?: string; category?: string; limit: number; offset: number }): Promise<StoryCard[]> {
  let q = db.from('articles').select('id,headline,excerpt,url,image_url,published_at,publisher_section,sources!inner(publisher,url),article_pages(state,image_url,words,language,english_headline),stories!inner(id,category,places,first_seen,last_changed,state,article_count,publisher_count,has_official,saved_stories(story_id))')
    .eq('sources.publisher', publisher).filter('sources.url', f.print ? 'like' : 'not.like', 'print:%').neq('stories.state', 'hidden').order('published_at', { ascending: false }).order('id').range(f.offset, f.offset + f.limit - 1);
  q = f.category ? q.eq('stories.category', f.category) : q.or('category.is.null,category.neq.none', { referencedTable: 'stories' });
  if (f.when === 'today') q = q.gte('published_at', istDay(0).toISOString());
  if (f.when === 'yesterday') q = q.gte('published_at', istDay(1).toISOString()).lt('published_at', istDay(0).toISOString());
  if (f.when === 'week') q = q.gte('published_at', istDay(6).toISOString());
  if (f.edition) q = q.gte('published_at', `${f.edition}T00:00:00+05:30`).lte('published_at', `${f.edition}T23:59:59+05:30`);
  return (must(await q) as any[]).filter((a) => languageOf(a.headline) === 'en').map((a) => {
    const s = a.stories, page = a.article_pages, full = page?.state === 'full';
    return {
      ...s, headline: a.headline, excerpt: languageOf(a.excerpt) === 'en' ? a.excerpt : '', publisher, url: a.url, image_url: page?.image_url ?? a.image_url, words: full ? page.words : 0,
      first_seen: a.published_at, last_changed: a.published_at, article_count: 1, publisher_count: 1, saved: Array.isArray(s.saved_stories) ? s.saved_stories.length > 0 : !!s.saved_stories, article: a.id, full, printPage: f.print ? a.publisher_section : undefined,
    };
  });
}
