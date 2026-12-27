import 'server-only';
import { asColour, type Colour } from './marks';
import { adminDb, must } from './supabase';

// A highlight's colour sits in the settings table, one row each, so no database change is needed. Yellow is not stored.
export async function setColour(note: string, colour: Colour) {
  const t = adminDb().from('settings');
  const { error } = colour === 'yellow' ? await t.delete().eq('key', `hl:${note}`) : await t.upsert({ key: `hl:${note}`, value: colour });
  if (error) throw new Error(error.message);
}
export async function coloursOf(notes: string[]): Promise<Map<string, Colour>> {
  const out = new Map<string, Colour>();
  for (let i = 0; i < notes.length; i += 80) for (const r of must(await adminDb().from('settings').select('key,value').in('key', notes.slice(i, i + 80).map((n) => `hl:${n}`))) as { key: string; value: unknown }[]) out.set(r.key.slice(3), asColour(r.value));
  return out;
}
