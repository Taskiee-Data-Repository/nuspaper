import Link from 'next/link';
import { CollectButton, PrepareStatus } from '@/components/client';
import { PlayAll } from '@/components/listen';
import { DownloadButton } from '@/components/offline';
import { Photo } from '@/components/photo';
import { SearchButton, VisitLine } from '@/components/shell';
import { UploadPaper } from '@/components/upload';
import { Icon, StoryItem, StoryList } from '@/components/ui';
import { CATEGORIES, categoryBySlug, PLACES } from '@/lib/categories';
import { briefPoints, countWaiting, lastCollect, listPaper, listStories, unfinished, type StoryCard } from '@/lib/data';
import { usageToday } from '@/lib/ai';
import { clock, longDate, plural, when } from '@/lib/format';
import { PAPERS, paperBySlug } from '@/lib/papers';
import { listEditions } from '@/lib/print-server';
import { FINISHED, todaysFive, type Edition5 } from '@/lib/edition';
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
  for (const s of ranked) if (top.length < 6 && !top.includes(s) && top.filter((t) => t.category === s.category).length < 2) top.push(s);
  return top.filter(Boolean);
}

const DAY = ['M', 'T', 'W', 'T', 'F', 'S', 'S'], NAME = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const SAY = { done: 'finished', rest: 'rest day', missed: 'missed', open: 'today', ahead: 'to come', before: 'before you started' };
/** Five stories a day. Finishing them all completes the paper and keeps the streak. */
function Finish({ e }: { e: Edition5 }) {
  const next = e.stories.find((s) => s.read < FINISHED);
  return (
    <section className={`finish${e.done ? ' done' : ''}`} aria-labelledby="finish">
      <header>
        <div><h2 id="finish">{e.done ? 'You finished today’s paper' : 'Finish the paper'}</h2><p>{e.done ? 'Five new stories arrive tomorrow morning.' : e.read ? `${e.read} of ${e.stories.length} read. ${plural(e.stories.length - e.read, 'story', 'stories')} to go.` : 'Five stories from different sections. Read them all to complete the day.'}</p></div>
        <div className="week"><p>{e.streak ? <><b>{e.streak}</b> {e.streak === 1 ? 'day' : 'days in a row'}</> : 'Start a streak today'}</p><ol>{e.week.map((d, i) => <li key={d.day} className={d.state}><span className="sr">{NAME[i]}: {SAY[d.state]}</span><span aria-hidden="true">{DAY[i]}</span></li>)}</ol></div>
      </header>
      <ol className="five">{e.stories.map((s, i) => { const read = e.done || s.read >= FINISHED; return <li key={s.id} className={read ? 'read' : s === next ? 'next' : undefined}><Link href={`/story/${s.id}`}><span className="count">{read ? <Icon d="M5 12.500l4.500 4.500L19 7.500" size={18} /> : i + 1}</span><span className="section-name">{categoryBySlug(s.category ?? undefined)?.short ?? 'News'}</span><strong>{s.headline}</strong><small>{read ? 'Read' : s.read >= 8 ? `${s.read}% read` : `${Math.max(1, Math.round(s.words / 220))} min`}</small></Link></li>; })}</ol>
    </section>
  );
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
  const [stories, last, waiting, more, usage, going] = await Promise.all([
    paper ? listPaper(db, paper.publisher, { print, edition, when: p.when, category: cat?.slug, limit: SIZE + 1, offset: page * SIZE }) : listStories(db, front ? { sinceHours: 72, limit: 160 } : { when: p.when, category: cat?.slug, place, limit: SIZE + 1, offset: page * SIZE }),
    lastCollect(), countWaiting(db), front ? listStories(db, { state: 'headline', sinceHours: 24, limit: 14 }) : [], usageToday(), front ? unfinished(db) : [],
  ]);
  if (paper && !print && page === 0) { const lead = stories.slice(0, 12).findIndex((s) => s.full && s.image_url); if (lead > 0) stories.unshift(...stories.splice(lead, 1)); }
  const link = (o: Record<string, string>) => { const q = new URLSearchParams(Object.entries({ paper: paper?.slug ?? '', from: paper && editions.length && !p.edition ? (print ? 'print' : 'online') : '', edition: p.edition && print ? edition ?? '' : '', when: p.when ?? '', category: cat?.slug ?? '', place: place ?? '', ...o }).filter(([, v]) => v)); return q.size ? `/?${q}` : '/'; };
  const stale = !!last && Date.now() - Date.parse(last.at) > 2 * 3600e3;
  const used = usage.light.left <= 20;
  const top = front ? pickTop(stories) : [];
  const brief = front && stories.length ? await briefPoints(db, [...top, ...stories.filter((s) => !top.includes(s))].slice(0, 60)) : [];
  const five = front ? await todaysFive(db, stories).catch((e) => { console.error('Today’s five could not be shown', e); return null; }) : null;
  const pts = new Map(brief.map((b) => [b.id, b.points]));
  const rest = stories.filter((s) => !top.includes(s));
  const sections = CATEGORIES.map((c) => { const list = rest.filter((s) => s.category === c.slug); const first = list.find((s) => s.image_url); return { c, list: (first ? [first, ...list.filter((s) => s !== first)] : list).slice(0, 4) }; }).filter((x) => x.list.length).sort((a, b) => b.list.length - a.list.length);

  return (
    <main className="page front">
      <header className={`nameplate${front ? '' : ' inner'}`}>
        <div className="name-row"><h1>{paper?.name ?? cat?.name ?? place ?? 'Nuspaper'}</h1><div className="tools"><SearchButton /><DownloadButton /><Link href="/settings" className="icon-btn tool" aria-label="Settings"><Icon d="M4 7h9M17 7h3M4 17h3M11 17h9M15 4.500v5M9 14.500v5" size={22} /></Link></div></div>
        <div className="dateline"><span>{longDate()}</span>{last && <span className="quiet">Updated {when(last.at).toLowerCase()}</span>}</div>
      </header>
      <nav className="strip" aria-label="Sections">
        {TIMES.map(([v, n]) => <Link key={n} href={link({ when: v, page: '', category: v ? cat?.slug ?? '' : '', place: v ? place ?? '' : '', ...(v ? {} : { paper: '' }) })} aria-current={(v ? p.when === v : front) ? 'page' : undefined}>{n}</Link>)}
        {CATEGORIES.map((c) => <Link key={c.slug} href={link({ category: c.slug, page: '' })} aria-current={cat?.slug === c.slug ? 'page' : undefined}>{c.short}</Link>)}
      </nav>
      <nav className="papers" aria-label="Newspapers">{PAPERS.map((x) => <Link key={x.slug} href={paper === x ? '/' : `/?paper=${x.slug}`} aria-current={paper === x ? 'page' : undefined}>{x.name}</Link>)}{paper && <UploadPaper paper={paper.slug} name={paper.name} dates={editions.map((e) => e.date)} />}</nav>
      {paper && editions.length > 0 && <nav className="editions" aria-label="Editions">{editions.slice(0, 8).map((e) => <Link key={e.date} href={`/?paper=${paper.slug}&edition=${e.date}`} aria-current={edition === e.date ? 'page' : undefined}>{e.date === istToday() ? 'Today’s paper' : editionName(e.date)}</Link>)}<Link href={`/?paper=${paper.slug}&from=online`} aria-current={!print ? 'page' : undefined}>Online</Link></nav>}
      {stale && <p className="note-box health" role="status"><strong>The news has not updated since {when(last!.at).toLowerCase()}</strong>It normally updates every 30 minutes. <Link href="/usage#health">See what to check</Link></p>}
      {used && <p className="note-box health" role="status"><strong>Today’s Gemini allowance is used up</strong>New versions and answers come from Groq while it lasts. It resets at {clock(usage.resetsAt)}.</p>}
      {stories.length > 0 && page === 0 && <VisitLine times={stories.map((s) => s.first_seen)} read={stories.filter((s) => s.read >= 15).length} />}
      <PrepareStatus waiting={waiting} start={front && waiting > 0 && !stories.length} />

      {!stories.length && !(waiting && front) && <div className="empty"><h2 className="title">{paper ? `Nothing from ${paper.name} yet` : last ? 'Nothing here yet' : 'Your first edition'}</h2><p>{paper ? (print ? 'This edition has nothing in this section.' : 'Upload today’s PDF, or wait for the next online collection.') : last ? 'No complete stories match this view. Try another section, or collect the latest news.' : 'Collect today’s news to fill the front page with complete articles and photos.'}</p><CollectButton solid /></div>}

      {front && top.length > 0 && <>
        <div className="lead-area">
        <section className="top-stories" aria-label="Top stories">
          <StoryItem s={top[0]} kind="hero" points={pts.get(top[0].id)} />
          <div className="beside">{top.slice(1).map((s) => <StoryItem key={s.id} s={s} points={pts.get(s.id)} />)}</div>
        </section>
        {brief.length > 1 && (
          <section className="brief">
            <div className="brief-head"><h2>The day in brief</h2><Link href="/briefing" className="listen"><Icon d="M4 14v-2a8 8 0 0 1 16 0v2M4 14h3v6H4zM17 14h3v6h-3z" size={18} />Hear the briefing</Link></div>
            <ul>{brief.slice(0, 6).map((b) => <li key={b.id}><Link href={`/story/${b.id}?tab=nuspaper`}>{b.text}</Link></li>)}</ul>
            <p>Written by AI from the full reports, with every figure checked against its source.</p>
          </section>
        )}
        </div>
        {five && <Finish e={five} />}
        {going.length > 0 && <section className="desk going"><h2>Continue reading</h2><div className="going-row">{going.map((s) => <Link key={s.id} href={`/story/${s.id}`}>{s.image_url && <Photo src={s.image_url} className="thumb" />}<span><strong>{s.headline}</strong><span className="bar thin"><i style={{ width: `${s.read}%` }} /></span><small>{s.read}% read</small></span></Link>)}</div></section>}
        {sections.filter((x) => x.list.length > 2).map(({ c, list }, n) => (
          <section key={c.slug} className={`desk ${list.length > 3 && list.every((s) => s.image_url) && n % 3 === 1 ? 'four' : list.length > 2 && list[0].image_url && n % 3 === 2 ? 'feature' : 'spread'}`}>
            <h2><Link href={`/?category=${c.slug}`}>{c.name}</Link></h2>
            <div className={`desk-grid n${list.length}`}>{list.map((s, i) => <StoryItem key={s.id} s={s} kind={i === 0 && s.image_url ? 'tile' : 'row'} section={false} points={pts.get(s.id)} />)}</div>
          </section>
        ))}
        {sections.some((x) => x.list.length < 3) && <div className="small-desks">{sections.filter((x) => x.list.length < 3).map(({ c, list }) => (
          <section key={c.slug} className="desk"><h2><Link href={`/?category=${c.slug}`}>{c.name}</Link></h2><div className="desk-list">{list.map((s, i) => <StoryItem key={s.id} s={s} kind={i === 0 && s.image_url ? 'tile' : 'row'} section={false} points={pts.get(s.id)} />)}</div></section>
        ))}</div>}
        {more.length > 0 && <details className="elsewhere"><summary>{more.length} more headlines without a full article</summary><p className="quiet">These publishers do not let other apps show the complete story, so each link opens their own site.</p>{more.map((s) => <a key={s.id} className="row" href={s.url} target="_blank" rel="noopener noreferrer"><span className="grow"><strong>{s.headline}</strong><span className="quiet">{s.publisher}, {when(s.last_changed).toLowerCase()}</span></span></a>)}</details>}
      </>}

      {!front && stories.length > 0 && <>
        {paper && <p className="quiet" style={{ marginBottom: 14 }}>{print ? <>{edition ? `${plural(editions.find((e) => e.date === edition)?.articles ?? stories.length, 'complete article')} from the ${editionName(edition)} print edition` : 'From the print editions you uploaded'}{cat ? `, ${cat.name}` : ''}, most important first.</> : <>{cat ? `${cat.name} from` : 'Everything collected from'} {paper.name}, newest first.</>}{stories.some((s) => !s.full) ? ' “Summary only” means the full text is on the paper’s own site.' : ''}{cat && <> <Link href={link({ category: '', page: '' })}>Show all sections</Link></>}</p>}
        {cat && !paper && <p className="quiet" style={{ marginBottom: 14 }}>{cat.covers[0].toUpperCase() + cat.covers.slice(1)}</p>}
        {stories.length > 1 && <div className="list-tools"><PlayAll stories={stories.slice(0, SIZE).filter((s) => s.words > 0).slice(0, 20).map((s) => ({ id: s.id, headline: s.headline }))} label="Listen to these" /></div>}
        <StoryList stories={stories.slice(0, SIZE)} lead={page === 0 && (!paper || !!stories[0].image_url)} />
        <div className="pair" style={{ marginTop: 16 }}>
          {page > 0 ? <Link className="btn small" href={link({ page: String(page - 1) })}>Newer</Link> : <span />}
          {stories.length > SIZE && <Link className="btn small" href={link({ page: String(page + 1) })}>Older</Link>}
        </div>
      </>}

      {stories.length > 0 && <footer className="foot"><CollectButton /><p className="quiet">Top stories follow a fixed rule: most publishers first, then official sources and photos. <Link href="/usage">Usage and feeds</Link>{last && last.feedsFailed.length > 0 && <>. <Link href="/usage#feeds">{last.feedsFailed.length} feeds were not reached</Link></>}</p></footer>}
    </main>
  );
}
