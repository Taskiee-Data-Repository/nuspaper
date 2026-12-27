import Link from 'next/link';
import type { ReactNode } from 'react';
import { categoryBySlug } from '@/lib/categories';
import type { StoryCard } from '@/lib/data';
import { plural, sourceLabel, when } from '@/lib/format';
import { SaveButton } from './client';

export function Icon({ d, size = 20 }: { d: string; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true"><path d={d} /></svg>;
}
export function Page({ title, right, children, sub }: { title: string; right?: ReactNode; sub?: string; children: ReactNode }) {
  return (
    <main className="page">
      <header className="top"><div><h1 className="title">{title}</h1>{sub && <div className="quiet">{sub}</div>}</div>{right}</header>
      {children}
    </main>
  );
}
export const BackLink = ({ href, label = 'Back' }: { href: string; label?: string }) => (
  <Link href={href} className="back" aria-label={label}><Icon d="M15 5l-7 7 7 7" size={22} /></Link>
);

export function StoryItem({ s, lead }: { s: StoryCard; lead?: boolean }) {
  const updated = s.article_count > 1 && Date.parse(s.last_changed) - Date.parse(s.first_seen) > 10 * 60000 && Date.now() - Date.parse(s.last_changed) < 24 * 3600e3;
  const H = lead ? 'h2' : 'h3';
  return (
    <article className={`card${lead ? ' lead' : ''}`}>
      <Link href={`/story/${s.id}`} className="card-main">
        <span className="meta">{updated && <span className="badge">New report</span>}<span>{categoryBySlug(s.category)?.short ?? 'Unsorted'}, {when(s.last_changed)}</span></span>
        <H>{s.headline}</H>
        {s.excerpt && <p className="excerpt">{s.excerpt}</p>}
        <span className="meta"><b>{s.publisher}</b>{s.article_count > 1 && <span>and {plural(s.article_count - 1, 'other report')}</span>}<span className="src">{sourceLabel(s)}</span></span>
      </Link>
      <SaveButton id={s.id} saved={s.saved} />
    </article>
  );
}
export const StoryList = ({ stories, lead }: { stories: StoryCard[]; lead?: boolean }) => (
  <div className="cards">{stories.map((s, i) => <StoryItem key={s.id} s={s} lead={lead && i === 0} />)}</div>
);
