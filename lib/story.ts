import 'server-only';
import { notFound } from 'next/navigation';
import { storyFingerprint } from './analysis';
import { storyReports } from './data';
import { must, requireOwner } from './supabase';
import type { AnalysisRow } from './types';

export async function loadStory(id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const db = await requireOwner();
  const { data: story } = await db.from('stories').select('id,headline,category,category_by,has_official,publisher_count,article_count,saved_stories(story_id)').eq('id', id).maybeSingle();
  if (!story) notFound();
  const reports = await storyReports(db, id);
  if (!reports.length) notFound();
  const rows = must(await db.from('analyses').select('*').eq('story_id', id).neq('status', 'working').order('started_at', { ascending: false })) as AnalysisRow[];
  const print = storyFingerprint(reports);
  const current = rows.find((r) => r.source_fingerprint === print) ?? null;
  // An older version is still shown, with a notice that newer reports exist.
  const row = current ?? rows.find((r) => r.status !== 'removed') ?? null;
  return { story, reports, row: row?.status === 'removed' ? null : row, stale: !!row && !current };
}
