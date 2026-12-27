import 'server-only';
import { adminDb, must } from './supabase';

export type Collection = { id: string; name: string; stories: number };
// The first version came with these. They are removed once, unless a story was already put in them.
const READY_MADE = ['CFA preparation', 'Corporate finance', 'Indian economy', 'Global markets'];

/** Only the collections you made yourself. */
export async function listCollections(): Promise<Collection[]> {
  const db = adminDb();
  const [{ data: marker }, cols, saved] = await Promise.all([
    db.from('settings').select('key').eq('key', 'own_collections').maybeSingle(),
    db.from('collections').select('id,name').order('created_at', { ascending: false }).order('name'),
    db.from('saved_stories').select('collection_id').not('collection_id', 'is', null).limit(5000),
  ]);
  const used = must(saved) as { collection_id: string }[];
  let list = (must(cols) as { id: string; name: string }[]).map((c) => ({ ...c, stories: used.filter((s) => s.collection_id === c.id).length }));
  if (!marker) {
    const drop = list.filter((c) => READY_MADE.includes(c.name) && !c.stories);
    if (drop.length) must(await db.from('collections').delete().in('id', drop.map((c) => c.id)));
    list = list.filter((c) => !drop.includes(c));
    await db.from('settings').upsert({ key: 'own_collections', value: true });
  }
  return list;
}
