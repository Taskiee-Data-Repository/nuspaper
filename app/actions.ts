'use server';

import { revalidatePath } from 'next/cache';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { AiError, DEFAULT_LIMITS } from '@/lib/ai';
import { finishedStory, FINISHED, type Step } from '@/lib/edition';
import { asColour } from '@/lib/marks';
import { setColour } from '@/lib/mark-store';
import { answerAboutStory, answerQuestion } from '@/lib/analysis';
import { collectNews } from '@/lib/collect';
import { listCollections } from '@/lib/collections';
import { listStories, searchStories, storyReports } from '@/lib/data';
import { when } from '@/lib/format';
import { paperBySlug } from '@/lib/papers';
import { readPad, removePad, writePad, type PadPage } from '@/lib/pad';
import { getPrefs, savePrefs } from '@/lib/prefs';
import { listEditions } from '@/lib/print-server';
import { adminDb, must, requireOwner, userDb } from '@/lib/supabase';
import type { Answer } from '@/lib/types';

export type Result = { ok: true; message?: string } | { ok: false; message: string };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const id = (v: unknown) => { const s = String(v ?? ''); if (!UUID.test(s)) throw new Error('That item could not be found'); return s; };
const words = (v: unknown, max: number) => String(v ?? '').trim().slice(0, max);

export async function signIn(_: unknown, form: FormData): Promise<{ message: string; email?: string }> {
  const db = await userDb();
  const { error } = await db.auth.signInWithPassword({ email: words(form.get('email'), 200), password: String(form.get('password') ?? '') });
  if (error) return { email: words(form.get('email'), 200), message: /invalid/i.test(error.message) ? 'That email or password is not right.' : /JSON|fetch failed/i.test(error.message) ? 'Supabase could not be reached. Check NEXT_PUBLIC_SUPABASE_URL in Vercel, then redeploy.' : error.message };
  redirect('/');
}
/** Goes to Google and comes back to /auth/callback. Only the owner's own address is let in. */
export async function signInGoogle() {
  const h = await headers();
  const host = h.get('x-forwarded-host') ?? h.get('host') ?? '';
  const site = `${h.get('x-forwarded-proto') ?? (/^localhost/.test(host) ? 'http' : 'https')}://${host}`;
  const { data, error } = await (await userDb()).auth.signInWithOAuth({ provider: 'google', options: { redirectTo: `${site}/auth/callback`, queryParams: { prompt: 'select_account' } } });
  redirect(error || !data.url ? '/login?google=failed' : data.url);
}
export async function signOut() {
  await (await userDb()).auth.signOut();
  redirect('/login');
}

export async function collectNow(): Promise<Result> {
  await requireOwner();
  try {
    const r = await collectNews();
    revalidatePath('/', 'layout');
    if (r.note) return { ok: true, message: r.note };
    return { ok: true, message: `${r.added} new, ${r.feedsOk} feeds read${r.feedsFailed.length ? `, ${r.feedsFailed.length} not reached` : ''}` };
  } catch (e) { return { ok: false, message: `News could not be collected: ${(e as Error).message}` }; }
}

export async function bookmarkChoices(storyId: string) {
  await requireOwner();
  const [list, { data }] = await Promise.all([listCollections(), adminDb().from('saved_stories').select('collection_id').eq('story_id', id(storyId)).maybeSingle()]);
  return { list, saved: !!data, current: (data?.collection_id ?? null) as string | null };
}
/** Saves a story in the chosen collection, creating it first when a new name is given. */
export async function bookmark(storyId: string, what: { collection?: string; create?: string; remove?: boolean }): Promise<Result> {
  await requireOwner();
  const db = adminDb();
  const story = id(storyId);
  if (what.remove) {
    const { error } = await db.from('saved_stories').delete().eq('story_id', story);
    if (error) return { ok: false, message: 'The bookmark could not be removed.' };
  } else {
    let collection = what.collection ? id(what.collection) : '';
    const name = words(what.create, 60).replace(/\s+/g, ' ');
    if (!collection && name) {
      const same = (await listCollections()).find((c) => c.name.toLowerCase() === name.toLowerCase());
      if (same) collection = same.id;
      else {
        const { data, error } = await db.from('collections').insert({ name }).select('id').single();
        if (error) return { ok: false, message: 'The collection could not be created.' };
        collection = data.id;
      }
    }
    if (!collection) return { ok: false, message: 'Choose a collection first.' };
    const { error } = await db.from('saved_stories').upsert({ story_id: story, collection_id: collection }, { onConflict: 'story_id' });
    if (error) return { ok: false, message: 'The bookmark could not be saved.' };
  }
  revalidatePath('/library');
  return { ok: true };
}
/** Deletes the collection only. Its stories stay saved. */
export async function deleteCollection(form: FormData) {
  await requireOwner();
  must(await adminDb().from('collections').delete().eq('id', id(form.get('id'))));
  revalidatePath('/library');
  redirect('/library');
}

