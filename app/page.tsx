import Link from 'next/link';
import { CollectButton, PrepareStatus } from '@/components/client';
import { UploadPaper } from '@/components/upload';
import { Icon, StoryItem, StoryList } from '@/components/ui';
import { CATEGORIES, categoryBySlug, PLACES } from '@/lib/categories';
import { briefPoints, countWaiting, lastCollect, listPaper, listStories, type StoryCard } from '@/lib/data';
import { longDate, plural, when } from '@/lib/format';
import { PAPERS, paperBySlug } from '@/lib/papers';
import { listEditions } from '@/lib/print-server';
import { score } from '@/lib/prepare';
import { requireOwner } from '@/lib/supabase';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;
const TIMES = [['', 'Front page'], ['today', 'Today'], ['yesterday', 'Yesterday'], ['week', 'This week']];
const SIZE = 30;
const istToday = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
const editionName = (d: string) => longDate(new Date(`${d}T06:00:00+05:30`)).replace(/^\w+, /, '');

/** Top stories come from the last day by a fixed rule, and older ones fill any gap. */
function pickTop(all: StoryCard[]) {
  const day = all.filter((s) => Date.now() - Date.parse(s.last_changed) < 24 * 3600e3);
  const ranked = [...(day.length >= 5 ? day : all)].sort((a, b) => score(b) - score(a) || (a.last_changed < b.last_changed ? 1 : -1));
  const lead = ranked.find((s) => s.image_url) ?? ranked[0];
  const top = [lead];
  for (const s of ranked) if (top.length < 5 && !top.includes(s) && top.filter((t) => t.category === s.category).length < 2) top.push(s);
  return top.filter(Boolean);
}

