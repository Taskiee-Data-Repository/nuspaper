import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { adminDb, must } from './supabase';

export type StoryCard = {
  id: string; headline: string; category: string | null; places: string[]; last_changed: string; first_seen: string;
  article_count: number; publisher_count: number; has_official: boolean; excerpt: string; publisher: string; saved: boolean;
};
const CARD = 'id,headline,category,places,last_changed,first_seen,article_count,publisher_count,has_official,articles(headline,excerpt,published_at,sources(publisher,kind)),saved_stories(story_id)';

export type Filter = { when?: string; category?: string; place?: string; ids?: string[]; limit?: number; offset?: number; sinceHours?: number };

/** Start of a day in India, as UTC. */
export function istDay(daysAgo = 0, now = new Date()): Date {
  const ist = new Date(now.getTime() + 330 * 60000);
  return new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate() - daysAgo) - 330 * 60000);
}

function toCard(r: any): StoryCard {
  const lead = r.articles.find((a: any) => a.headline === r.headline) ?? r.articles[0];
  const saved = Array.isArray(r.saved_stories) ? r.saved_stories.length > 0 : !!r.saved_stories;
  return { ...r, excerpt: lead?.excerpt ?? '', publisher: lead?.sources?.publisher ?? '', saved };
}

export async function listStories(db: SupabaseClient, f: Filter): Promise<StoryCard[]> {
  if (f.ids && !f.ids.length) return [];
  let q = db.from('stories').select(CARD).order('last_changed', { ascending: false }).order('id').range(f.offset ?? 0, (f.offset ?? 0) + (f.limit ?? 30) - 1);
  if (f.ids) q = q.in('id', f.ids.slice(0, 100));
  else q = f.category ? q.eq('category', f.category) : q.or('category.is.null,category.neq.none');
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
};

/** Every report on a story, with the publisher's newest text first and older text kept in versions. */
export async function storyReports(db: SupabaseClient, id: string): Promise<StoryReport[]> {
  const rows = must(await db.from('articles').select('id,url,headline,body,author,publisher_section,published_at,fingerprint,sources(publisher,kind,terms),article_versions(headline,body,seen_at,fingerprint)').eq('story_id', id).order('published_at')) as any[];
  return rows.map((r) => {
    const later = [...r.article_versions].sort((a: any, b: any) => (a.seen_at < b.seen_at ? 1 : -1));
    const first = { headline: r.headline, body: r.body, seen_at: r.published_at, fingerprint: r.fingerprint };
    const newest = later[0] ?? first;
    return { ...r, headline: newest.headline, body: newest.body, fingerprint: newest.fingerprint, publisher: r.sources.publisher, kind: r.sources.kind, terms: r.sources.terms, versions: later.length ? [...later.slice(1), first] : [] };
  });
}

export async function lastCollect() {
  const { data } = await adminDb().from('settings').select('value').eq('key', 'last_collect').maybeSingle();
  return (data?.value as { at: string; added: number; feedsFailed: string[] } | undefined) ?? null;
}