export async function addNote(storyId: string, quote: string, note: string): Promise<Result> {
  await requireOwner();
  const q = words(quote, 2000), n = words(note, 4000);
  if (!q && !n) return { ok: false, message: 'Select some text or write a note first.' };
  const { error } = await adminDb().from('notes').insert({ story_id: id(storyId), quote: q || null, note: n });
  if (error) return { ok: false, message: 'The note could not be saved.' };
  revalidatePath('/library');
  return { ok: true, message: 'Saved to your library' };
}
export async function addHighlight(storyId: string, quote: string, colour: string): Promise<{ ok: true; id: string } | { ok: false; message: string }> {
  await requireOwner();
  const q = words(quote, 2000);
  if (!q) return { ok: false, message: 'Select some words first.' };
  const { data, error } = await adminDb().from('notes').insert({ story_id: id(storyId), quote: q, note: '' }).select('id').single();
  if (error) return { ok: false, message: 'The highlight could not be saved.' };
  if (asColour(colour) !== 'yellow') await setColour(data.id, asColour(colour));
  revalidatePath('/library');
  return { ok: true, id: data.id };
}
export async function recolour(note: string, colour: string): Promise<Result> {
  await requireOwner();
  try { await setColour(id(note), asColour(colour)); } catch { return { ok: false, message: 'The colour could not be changed.' }; }
  revalidatePath('/library');
  return { ok: true };
}
/** Removes the highlight. If you wrote a note with it, the note stays. */
export async function dropHighlight(note: string): Promise<Result> {
  await requireOwner();
  const n = id(note), db = adminDb();
  const { data } = await db.from('notes').select('note').eq('id', n).maybeSingle();
  const { error } = data?.note ? await db.from('notes').update({ quote: null }).eq('id', n) : await db.from('notes').delete().eq('id', n);
  if (error) return { ok: false, message: 'The highlight could not be removed.' };
  await setColour(n, 'yellow').catch(() => {});
  revalidatePath('/library');
  return { ok: true };
}
export async function deleteNote(form: FormData) {
  await requireOwner();
  await setColour(id(form.get('id')), 'yellow').catch(() => {});
  must(await adminDb().from('notes').delete().eq('id', id(form.get('id'))));
  revalidatePath('/library');
}
export async function saveProgress(storyId: string, progress: number): Promise<Step | null> {
  await requireOwner();
  const db = adminDb();
  // Opening a story again never undoes what you had read.
  const { data } = await db.from('reading').select('progress').eq('story_id', id(storyId)).maybeSingle();
  const now = Math.max(data?.progress ?? 0, Math.min(100, Math.max(0, Math.round(Number(progress) || 0))));
  await db.from('reading').upsert({ story_id: id(storyId), progress: now, updated_at: new Date().toISOString() });
  // Reading must never fail because of the game.
  return now >= FINISHED && (data?.progress ?? 0) < FINISHED ? finishedStory(id(storyId)).catch(() => null) : null;
}

export async function follow(form: FormData) {
  await requireOwner();
  const label = words(form.get('label'), 60);
  if (label.length < 2) return;
  const kind = ['company', 'industry', 'topic'].includes(String(form.get('kind'))) ? String(form.get('kind')) : 'company';
  const terms = [label, ...words(form.get('other'), 200).split(',')].map((t) => t.trim()).filter((t) => t.length > 2).slice(0, 8);
  if (!terms.length) return;
  await adminDb().from('follows').upsert({ label, kind, terms }, { onConflict: 'label' });
  revalidatePath('/explore');
}
export async function unfollow(form: FormData) {
  await requireOwner();
  must(await adminDb().from('follows').delete().eq('id', id(form.get('id'))));
  revalidatePath('/explore');
  redirect('/explore');
}

