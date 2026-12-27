import Link from 'next/link';
import type { ReactNode } from 'react';
import { categoryBySlug } from '@/lib/categories';
import type { StoryCard } from '@/lib/data';
import { plural, readTime, sourceLabel, when } from '@/lib/format';
import type { Block } from '@/lib/page';
import { Photo } from './photo';
import { SaveButton } from './save';
import { NewDot } from './shell';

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

const isUpdated = (s: StoryCard) => s.article_count > 1 && Date.parse(s.last_changed) - Date.parse(s.first_seen) > 10 * 60000 && Date.now() - Date.parse(s.last_changed) < 24 * 3600e3;
const Byline = ({ s }: { s: StoryCard }) => (
  <span className="meta"><b>{s.publisher}</b>{s.publisher_count > 1 && <span>and {plural(s.publisher_count - 1, 'other')}</span>}<span>{s.printPage ?? when(s.last_changed)}</span>{s.words > 0 && <span>{readTime(s.words)}</span>}{s.read >= 90 ? <span className="read-mark">Read</span> : s.read >= 15 ? <span className="read-mark">{s.read}% read</span> : <NewDot at={s.first_seen} />}{s.printPage && <span>{s.words.toLocaleString('en-IN')} words</span>}{s.article && !s.full && <span>Summary only</span>}</span>
);

/** hero: the lead of the page. tile: photo above the headline. row: headline with a small photo beside it. */
export function StoryItem({ s, kind = 'row', section = true, points }: { s: StoryCard; kind?: 'hero' | 'tile' | 'row'; section?: boolean; points?: string[] }) {
  const H = kind === 'hero' ? 'h2' : 'h3';
  const cat = categoryBySlug(s.category)?.short;
  return (
    <article className={`story ${kind}${s.read >= 15 ? ' is-read' : ''}`} data-points={points && points.length > 1 ? JSON.stringify(points.slice(0, 3)) : undefined}>
      <Link href={`/story/${s.id}${s.article ? `?a=${s.article}` : ''}`} className="story-main">
        {s.image_url && <Photo src={s.image_url} eager={kind === 'hero'} className={kind === 'row' ? 'thumb' : 'wide'} />}
        <span className="story-text">
          {(section || isUpdated(s)) && <span className="section-name">{section && cat}{isUpdated(s) && <span className="badge">New report</span>}</span>}
          <H>{s.headline}</H>
          {kind !== 'row' && s.excerpt && <span className="excerpt">{s.excerpt}</span>}
          <Byline s={s} />
        </span>
      </Link>
      <SaveButton id={s.id} saved={s.saved} />
    </article>
  );
}
/** A lead story followed by the rest, laid out in columns on a wide screen. */
export const StoryList = ({ stories, lead }: { stories: StoryCard[]; lead?: boolean }) => (
  <div className="story-list">{stories.map((s, i) => <StoryItem key={s.id} s={s} kind={lead && i === 0 ? 'hero' : 'row'} />)}</div>
);
export const SourceLine = ({ s }: { s: Parameters<typeof sourceLabel>[0] }) => <>{sourceLabel(s)}</>;

/** The publisher's article, block by block, exactly as published. */
export function Blocks({ blocks }: { blocks: Block[] }) {
  const out: ReactNode[] = [];
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    if (b.t === 'p') out.push(<p key={i}>{b.x}</p>);
    else if (b.t === 'h') out.push(<h2 key={i}>{b.x}</h2>);
    else if (b.t === 'q') out.push(<blockquote key={i}>{b.x}</blockquote>);
    else if (b.t === 'img' && /^Printed page \d+$/.test(b.c ?? '')) out.push(<p key={i} className="printed"><a className="btn small" href={b.s} target="_blank" rel="noopener noreferrer">See {b.c!.toLowerCase()}</a></p>);
    else if (b.t === 'img') out.push(<Photo key={i} src={b.s} alt={b.c ?? ''} credit={b.c} className="inline" />);
    else if (b.t === 'table') out.push(<div key={i} className="table" tabIndex={0} role="region" aria-label="Table"><table><tbody>{b.r.map((r, n) => <tr key={n}>{r.map((c, m) => (n === 0 ? <th key={m} scope="col">{c}</th> : <td key={m}>{c}</td>))}</tr>)}</tbody></table></div>);
    else {
      const items: string[] = [];
      const at = i;
      for (let n = i; n < blocks.length; n++) { const x = blocks[n]; if (x.t !== 'li') break; items.push(x.x); i = n; }
      out.push(<ul key={at}>{items.map((x, n) => <li key={n}>{x}</li>)}</ul>);
    }
  }
  return <>{out}</>;
}
