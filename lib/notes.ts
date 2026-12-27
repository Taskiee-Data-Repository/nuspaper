import 'server-only';
import { longDate } from './format';
import { adminDb, must } from './supabase';

export type NoteStory = { id: string; headline: string; publisher: string; date: string; url: string | null; notes: { quote: string | null; note: string }[] };
/** One collection, or everything with notes, ready for a document. Only your notes and highlights, not whole articles. */
export async function loadNotes(collection: string | null): Promise<{ title: string; items: NoteStory[] }> {
  const db = adminDb();
  const one = collection && /^[0-9a-f-]{36}$/i.test(collection) ? collection : null;
  const name = one ? ((await db.from('collections').select('name').eq('id', one).maybeSingle()).data?.name as string | undefined) : undefined;
  const ids = one
    ? (must(await db.from('saved_stories').select('story_id').eq('collection_id', one).order('saved_at', { ascending: false }).limit(300)) as { story_id: string }[]).map((r) => r.story_id)
    : [...new Set((must(await db.from('notes').select('story_id').order('created_at', { ascending: false }).limit(500)) as { story_id: string }[]).map((r) => r.story_id))].slice(0, 300);
  if (!ids.length) return { title: name ?? 'Highlights and notes', items: [] };
  const rows = must(await db.from('stories').select('id,headline,title,lead_id,articles(id,url,published_at,sources(publisher)),notes(quote,note,created_at)').in('id', ids)) as any[];
  return {
    title: name ?? 'Highlights and notes',
    items: ids.flatMap((id) => {
      const s = rows.find((r) => r.id === id);
      if (!s) return [];
      const a = s.articles.find((x: any) => x.id === s.lead_id) ?? s.articles[0];
      return [{ id, headline: s.title ?? s.headline, publisher: a?.sources?.publisher ?? '', date: a ? `${longDate(new Date(a.published_at)).replace(/^\w+, /, '')} ${new Date(a.published_at).getFullYear()}` : '', url: a && /^https?:/.test(a.url) ? a.url : null, notes: [...s.notes].sort((x: any, y: any) => (x.created_at < y.created_at ? -1 : 1)) }];
    }),
  };
}
