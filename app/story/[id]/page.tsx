import type { Metadata } from 'next';
import Link from 'next/link';
import { ActionRestore, ListenButton, NoteTool, OurVersion, ReadTracker, ReviewButtons, SaveButton, StoryTabs, type Tab } from '@/components/client';
import { Photo } from '@/components/photo';
import { BackLink, Blocks, StoryItem } from '@/components/ui';
import { categoryBySlug } from '@/lib/categories';
import { relatedStories, type StoryReport } from '@/lib/data';
import { plural, readTime, when } from '@/lib/format';
import { LANGUAGES } from '@/lib/page';
import { loadStory } from '@/lib/story';
import { requireOwner } from '@/lib/supabase';
import type { AnalysisRow } from '@/lib/types';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;
export const metadata: Metadata = { title: 'Story' };
type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string; a?: string }> };

const KIND = { match: ['Matches', 'fact'], softer: ['Tone changed', 'analysis'], stronger: ['Tone changed', 'analysis'], unsupported: ['Not supported', 'analysis'] } as const;

function Original({ r }: { r: StoryReport }) {
  const why = r.pageState === 'paywall' ? `${r.publisher} keeps the full article for its subscribers.` : r.pageState === 'refused' || r.pageState === null ? `${r.publisher} does not let other apps show the full article.` : r.pageState === 'failed' ? `The full article could not be loaded from ${r.publisher}. Nuspaper will try again.` : `${r.publisher} published only this short text.`;
  return (
    <div className="stack wide">
      {r.english && <div className="note-box"><strong>{r.english.from === 'ai' ? `Translated from ${LANGUAGES[r.english.language] ?? 'the original'} by AI` : 'Official English version'}</strong><p>{r.english.from === 'ai' ? 'Every figure matches the original release. ' : 'Published by the same office. '}<a href={r.url} target="_blank" rel="noopener noreferrer">See the original release</a></p></div>}
      <div className="article">{r.complete ? <Blocks blocks={r.blocks} /> : r.body ? r.body.split(/\n\n+/).map((x, i) => <p key={i}>{x}</p>) : null}</div>
      {!r.complete && <p className="note-box">{why}</p>}
      <div className="published"><p><strong>{r.publisher}</strong> {r.complete ? (r.english?.from === 'ai' ? 'wrote the original of this release.' : 'wrote this article. It is shown in full, with nothing changed.') : 'wrote this text. Nothing is changed.'}{/not verified/.test(r.terms) ? ' It is the company’s own statement, not verified by the exchange.' : ''}</p><a className="btn small" href={r.english?.url ?? r.url} target="_blank" rel="noopener noreferrer">Open at {r.publisher}</a></div>
      {r.versions.length > 0 && <details><summary>The publisher has changed this text. See {plural(r.versions.length, 'earlier version')}</summary>{r.versions.map((v) => <div key={v.fingerprint} className="block"><p className="quiet">{when(v.seen_at)}</p><strong>{v.headline}</strong><p className="serif" style={{ whiteSpace: 'pre-line' }}>{v.body}</p></div>)}</details>}
    </div>
  );
}

function Compare({ row, reports, id }: { row: AnalysisRow; reports: StoryReport[]; id: string }) {
  const { payload: p, comparison: c } = row;
  const added = [...new Map([...p.article.flatMap((x) => x.sentences), ...p.points, ...Object.values({ ...p.answers, ...p.levels }).flat()].filter((s) => s.label !== 'fact').map((s) => [s.text, s])).values()];
  const odd = c?.rows.filter((r) => r.kind !== 'match') ?? [];
  const good = c?.rows.filter((r) => r.kind === 'match') ?? [];
  const names = [...new Map(reports.map((r) => [`${r.publisher}|${r.headline}`, r])).values()];
  return (
    <div className="stack">
      {c && <h2 className="title" style={{ fontSize: '1.45rem' }}>{plural(good.length, 'match', 'matches')}, {odd.length + c.leftOut.length + added.length} to check</h2>}
      {odd.map((r, i) => <section key={i} className="block"><div className="meta"><span className={`tag ${KIND[r.kind][1]}`}>{KIND[r.kind][0]}</span>{r.why}</div><div className="sides"><div><b>Publisher</b>{r.publisher}</div><div><b>Nuspaper</b>{r.newsly}</div></div></section>)}
      {c?.leftOut.map((r, i) => <section key={i} className="block"><div className="meta"><span className="tag analysis">Left out</span>{r.why}</div><div className="sides"><div><b>Publisher</b>{r.publisher}</div><div className="quiet"><b>Nuspaper</b>Nothing on this</div></div></section>)}
      {added.map((s) => <section key={s.text} className="block"><div className="meta"><span className="tag forecast">Added</span>{s.label === 'forecast' ? 'Our forecast' : 'Our analysis'}</div><div className="sides"><div className="quiet"><b>Publisher</b>Not stated as a fact</div><div><b>Nuspaper</b>{s.text}</div></div></section>)}
      {good.length > 0 && <details><summary>{plural(good.length, 'matching statement')}</summary>{good.map((r, i) => <section key={i} className="block"><div className="sides"><div><b>Publisher</b>{r.publisher}</div><div><b>Nuspaper</b>{r.newsly}</div></div></section>)}</details>}
      {p.dropped.length > 0 && <details><summary>{plural(p.dropped.length, 'sentence')} removed by the accuracy check</summary>{p.dropped.map((d) => <p key={d.text} className="block"><span className="serif"><s>{d.text}</s></span><span className="quiet">{d.reason}</span></p>)}</details>}
      {names.length > 1 && <section className="block"><h2>How each publisher put it</h2>{names.map((r) => <Link key={r.id} className="row" href={`/story/${id}?a=${r.id}`}><span className="grow"><strong>{r.publisher}</strong>{r.headline}</span></Link>)}</section>}
      <div className="sticky-actions"><p className="quiet" role="status">{row.status === 'approved' ? 'You approved Nuspaper’s version.' : 'Nuspaper’s version is waiting for your review.'}</p><ReviewButtons id={row.id} status={row.status} /></div>
    </div>
  );
}

