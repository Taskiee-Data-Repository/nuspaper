'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { AiError, DEFAULT_LIMITS } from '@/lib/ai';
import { analyse, answerQuestion, compare, storyFingerprint } from '@/lib/analysis';
import { collectNews } from '@/lib/collect';
import { storyReports } from '@/lib/data';
import { adminDb, must, requireOwner, userDb } from '@/lib/supabase';
import type { Answer } from '@/lib/types';

export type Result = { ok: true; message?: string } | { ok: false; message: string };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const id = (v: unknown) => { const s = String(v ?? ''); if (!UUID.test(s)) throw new Error('That item could not be found'); return s; };
const words = (v: unknown, max: number) => String(v ?? '').trim().slice(0, max);

export async function signIn(_: unknown, form: FormData): Promise<{ message: string }> {
  const db = await userDb();
  const { error } = await db.auth.signInWithPassword({ email: words(form.get('email'), 200), password: String(form.get('password') ?? '') });
  if (error) return { message: /invalid/i.test(error.message) ? 'That email or password is not right.' : /JSON|fetch failed/i.test(error.message) ? 'Supabase could not be reached. Check NEXT_PUBLIC_SUPABASE_URL in Vercel, then redeploy.' : error.message };
  redirect('/');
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

export async function makeAnalysis(storyId: string): Promise<Result> {
  await requireOwner();
  const story = id(storyId);
  const db = adminDb();
  const reports = await storyReports(db, story);
  if (!reports.length) return { ok: false, message: 'This story has no stored article.' };
  const print = storyFingerprint(reports);
  const key = { story_id: story, source_fingerprint: print };
  const now = new Date().toISOString();
  const { data: row } = await db.from('analyses').select('id,status,started_at').match(key).maybeSingle();
  if (row && (row.status === 'unreviewed' || row.status === 'approved')) return { ok: true };
  if (row?.status === 'working' && Date.now() - Date.parse(row.started_at) < 4 * 60000) return { ok: false, message: 'This story is already being analysed. Try again in a minute.' };
  if (row) await db.from('analyses').update({ status: 'working', started_at: now, comparison: null, reviewed_at: null }).eq('id', row.id);
  else {
    const { error } = await db.from('analyses').insert({ ...key, status: 'working', started_at: now });
    if (error) return { ok: false, message: 'This story is already being analysed. Try again in a minute.' };
  }
  try {
    const { data: s } = await db.from('stories').select('category').eq('id', story).single();
    const { value, provider, model } = await analyse(reports, s?.category ?? null);
    must(await db.from('analyses').update({ status: 'unreviewed', payload: value, provider, model }).match(key));
    try { must(await db.from('analyses').update({ comparison: await compare(value) }).match(key)); } catch { /* Compare offers a retry */ }
    revalidatePath(`/story/${story}`);
    return { ok: true };
  } catch (e) {
    await db.from('analyses').delete().match(key);
    return { ok: false, message: e instanceof AiError ? `${e.message} The original article is still here to read.` : 'The analysis could not be made. Please try again.' };
  }
}

export async function runComparison(analysisId: string): Promise<Result> {
  await requireOwner();
  const db = adminDb();
  const { data } = await db.from('analyses').select('id,story_id,payload').eq('id', id(analysisId)).single();
  if (!data) return { ok: false, message: 'That analysis no longer exists.' };
  try {
    must(await db.from('analyses').update({ comparison: await compare(data.payload) }).eq('id', data.id));
    revalidatePath(`/story/${data.story_id}`);
    return { ok: true };
  } catch (e) { return { ok: false, message: (e as Error).message }; }
}

export async function review(analysisId: string, decision: 'approved' | 'removed' | 'unreviewed'): Promise<Result> {
  await requireOwner();
  if (!['approved', 'removed', 'unreviewed'].includes(decision)) return { ok: false, message: 'Unknown choice' };
  const { data, error } = await adminDb().from('analyses').update({ status: decision, reviewed_at: new Date().toISOString() }).eq('id', id(analysisId)).neq('status', 'working').select('story_id').single();
  if (error) return { ok: false, message: 'Your choice could not be saved.' };
  revalidatePath(`/story/${data.story_id}`);
  return { ok: true };
}

export async function toggleSave(storyId: string, save: boolean): Promise<Result> {
  await requireOwner();
  const db = adminDb();
  const { error } = save ? await db.from('saved_stories').upsert({ story_id: id(storyId) }, { onConflict: 'story_id', ignoreDuplicates: true }) : await db.from('saved_stories').delete().eq('story_id', id(storyId));
  if (error) return { ok: false, message: 'The bookmark could not be saved.' };
  revalidatePath('/library');
  return { ok: true };
}
export async function moveToCollection(form: FormData) {
  await requireOwner();
  const c = String(form.get('collection') ?? '');
  must(await adminDb().from('saved_stories').update({ collection_id: c ? id(c) : null }).eq('story_id', id(form.get('story'))));
  revalidatePath('/library');
}
export async function addCollection(form: FormData) {
  await requireOwner();
  const name = words(form.get('name'), 60);
  if (name) await adminDb().from('collections').upsert({ name }, { onConflict: 'name', ignoreDuplicates: true });
  revalidatePath('/library');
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
export async function deleteNote(form: FormData) {
  await requireOwner();
  must(await adminDb().from('notes').delete().eq('id', id(form.get('id'))));
  revalidatePath('/library');
}
export async function saveProgress(storyId: string, progress: number) {
  await requireOwner();
  await adminDb().from('reading').upsert({ story_id: id(storyId), progress: Math.max(0, Math.min(100, Math.round(progress))), updated_at: new Date().toISOString() });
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
