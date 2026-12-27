import 'server-only';
import { cache } from 'react';
import { adminDb } from './supabase';

export type Prefs = { mutes: string[]; notify: { on: boolean; time: string } };
const BASE: Prefs = { mutes: [], notify: { on: false, time: '07:00' } };

export async function readSetting<T>(key: string): Promise<T | null> {
  return ((await adminDb().from('settings').select('value').eq('key', key).maybeSingle()).data?.value as T | undefined) ?? null;
}
export async function writeSetting(key: string, value: unknown) {
  const { error } = await adminDb().from('settings').upsert({ key, value });
  if (error) throw new Error(error.message);
}
export const getPrefs = cache(async (): Promise<Prefs> => { const p = await readSetting<Partial<Prefs>>('prefs'); return { ...BASE, ...p, notify: { ...BASE.notify, ...p?.notify } }; });
export const savePrefs = async (change: Partial<Prefs>) => writeSetting('prefs', { ...(await getPrefs()), ...change });

/** True when a headline or summary mentions something you muted, as a whole word. */
export function isMuted(text: string, mutes: string[]): boolean {
  return mutes.some((m) => new RegExp(`(^|[^\\p{L}\\p{N}])${m.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^\\p{L}\\p{N}])`, 'iu').test(text));
}
