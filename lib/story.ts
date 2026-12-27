import 'server-only';
import { notFound } from 'next/navigation';
import { storyFingerprint } from './analysis';
import { storyReports } from './data';
import { readStoryNow } from './prepare';
import { must, requireOwner } from './supabase';
import type { AnalysisRow } from './types';

export async function loadStory(id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const db = await requireOwner();
  const { data: story } = await db.from('stories').select('id,headline,title,state,lead_id,words,last_changed,category,category_by,has_official,publisher_count,article_count,saved_stories(story_id)').eq('id', id).maybeSingle();
  if (!story) notFound();
  let state = story.state as string;
  if (state === 'waiting') { await readStoryNow(id); state = (await db.from('stories').select('state').eq('id', id).single()).data?.state ?? state; }
  const reports = await storyReports(db, id);
  if (!reports.length) notFound();
  const rows = (must(await db.from('analyses').select('*').eq('story_id', id).neq('status', 'working').order('started_at', { ascending: false })) as AnalysisRow[]).filter((r) => r.payload?.v === 2);
  const full = reports.filter((r) => r.complete);
  const print = storyFingerprint(full);
  const current = rows.find((r) => r.source_fingerprint === print) ?? null;
  // An older version stays readable while a new one is written from newer reports.
  const row = current ?? rows.find((r) => r.status !== 'removed') ?? null;
  const lead = reports.find((r) => r.id === story.lead_id) ?? full[0] ?? reports[0];
  return { story: { ...story, headline: (story.title ?? lead.headline) as string }, reports, lead, complete: full.length > 0, row, removed: current?.status === 'removed', needsWriting: full.length > 0 && !current };
}