export async function ask(question: string, mode: 'quick' | 'deep'): Promise<{ ok: true; answer: Answer } | { ok: false; message: string }> {
  await requireOwner();
  const q = words(question, 400);
  if (q.length < 4) return { ok: false, message: 'Type a question first.' };
  const m = mode === 'deep' ? 'deep' : 'quick';
  const db = adminDb();
  // The same question within six hours reuses the saved answer.
  const { data: old } = await db.from('questions').select('answer').eq('question', q).eq('mode', m).gte('created_at', new Date(Date.now() - 6 * 3600e3).toISOString()).order('created_at', { ascending: false }).limit(1).maybeSingle();
  if (old) return { ok: true, answer: old.answer as Answer };
  try {
    const { answer, provider, model } = await answerQuestion(q, m);
    if (answer.found) await db.from('questions').insert({ question: q, mode: m, answer, provider, model });
    revalidatePath('/ask');
    return { ok: true, answer };
  } catch (e) { return { ok: false, message: e instanceof AiError ? `${e.message} Search still works in Explore.` : 'The question could not be answered. Please try again.' }; }
}

export async function askStory(storyId: string, question: string, before: { q: string; a: string }[]): Promise<{ ok: true; answer: Answer } | { ok: false; message: string }> {
  await requireOwner();
  const q = words(question, 400);
  if (q.length < 3) return { ok: false, message: 'Type a question first.' };
  const earlier = (Array.isArray(before) ? before : []).slice(-2).map((x) => ({ q: words(x?.q, 400), a: words(x?.a, 900) }));
  try {
    const reports = (await storyReports(adminDb(), id(storyId))).sort((a, b) => b.words - a.words);
    return { ok: true, answer: await answerAboutStory(storyId, reports, q, earlier) };
  } catch (e) { return { ok: false, message: e instanceof AiError ? e.message : 'The question could not be answered. Please try again.' }; }
}

export async function quickFind(q: string): Promise<{ id: string; headline: string; publisher: string; when: string; image: string | null }[]> {
  const db = await requireOwner();
  const text = words(q, 100);
  if (text.length < 2) return [];
  const ids = await searchStories(db, text, 24);
  const found = await listStories(db, { ids, limit: 24 });
  return ids.flatMap((x) => found.filter((f) => f.id === x)).slice(0, 7).map((s) => ({ id: s.id, headline: s.headline, publisher: s.publisher, when: when(s.last_changed), image: s.image_url }));
}
export async function mute(term: string): Promise<Result> {
  await requireOwner();
  const t = words(term, 50).replace(/\s+/g, ' ');
  if (t.length < 2) return { ok: false, message: 'Type at least two letters.' };
  const { mutes } = await getPrefs();
  if (mutes.length >= 60) return { ok: false, message: 'You have muted 60 topics, which is the most allowed.' };
  if (!mutes.some((m) => m.toLowerCase() === t.toLowerCase())) await savePrefs({ mutes: [...mutes, t] });
  revalidatePath('/', 'layout');
  return { ok: true, message: `Stories about ${t} are now hidden` };
}
export async function unmute(form: FormData) {
  await requireOwner();
  const t = String(form.get('term') ?? '');
  await savePrefs({ mutes: (await getPrefs()).mutes.filter((m) => m !== t) });
  revalidatePath('/', 'layout');
}
export async function saveNotify(on: boolean, time: string): Promise<Result> {
  await requireOwner();
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return { ok: false, message: 'Choose a time first.' };
  await savePrefs({ notify: { on, time } });
  return { ok: true };
}
export async function editionDates(paper: string): Promise<string[]> {
  await requireOwner();
  return paperBySlug(paper) ? (await listEditions(paper)).map((e) => e.date) : [];
}

export async function setFeedActive(form: FormData) {
  await requireOwner();
  must(await adminDb().from('sources').update({ active: form.get('active') === '1', fail_count: 0, etag: null, last_modified: null }).eq('id', words(form.get('id'), 60)));
  revalidatePath('/usage');
}
export async function saveLimits(form: FormData) {
  await requireOwner();
  const n = (k: keyof typeof DEFAULT_LIMITS, max: number) => { const v = Math.floor(Number(form.get(k))); return Number.isFinite(v) && v >= 0 ? Math.min(v, max) : DEFAULT_LIMITS[k]; };
  must(await adminDb().from('settings').upsert({ key: 'limits', value: { deep: n('deep', 10000), light: n('light', 100000), groq: n('groq', 100000) } }));
  revalidatePath('/', 'layout');
}

// ---------------------------------------------------------------- notepad. Nothing here is ever sent to an AI.
export async function padPages(): Promise<PadPage[]> { await requireOwner(); return readPad(); }
export async function padSave(page: PadPage, base: string): Promise<{ ok: true; page: PadPage; split: boolean } | { ok: false; message: string }> {
  await requireOwner();
  try { return { ok: true, ...(await writePad(page, String(base ?? ''))) }; } catch (e) { return { ok: false, message: (e as Error).message }; }
}
export async function padDelete(page: string): Promise<void> { await requireOwner(); await removePad(id(page)); }
