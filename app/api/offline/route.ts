import { NextResponse } from 'next/server';
import { listStories } from '@/lib/data';
import { istDate } from '@/lib/due';
import { score } from '@/lib/prepare';
import { adminDb, must, ownerOrNull } from '@/lib/supabase';

export const dynamic = 'force-dynamic';

/** What to keep for reading without a connection: today's papers, the top stories, and what you are part-way through. */
export async function GET() {
  if (!(await ownerOrNull())) return NextResponse.json({ message: 'Please sign in again.' }, { status: 401 });
  const db = adminDb();
  const [news, print] = await Promise.all([
    listStories(db, { sinceHours: 24, limit: 150 }),
    db.from('articles').select('id,story_id,image_url,source_id').like('source_id', 'print-%').gte('published_at', `${istDate()}T00:00:00+05:30`).order('published_at', { ascending: false }).limit(150),
  ]);
  const top = news.sort((a, b) => score(b) - score(a)).slice(0, 40);
  const papers = must(print) as { id: string; story_id: string; image_url: string | null; source_id: string }[];
  const slugs = [...new Set(papers.map((p) => p.source_id.slice(6)))];
  return NextResponse.json({
    pages: ['/', '/briefing', '/library', ...slugs.map((s) => `/?paper=${s}`), ...top.map((s) => `/story/${s.id}`), ...papers.map((p) => `/story/${p.story_id}?a=${p.id}`)],
    images: [...top.map((s) => s.image_url), ...papers.map((p) => p.image_url)].filter(Boolean),
    stories: top.length + papers.length,
  });
}
