import 'server-only';
import { adminDb, must } from './supabase';

/** One page of your notepad. Kept in the settings table, so no database change is needed, and it is in the weekly backup. */
export type PadStory = { id: string; headline: string };
export type PadPage = { id: string; text: string; pinned: boolean; stories: PadStory[]; updated: string };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LONGEST = 60000, MOST = 500;
export const isPadId = (v: unknown): v is string => typeof v === 'string' && UUID.test(v);

const shape = (r: { key: string; value: Partial<PadPage> }): PadPage => ({ id: r.key.slice(4), text: String(r.value.text ?? ''), pinned: !!r.value.pinned, stories: Array.isArray(r.value.stories) ? r.value.stories : [], updated: String(r.value.updated ?? '') });
export async function readPad(id?: string): Promise<PadPage[]> {
  const q = adminDb().from('settings').select('key,value');
  const rows = must(await (id ? q.eq('key', `pad:${id}`) : q.like('key', 'pad:%').limit(MOST))) as { key: string; value: Partial<PadPage> }[];
  return rows.map(shape).sort((a, b) => Number(b.pinned) - Number(a.pinned) || (a.updated < b.updated ? 1 : -1));
}
/** "base" is the version this device started from. If another device saved since, nothing is overwritten: this becomes its own page. */
export async function writePad(p: PadPage, base: string): Promise<{ page: PadPage; split: boolean }> {
  if (!isPadId(p.id)) throw new Error('That page could not be found');
  if (typeof p.text !== 'string' || p.text.length > LONGEST) throw new Error('This page is full. Start a new page to keep writing.');
  const now = (await readPad(p.id))[0];
  const split = !!now && now.updated !== base && now.text !== p.text;
  const page: PadPage = {
    id: split ? crypto.randomUUID() : p.id, text: p.text, pinned: !!p.pinned, updated: new Date().toISOString(),
    stories: (Array.isArray(p.stories) ? p.stories : []).filter((s) => isPadId(s?.id)).slice(0, 30).map((s) => ({ id: s.id, headline: String(s.headline ?? '').slice(0, 300) })),
  };
  const { id, ...value } = page;
  const { error } = await adminDb().from('settings').upsert({ key: `pad:${id}`, value });
  if (error) throw new Error('The page could not be saved.');
  return { page, split };
}
export async function removePad(id: string) { if (isPadId(id)) must(await adminDb().from('settings').delete().eq('key', `pad:${id}`).select('key')); }
