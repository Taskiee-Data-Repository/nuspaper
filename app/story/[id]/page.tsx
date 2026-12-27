import { PadButton } from '@/components/pad';
import type { Metadata } from 'next';
import Link from 'next/link';
import { NoteTool, OurVersion, ReadTracker, StoryAsk, StoryTabs, type Tab } from '@/components/client';
import { Listen } from '@/components/listen';
import { Highlights } from '@/components/marks';
import { MoreMenu, NextStory } from '@/components/reader';
import { BackButton } from '@/components/back';
import { Photo } from '@/components/photo';
import { SaveButton } from '@/components/save';
import { Blocks, StoryItem } from '@/components/ui';
import { categoryBySlug } from '@/lib/categories';
import { relatedStories, storyTimeline, type StoryReport } from '@/lib/data';
import { longDate, plural, readTime, when } from '@/lib/format';
import { LANGUAGES } from '@/lib/page';
import { loadStory } from '@/lib/story';
import { keyWords } from '@/lib/sort';
import { requireOwner } from '@/lib/supabase';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;
export const metadata: Metadata = { title: 'Story' };
type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string; a?: string }> };

const isPrint = (r: StoryReport) => r.url.startsWith('print:');
function Original({ r }: { r: StoryReport }) {
  const why = r.pageState === 'paywall' ? `${r.publisher} keeps the full article for its subscribers.` : r.pageState === 'refused' || r.pageState === null ? `${r.publisher} does not let other apps show the full article.` : r.pageState === 'failed' ? `The full article could not be loaded from ${r.publisher}. Nuspaper will try again.` : `${r.publisher} published only this short text.`;
  return (
    <div className="stack wide">
      {r.english && <div className="note-box"><strong>{r.english.from === 'ai' ? `Translated from ${LANGUAGES[r.english.language] ?? 'the original'} by AI` : 'Official English version'}</strong><p>{r.english.from === 'ai' ? 'Every figure matches the original release. ' : 'Published by the same office. '}<a href={r.url} target="_blank" rel="noopener noreferrer">See the original release</a></p></div>}
      <div className="article">{r.complete ? <Blocks blocks={r.blocks} /> : r.body ? r.body.split(/\n\n+/).map((x, i) => <p key={i}>{x}</p>) : null}</div>
      {!r.complete && <p className="note-box">{why}</p>}
      <div className="published">{isPrint(r) ? <p><strong>{r.publisher}</strong> printed this on {r.publisher_section?.toLowerCase()} of its {longDate(new Date(r.published_at)).replace(/^\w+, /, '')} edition. {r.blocks.some((b) => b.t === 'img' && /^Printed page \d+$/.test(b.c ?? '')) ? 'The PDF was a picture, so the words were read from it on your device. Nothing was rewritten, but a letter or figure can be misread, so check important numbers on the printed page.' : 'It was copied from the PDF you uploaded, with nothing rewritten.'}{/□/.test(r.headline) || r.blocks.some((b) => 'x' in b && b.x.includes('□')) ? ' A □ marks a letter that could not be read for certain.' : ''}</p> : <><p><strong>{r.publisher}</strong> {r.complete ? (r.english?.from === 'ai' ? 'wrote the original of this release.' : 'wrote this article. It is shown in full, with nothing changed.') : 'wrote this text. Nothing is changed.'}{/not verified/.test(r.terms) ? ' It is the company’s own statement, not verified by the exchange.' : ''}</p><a className="btn small" href={r.english?.url ?? r.url} target="_blank" rel="noopener noreferrer">Open at {r.publisher}</a></>}</div>
      {r.versions.length > 0 && <details><summary>The publisher has changed this text. See {plural(r.versions.length, 'earlier version')}</summary>{r.versions.map((v) => <div key={v.fingerprint} className="block"><p className="quiet">{when(v.seen_at)}</p><strong>{v.headline}</strong><p className="serif" style={{ whiteSpace: 'pre-line' }}>{v.body}</p></div>)}</details>}
    </div>
  );
}

export default async function Story({ params, searchParams }: Props) {
  const { id } = await params;
  const { tab: t, a } = await searchParams;
  const start: Tab = t === 'newsly' || t === 'nuspaper' ? 'nuspaper' : 'original';
  const { story, reports, lead, complete, row, needsWriting } = await loadStory(id);
  const db = await requireOwner();
  const [line, near] = await Promise.all([storyTimeline(db, { id, headline: story.headline }), relatedStories(db, { id, headline: story.headline, category: story.category })]);
  const timeline = line.length > 1 ? line : [];
  const related = near.filter((s) => !timeline.some((t) => t.id === s.id));
  const quotes = ((story.notes ?? []) as { quote: string | null }[]).flatMap((n) => (n.quote ? [n.quote] : []));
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
      <header className="story-top"><BackButton fallback="/" /><div><PadButton /><Listen id={id} headline={shown.headline} /><SaveButton id={id} saved={saved} /><MoreMenu id={id} headline={shown.headline} publisher={shown.publisher} url={isPrint(shown) ? null : shown.url} topics={keyWords(shown.headline).names.slice(0, 4)} /></div></header>
      {image && <Photo src={image} alt={shown.caption ?? ''} credit={credit} eager className="cover" />}
      <div className="heading">
        {cat && <Link className="section-name" href={`/?category=${cat.slug}`}>{cat.name}</Link>}
        <h1 className="headline">{shown.headline}</h1>
        <div className="byline"><strong>{shown.publisher}</strong><span>{[shown.author && shown.author.toLowerCase() !== shown.publisher.toLowerCase() ? `By ${shown.author}` : '', isPrint(shown) ? `${longDate(new Date(shown.published_at)).replace(/^\w+, /, '')} print edition, ${shown.publisher_section?.toLowerCase()}` : when(shown.published_at), shown.words ? readTime(shown.words) : ''].filter(Boolean).join(', ')}</span></div>
      </div>
      {complete ? (
        <StoryTabs id={id} start={start} needsWriting={needsWriting} original={original}
          ours={row && <>
            <p className="written">Written by AI ({row.model}) from {from}.{row.payload.thin ? ' The source text is short, so this version is too.' : ''}</p>
            <OurVersion a={row.payload} storyId={id} />
          </>} />
      ) : original}
      <Highlights storyId={id} quotes={quotes} />
      <NextStory id={id} fallback={related[0] ? { id: related[0].id, headline: related[0].headline, image: related[0].image_url } : null} />
      {timeline.length > 0 && <section className="desk timeline"><h2>How this developed</h2><ol>{[...timeline, { id, headline: story.headline, last_changed: story.last_changed, publisher: '' }].sort((a, b) => (a.last_changed < b.last_changed ? 1 : -1)).map((s) => <li key={s.id} aria-current={s.id === id ? 'true' : undefined}><span className="quiet">{when(s.last_changed)}{s.publisher && `, ${s.publisher}`}</span>{s.id === id ? <strong>{s.headline}</strong> : <Link href={`/story/${s.id}`}>{s.headline}</Link>}</li>)}</ol></section>}
      <StoryAsk id={id} />
      <NoteTool storyId={id} />
      {related.length > 0 && <section className="desk"><h2>Read next</h2><div className="desk-grid n4">{related.map((s) => <StoryItem key={s.id} s={s} />)}</div></section>}
    </main>
  );
}