export default async function Story({ params, searchParams }: Props) {
  const { id } = await params;
  const { tab: t, a } = await searchParams;
  const start: Tab = t === 'newsly' || t === 'nuspaper' ? 'nuspaper' : t === 'compare' ? 'compare' : 'original';
  const { story, reports, lead, complete, row, removed, needsWriting } = await loadStory(id);
  const related = await relatedStories(await requireOwner(), { id, headline: story.headline, category: story.category });
  const cat = categoryBySlug(story.category);
  const shown = reports.find((r) => r.id === a) ?? lead;
  const photo = shown.image ?? reports.find((r) => r.image);
  const image = typeof photo === 'string' ? photo : photo?.image;
  const credit = shown.image ? shown.caption ?? `Photo from ${shown.publisher}` : typeof photo === 'object' && photo ? `Photo from ${photo.publisher}` : undefined;
  const saved = Array.isArray(story.saved_stories) ? story.saved_stories.length > 0 : !!story.saved_stories;
  const from = row ? [...new Set(row.payload.passages.map((p) => p.publisher))].join(', ') : '';
  const others = reports.filter((r) => r.id !== shown.id);
  const original = (
    <>
      <Original r={shown} />
      {others.length > 0 && <section className="also"><h2 className="section-title">{plural(others.length, 'other report')} on this story</h2>{others.map((r) => <Link key={r.id} className="row" href={`/story/${id}?a=${r.id}`}><span className="grow"><span className="quiet">{r.publisher}, {when(r.published_at).toLowerCase()}{r.complete ? `, ${readTime(r.words)}` : ', summary only'}</span><strong>{r.headline}</strong></span>{r.image && <Photo src={r.image} className="thumb" />}</Link>)}</section>}
    </>
  );
  return (
    <main className="page reading">
      <ReadTracker id={id} />
      <header className="story-top"><BackLink href="/" label="Back to the front page" /><div><ListenButton /><SaveButton id={id} saved={saved} /></div></header>
      {image && <Photo src={image} alt={shown.caption ?? ''} credit={credit} eager className="cover" />}
      <div className="heading">
        {cat && <Link className="section-name" href={`/?category=${cat.slug}`}>{cat.name}</Link>}
        <h1 className="headline">{shown.headline}</h1>
        <div className="byline"><strong>{shown.publisher}</strong><span>{[shown.author && shown.author.toLowerCase() !== shown.publisher.toLowerCase() ? `By ${shown.author}` : '', when(shown.published_at), shown.words ? readTime(shown.words) : ''].filter(Boolean).join(', ')}</span></div>
      </div>
      {complete ? (
        <StoryTabs id={id} start={start} needsWriting={needsWriting} versionId={row?.id ?? null} needsCompare={!!row && !row.comparison}
          original={original}
          ours={row && (removed ? <div className="note-box"><strong>You chose to keep only the original</strong><p>Nuspaper’s version is hidden for this story.</p><ActionRestore id={row.id} /></div> : <>
            <p className="written"><span className={`tag ${row.status === 'approved' ? 'fact' : 'analysis'}`}>{row.status === 'approved' ? 'Approved by you' : 'Not reviewed'}</span> Written by AI ({row.model}) from {from}.{row.payload.thin ? ' The source text is short, so this version is too.' : ''}</p>
            <OurVersion a={row.payload} storyId={id} />
          </>)}
          compare={row && !removed ? <Compare row={row} reports={reports} id={id} /> : null} />
      ) : original}
      <NoteTool storyId={id} />
      {related.length > 0 && <section className="desk"><h2>Read next</h2><div className="desk-grid n4">{related.map((s) => <StoryItem key={s.id} s={s} />)}</div></section>}
    </main>
  );
}
