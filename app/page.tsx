import Link from 'next/link';
import { CollectButton } from '@/components/client';
import { StoryList } from '@/components/ui';
import { usageToday } from '@/lib/ai';
import { categoryBySlug, PLACES } from '@/lib/categories';
import { lastCollect, listStories } from '@/lib/data';
import { longDate, when } from '@/lib/format';
import { requireOwner } from '@/lib/supabase';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;
const TIMES = [['', 'Latest'], ['today', 'Today'], ['yesterday', 'Yesterday'], ['week', 'This week']];
const SIZE = 30;

export default async function Home({ searchParams }: { searchParams: Promise<{ when?: string; category?: string; place?: string; page?: string }> }) {
  const p = await searchParams;
  const db = await requireOwner();
  const cat = categoryBySlug(p.category);
  const place = PLACES.includes(p.place ?? '') ? p.place : undefined;
  const page = Math.max(0, Math.min(50, Number(p.page) || 0));
  const [stories, usage, last] = await Promise.all([listStories(db, { when: p.when, category: cat?.slug, place, limit: SIZE + 1, offset: page * SIZE }), usageToday(), lastCollect()]);
  const link = (o: Record<string, string>) => { const q = new URLSearchParams(Object.entries({ when: p.when ?? '', category: cat?.slug ?? '', place: place ?? '', ...o }).filter(([, v]) => v)); return q.size ? `/?${q}` : '/'; };
  const part = Math.round((usage.deep.left / Math.max(usage.limits.deep, 1)) * 503) / 10;
  return (
    <main className="page">
      <header className="top">
        <div><h1 className="title">{cat?.short ?? place ?? 'Newsly'}</h1><div className="quiet">{longDate()}</div></div>
        <Link href="/usage" className="meter-pill"><svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="8" fill="none" stroke="var(--track)" strokeWidth="3" /><circle cx="10" cy="10" r="8" fill="none" stroke="currentColor" strokeWidth="3" strokeDasharray={`${part} 50.3`} transform="rotate(-90 10 10)" /></svg>{usage.deep.left} deep reads left</Link>
      </header>
      <nav className="tabs" aria-label="Time">{TIMES.map(([v, n]) => <Link key={n} href={link({ when: v, page: '' })} aria-current={(p.when ?? '') === v ? 'page' : undefined}>{n}</Link>)}</nav>
      <p className="quiet" style={{ padding: '10px 0 0' }}>{cat ? `${cat.name}: ${cat.covers}. ` : ''}Headlines and summaries are the publishers’ own words.{(cat || place) && <> <Link href="/">Show all news</Link></>}</p>
      {stories.length ? <StoryList stories={stories.slice(0, SIZE)} lead={page === 0} /> : (
        <div className="empty"><p>{last ? 'No stories here yet for this filter.' : 'Your newspaper is empty. Collect the first edition to begin.'}</p><CollectButton solid /></div>
      )}
      <div className="pair" style={{ marginTop: 12 }}>
        {page > 0 ? <Link className="btn small" href={link({ page: String(page - 1) })}>Newer</Link> : <span />}
        {stories.length > SIZE && <Link className="btn small" href={link({ page: String(page + 1) })}>Older</Link>}
      </div>
      {last && <p className="quiet" style={{ marginTop: 16 }}>Last collected {when(last.at)}. {last.feedsFailed.length > 0 && <Link href="/usage#feeds">{last.feedsFailed.length} feeds were not reached</Link>}</p>}
    </main>
  );
}

