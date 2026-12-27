import { must, requireOwner } from '@/lib/supabase';

export const dynamic = 'force-dynamic';

/** Downloads everything that is yours, because the free Supabase plan keeps no backups. */
export async function GET() {
  const db = await requireOwner();
  const [saved, notes, collections, follows, analyses, questions, settings] = await Promise.all([
    db.from('saved_stories').select('saved_at,collections(name),stories(headline,category,articles(headline,url,body,published_at,sources(publisher)))'),
    db.from('notes').select('quote,note,created_at,stories(headline)'),
    db.from('collections').select('name'), db.from('follows').select('label,kind,terms'),
    db.from('analyses').select('payload,model,stories!inner(headline,saved_stories!inner(story_id))').neq('status', 'working'),
    db.from('questions').select('question,mode,answer,created_at'), db.from('settings').select('*'),
  ]);
  const file = { made_at: new Date().toISOString(), saved: must<unknown>(saved), notes: must<unknown>(notes), collections: must<unknown>(collections), follows: must<unknown>(follows), analyses: must<unknown>(analyses), questions: must<unknown>(questions), settings: must<unknown>(settings) };
  return new Response(JSON.stringify(file, null, 2), { headers: { 'Content-Type': 'application/json', 'Content-Disposition': `attachment; filename="nuspaper-backup-${file.made_at.slice(0, 10)}.json"`, 'Cache-Control': 'no-store' } });
}
