import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { listStories, type StoryCard } from './data';
import { score } from './prepare';
import { getPrefs, isMuted, readSetting, writeSetting } from './prefs';
import { paperDay, pickFive, streakOf, weekOf } from './streak';
import { adminDb, must } from './supabase';

export const FINISHED = 90;
type Day = { ids: string[]; done: string | null };
export type Edition5 = { day: string; stories: StoryCard[]; read: number; done: boolean; streak: number; best: number; week: ReturnType<typeof weekOf> };

async function doneDays(): Promise<Set<string>> {
  const rows = must(await adminDb().from('settings').select('key,value').like('key', 'day:%').order('key', { ascending: false }).limit(400)) as { key: string; value: Day }[];
  return new Set(rows.filter((r) => r.value.done).map((r) => r.key.slice(4)));
}
const summary = (done: Set<string>, day: string) => { const s = streakOf(done, day); return { streak: s.days, best: s.best, week: weekOf(done, day) }; };

/** Today's five. They are chosen once, the first time the front page opens with enough unread stories, and then stay the same. */
export async function todaysFive(db: SupabaseClient, all: StoryCard[]): Promise<Edition5 | null> {
  const day = paperDay();
  let saved = await readSetting<Day>(`day:${day}`), stories: StoryCard[] = [];
  if (saved) { const found = await listStories(db, { ids: saved.ids, limit: 10 }); const { mutes } = await getPrefs(); stories = saved.ids.flatMap((id) => found.filter((s) => s.id === id && (s.read >= FINISHED || !isMuted(`${s.headline} ${s.excerpt}`, mutes)))); }
  if (!saved || (!saved.done && stories.length < saved.ids.length)) {
    const fresh = all.filter((s) => s.state === 'complete' && s.words >= 80 && s.read < FINISHED && !stories.some((x) => x.id === s.id) && Date.now() - Date.parse(s.last_changed) < 36 * 3600e3)
      .sort((a, b) => score(b) - score(a) || (a.last_changed < b.last_changed ? 1 : -1));
    // A story that has since been removed, or is about a topic you hid, is replaced.
    const add = saved ? fresh.slice(0, saved.ids.length - stories.length) : pickFive(fresh);
    if (!saved && add.length < 5) return null;
    stories = [...stories, ...add];
    if (!stories.length) return null;
    saved = { ids: stories.map((s) => s.id), done: null };
    await writeSetting(`day:${day}`, saved);
  }
  const read = stories.filter((s) => s.read >= FINISHED).length;
  // Covers a finish that was not recorded at the time, for example after a lost connection.
  if (!saved.done && read === stories.length) { saved = { ids: stories.map((s) => s.id), done: new Date().toISOString() }; await writeSetting(`day:${day}`, saved); }
  return { day, stories, read, done: !!saved.done, ...summary(await doneDays(), day) };
}

export type Step = { read: number; total: number; done: boolean; streak: number; next: { id: string; headline: string } | null };
/** Called when a story has been read to the end. Says how today's five stand, or null if it is not one of them. */
export async function finishedStory(id: string): Promise<Step | null> {
  const day = paperDay(), d = await readSetting<Day>(`day:${day}`);
  if (!d?.ids.includes(id) || d.done) return null;
  const db = adminDb();
  const [rows, names] = await Promise.all([
    db.from('reading').select('story_id').in('story_id', d.ids).gte('progress', FINISHED), db.from('stories').select('id,headline,title').in('id', d.ids)]);
  const read = new Set((must(rows) as { story_id: string }[]).map((r) => r.story_id)), left = d.ids.filter((x) => !read.has(x));
  const here = (must(names) as { id: string; headline: string; title: string | null }[]);
  const next = left.flatMap((x) => here.filter((s) => s.id === x))[0];
  const done = !left.length;
  if (done) await writeSetting(`day:${day}`, { ids: d.ids, done: new Date().toISOString() });
  return { read: d.ids.length - left.length, total: d.ids.length, done, streak: done ? summary(await doneDays(), day).streak : 0, next: next ? { id: next.id, headline: next.title ?? next.headline } : null };
}