export default async function Home({ searchParams }: { searchParams: Promise<{ paper?: string; from?: string; edition?: string; when?: string; category?: string; place?: string; page?: string }> }) {
  const p = await searchParams;
  const db = await requireOwner();
  const cat = categoryBySlug(p.category);
  const paper = paperBySlug(p.paper);
  const place = PLACES.includes(p.place ?? '') ? p.place : undefined;
  const page = Math.max(0, Math.min(50, Number(p.page) || 0));
  const front = !p.when && !cat && !place && !paper && page === 0;
  // A paper opens on your uploaded edition when there is a recent one, otherwise on its online feed.
  const editions = paper ? await listEditions(paper.slug) : [];
  const recent = editions[0] && Date.now() - Date.parse(`${editions[0].date}T00:00:00+05:30`) < 3 * 86400e3;
  const print = !!paper && editions.length > 0 && (p.from === 'print' || !!p.edition || (p.from !== 'online' && !!recent));
  const edition = print && !p.when ? editions.find((e) => e.date === p.edition)?.date ?? editions[0].date : undefined;
  const [stories, last, waiting, more] = await Promise.all([
    paper ? listPaper(db, paper.publisher, { print, edition, when: p.when, category: cat?.slug, limit: SIZE + 1, offset: page * SIZE }) : listStories(db, front ? { sinceHours: 72, limit: 160 } : { when: p.when, category: cat?.slug, place, limit: SIZE + 1, offset: page * SIZE }),
    lastCollect(), countWaiting(db), front ? listStories(db, { state: 'headline', sinceHours: 24, limit: 14 }) : [],
  ]);
  if (paper && !print && page === 0) { const lead = stories.slice(0, 12).findIndex((s) => s.full && s.image_url); if (lead > 0) stories.unshift(...stories.splice(lead, 1)); }
  const link = (o: Record<string, string>) => { const q = new URLSearchParams(Object.entries({ paper: paper?.slug ?? '', from: paper && editions.length && !p.edition ? (print ? 'print' : 'online') : '', edition: p.edition && print ? edition ?? '' : '', when: p.when ?? '', category: cat?.slug ?? '', place: place ?? '', ...o }).filter(([, v]) => v)); return q.size ? `/?${q}` : '/'; };
  const top = front ? pickTop(stories) : [];
  const brief = front && stories.length ? await briefPoints(db, [...top, ...stories.filter((s) => !top.includes(s))].slice(0, 60)) : [];
  const rest = stories.filter((s) => !top.includes(s));
  const sections = CATEGORIES.map((c) => { const list = rest.filter((s) => s.category === c.slug); const first = list.find((s) => s.image_url); return { c, list: (first ? [first, ...list.filter((s) => s !== first)] : list).slice(0, 4) }; }).filter((x) => x.list.length).sort((a, b) => b.list.length - a.list.length);

  return (
    <main className="page front">
      <header className={`nameplate${front ? '' : ' inner'}`}>
        <h1>{paper?.name ?? cat?.name ?? place ?? 'Nuspaper'}</h1>
        <div><span>{longDate()}</span>{last && <span className="quiet">Updated {when(last.at).toLowerCase()}</span>}</div>
      </header>
      <nav className="strip" aria-label="Sections">
        {TIMES.map(([v, n]) => <Link key={n} href={link({ when: v, page: '', category: v ? cat?.slug ?? '' : '', place: v ? place ?? '' : '', ...(v ? {} : { paper: '' }) })} aria-current={(v ? p.when === v : front) ? 'page' : undefined}>{n}</Link>)}
        {CATEGORIES.map((c) => <Link key={c.slug} href={link({ category: c.slug, page: '' })} aria-current={cat?.slug === c.slug ? 'page' : undefined}>{c.short}</Link>)}
      </nav>
      <nav className="papers" aria-label="Newspapers">{PAPERS.map((x) => <Link key={x.slug} href={paper === x ? '/' : `/?paper=${x.slug}`} aria-current={paper === x ? 'page' : undefined}>{x.name}</Link>)}{paper && <UploadPaper paper={paper.slug} name={paper.name} dates={editions.map((e) => e.date)} />}</nav>
      {paper && editions.length > 0 && <nav className="editions" aria-label="Editions">{editions.slice(0, 8).map((e) => <Link key={e.date} href={`/?paper=${paper.slug}&edition=${e.date}`} aria-current={edition === e.date ? 'page' : undefined}>{e.date === istToday() ? 'Today’s paper' : editionName(e.date)}</Link>)}<Link href={`/?paper=${paper.slug}&from=online`} aria-current={!print ? 'page' : undefined}>Online</Link></nav>}
      <PrepareStatus waiting={waiting} start={front && waiting > 0 && !stories.length} />

      {!stories.length && !(waiting && front) && <div className="empty"><h2 className="title">{paper ? `Nothing from ${paper.name} yet` : last ? 'Nothing here yet' : 'Your first edition'}</h2><p>{paper ? (print ? 'This edition has nothing in this section.' : 'Upload today’s PDF, or wait for the next online collection.') : last ? 'No complete stories match this view. Try another section, or collect the latest news.' : 'Collect today’s news to fill the front page with complete articles and photos.'}</p><CollectButton solid /></div>}

      {front && top.length > 0 && <>
        <section className="top-stories" aria-label="Top stories">
          <StoryItem s={top[0]} kind="hero" />
          <div className="beside">{top.slice(1).map((s) => <StoryItem key={s.id} s={s} />)}</div>
        </section>
        {brief.length > 1 && (
          <section className="brief">
            <div className="brief-head"><h2>The day in brief</h2><Link href="/briefing" className="listen"><Icon d="M4 14v-2a8 8 0 0 1 16 0v2M4 14h3v6H4zM17 14h3v6h-3z" size={18} />Hear the briefing</Link></div>
            <ul>{brief.slice(0, 6).map((b) => <li key={b.id}><Link href={`/story/${b.id}?tab=nuspaper`}>{b.text}</Link></li>)}</ul>
            <p>Written by AI from the full reports, with every figure checked against its source.</p>
          </section>
        )}
        {sections.map(({ c, list }) => (
          <section key={c.slug} className="desk">
            <h2><Link href={`/?category=${c.slug}`}>{c.name}</Link></h2>
            <div className={`desk-grid n${list.length}`}>{list.map((s, i) => <StoryItem key={s.id} s={s} kind={i === 0 && s.image_url ? 'tile' : 'row'} section={false} />)}</div>
          </section>
        ))}
        {more.length > 0 && <details className="elsewhere"><summary>{more.length} more headlines without a full article</summary><p className="quiet">These publishers do not let other apps show the complete story, so each link opens their own site.</p>{more.map((s) => <a key={s.id} className="row" href={s.url} target="_blank" rel="noopener noreferrer"><span className="grow"><strong>{s.headline}</strong><span className="quiet">{s.publisher}, {when(s.last_changed).toLowerCase()}</span></span></a>)}</details>}
      </>}

      {!front && stories.length > 0 && <>
        {paper && <p className="quiet" style={{ marginBottom: 14 }}>{print ? <>{edition ? `${plural(editions.find((e) => e.date === edition)?.articles ?? stories.length, 'complete article')} from the ${editionName(edition)} print edition` : 'From the print editions you uploaded'}{cat ? `, ${cat.name}` : ''}, most important first.</> : <>{cat ? `${cat.name} from` : 'Everything collected from'} {paper.name}, newest first.</>}{stories.some((s) => !s.full) ? ' “Summary only” means the full text is on the paper’s own site.' : ''}{cat && <> <Link href={link({ category: '', page: '' })}>Show all sections</Link></>}</p>}
        {cat && !paper && <p className="quiet" style={{ marginBottom: 14 }}>{cat.covers[0].toUpperCase() + cat.covers.slice(1)}</p>}
        <StoryList stories={stories.slice(0, SIZE)} lead={page === 0 && (!paper || !!stories[0].image_url)} />
        <div className="pair" style={{ marginTop: 16 }}>
          {page > 0 ? <Link className="btn small" href={link({ page: String(page - 1) })}>Newer</Link> : <span />}
          {stories.length > SIZE && <Link className="btn small" href={link({ page: String(page + 1) })}>Older</Link>}
        </div>
      </>}

      {stories.length > 0 && <footer className="foot"><CollectButton /><p className="quiet">Top stories follow a fixed rule: most publishers first, then official sources and photos. <Link href="/usage">Usage, feeds and settings</Link>{last && last.feedsFailed.length > 0 && <>. <Link href="/usage#feeds">{last.feedsFailed.length} feeds were not reached</Link></>}</p></footer>}
    </main>
  );
}
