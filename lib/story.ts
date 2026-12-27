import 'server-only';
import { notFound } from 'next/navigation';
import { storyFingerprint } from './analysis';
import { storyReports } from './data';
import type { Mark } from './marks';
import { coloursOf } from './mark-store';
import { readStoryNow } from './prepare';
import { must, requireOwner } from './supabase';
import type { AnalysisRow } from './types';

export async function loadStory(id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const db = await requireOwner();
  const { data: story } = await db.from('stories').select('id,headline,title,state,lead_id,words,last_changed,category,category_by,has_official,publisher_count,article_count,saved_stories(story_id),notes(id,quote,note,created_at)').eq('id', id).maybeSingle();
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
  const row = current ?? rows[0] ?? null;
  const kept = ((story.notes ?? []) as { id: string; quote: string | null; note: string }[]).filter((n) => n.quote);
  const colours = await coloursOf(kept.map((n) => n.id));
  const marks: Mark[] = kept.map((n) => ({ id: n.id, quote: n.quote!, note: n.note, colour: colours.get(n.id) ?? 'yellow' }));
  const lead = reports.find((r) => r.id === story.lead_id) ?? full[0] ?? reports[0];
  return { story: { ...story, headline: (story.title ?? lead.headline) as string }, reports, lead, marks, complete: full.length > 0, row, needsWriting: full.length > 0 && !current };
}
