import type { Metadata } from 'next';
import Link from 'next/link';
import { AnalyseButton, CompareButton, NewslyVersion, NoteTool, ReadTracker, ReviewButtons, SaveButton } from '@/components/client';
import { BackLink } from '@/components/ui';
import { categoryBySlug } from '@/lib/categories';
import { clock, plural, sourceLabel, when } from '@/lib/format';
import { loadStory } from '@/lib/story';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;
export const metadata: Metadata = { title: 'Story' };
type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string; a?: string }> };

const KIND = { match: ['Matches', 'fact'], softer: ['Tone changed', 'analysis'], stronger: ['Tone changed', 'analysis'], unsupported: ['Not supported', 'analysis'] } as const;

export default async function Story({ params, searchParams }: Props) {
  const { id } = await params;
  const { tab: t, a } = await searchParams;
  const tab = t === 'newsly' || t === 'compare' ? t : 'original';
  const { story, reports, row, stale } = await loadStory(id);
  const cat = categoryBySlug(story.category);
  const shown = reports.find((r) => r.id === a) ?? reports.find((r) => r.headline === story.headline) ?? reports[0];
  const status = !row ? 'No version yet' : row.status === 'approved' ? 'Approved' : 'Not reviewed';
  const saved = Array.isArray(story.saved_stories) ? story.saved_stories.length > 0 : !!story.saved_stories;
  const cost = 'Uses 1 deep read, then it is saved.';
  return (
    <main className="page">
      <header className="top" style={{ padding: '10px 0 0' }}>
        <BackLink href="/" label="Back to news" />
        <span className="quiet">{tab === 'original' ? 'Nothing edited' : status}</span>
        <span style={{ marginTop: 8, marginRight: 12 }}><SaveButton id={id} saved={saved} /></span>
      </header>
      <nav className="segment" aria-label="Version">
        {[['original', 'Original'], ['newsly', 'Newsly’s version'], ['compare', 'Compare']].map(([k, n]) => <Link key={k} replace scroll={false} href={`/story/${id}${k === 'original' ? '' : `?tab=${k}`}`} aria-current={tab === k ? 'page' : undefined}>{n}</Link>)}
      </nav>

      {tab === 'original' && (
        <div className="stack">
          <ReadTracker id={id} />
          {reports.length > 1 && <div className="chips" aria-label="Reports">{reports.map((r) => <Link key={r.id} className="chip" replace scroll={false} href={`/story/${id}?a=${r.id}`} aria-current={r.id === shown.id ? 'true' : undefined}>{r.publisher}, {clock(r.published_at)}</Link>)}</div>}
          <div className="masthead"><strong>{shown.publisher}</strong><span className="quiet">{[shown.publisher_section, `Published ${when(shown.published_at).toLowerCase()}`, shown.author].filter(Boolean).join('. ')}</span></div>
          <h1 className="headline">{shown.headline}</h1>
          <div className="article">{shown.body ? shown.body.split(/\n\n+/).map((x, i) => <p key={i} style={{ margin: 0 }}>{x}</p>) : <p style={{ margin: 0 }}>The publisher’s feed sent only this headline.</p>}</div>
          <a className="btn full" href={shown.url} target="_blank" rel="noopener noreferrer">Read it at {shown.publisher}</a>
          {shown.versions.length > 0 && <details><summary>The publisher has changed this text. See {plural(shown.versions.length, 'earlier version')}</summary>{shown.versions.map((v) => <div key={v.fingerprint} className="block"><p className="quiet">{when(v.seen_at)}</p><strong>{v.headline}</strong><p className="serif" style={{ whiteSpace: 'pre-line' }}>{v.body}</p></div>)}</details>}
          <div className="note-box"><h2>What Newsly added here</h2><p>Only the category, {cat?.name ?? 'not sorted yet'}. The words are what the publisher’s feed sent{shown.body.length < 600 ? ', which is often a short summary of the full article' : ''}. {sourceLabel(story)}.{/not verified/.test(shown.terms) ? ' This is the company’s own statement, not verified by the exchange.' : ''}</p></div>
          {!row && <AnalyseButton id={id} label="Explain this story" />}
          {!row && <p className="quiet">{cost}</p>}
          <NoteTool storyId={id} />
        </div>
      )}

      {tab !== 'original' && !row && <div className="empty"><h1 className="headline">{story.headline}</h1><p>Newsly has not explained this story yet. It will use only the text in the Original tab, check every figure against it, and mark its own reasoning.</p><div style={{ width: '100%' }}><AnalyseButton id={id} label="Explain this story" /></div><p className="quiet">{cost}</p></div>}

      {tab === 'newsly' && row && (
        <div className="stack">
          <h1 className="headline">{story.headline}</h1>
          <p className="quiet">Written by AI ({row.model}) from <Link href={`/story/${id}`}>{[...new Set(row.payload.passages.map((p) => p.publisher))].join(', ')}</Link>. {row.status === 'approved' ? 'You approved this version.' : 'You have not reviewed this yet.'}</p>
          {stale && <div className="note-box"><strong>The source has changed since this was written</strong><AnalyseButton id={id} label="Explain the latest text" /><p>{cost}</p></div>}
          {row.payload.thin && <p className="note-box">The publisher’s feed sent only a short text, so this explanation is limited.</p>}
          <NewslyVersion a={row.payload} storyId={id} />
          <Link className="btn full" href={`/story/${id}?tab=compare`}>{row.status === 'approved' ? 'See the comparison' : 'Compare with the original and review'}</Link>
        </div>
      )}

      {tab === 'compare' && row && (() => {
        const { payload: p, comparison: c } = row;
        const added = [...new Map(Object.values({ ...p.answers, ...p.levels }).flat().filter((s) => s.label !== 'fact').map((s) => [s.text, s])).values()];
        const odd = c?.rows.filter((r) => r.kind !== 'match') ?? [];
        const good = c?.rows.filter((r) => r.kind === 'match') ?? [];
        const names = new Map(reports.map((r) => [`${r.publisher}|${r.headline}`, r]));
        return (
          <div className="stack">
            <h1 className="title" style={{ fontSize: '1.45rem' }}>{c ? `${plural(good.length, 'match', 'matches')}, ${odd.length + c.leftOut.length + added.length} to check` : 'Wording check not run yet'}</h1>
            {!c && <><p className="quiet">Figures, dates and names are already checked. The tone check needs one quick task.</p><CompareButton id={row.id} /></>}
            {odd.map((r, i) => <section key={i} className="block"><div className="meta"><span className={`tag ${KIND[r.kind][1]}`}>{KIND[r.kind][0]}</span>{r.why}</div><div className="sides"><div><b>Publisher</b>{r.publisher}</div><div><b>Newsly</b>{r.newsly}</div></div></section>)}
            {c?.leftOut.map((r, i) => <section key={i} className="block"><div className="meta"><span className="tag analysis">Left out</span>{r.why}</div><div className="sides"><div><b>Publisher</b>{r.publisher}</div><div className="quiet"><b>Newsly</b>Nothing on this</div></div></section>)}
            {added.map((s) => <section key={s.text} className="block"><div className="meta"><span className="tag forecast">Added</span>{s.label === 'forecast' ? 'Newsly’s forecast' : 'Newsly’s analysis'}</div><div className="sides"><div className="quiet"><b>Publisher</b>Not stated as a fact</div><div><b>Newsly</b>{s.text}</div></div></section>)}
            {good.length > 0 && <details><summary>{plural(good.length, 'matching statement')}</summary>{good.map((r, i) => <section key={i} className="block"><div className="sides"><div><b>Publisher</b>{r.publisher}</div><div><b>Newsly</b>{r.newsly}</div></div></section>)}</details>}
            {p.dropped.length > 0 && <details><summary>{plural(p.dropped.length, 'sentence')} removed by the accuracy check</summary>{p.dropped.map((d) => <p key={d.text} className="block"><span className="serif"><s>{d.text}</s></span><span className="quiet">{d.reason}</span></p>)}</details>}
            {names.size > 1 && <section className="block"><h2>How each publisher put it</h2>{[...names.values()].map((r) => <Link key={r.id} className="row" href={`/story/${id}?a=${r.id}`}><span className="grow"><strong>{r.publisher}</strong>{r.headline}</span></Link>)}</section>}
            <div className="sticky-actions"><p className="quiet" role="status">{row.status === 'approved' ? 'You approved Newsly’s version.' : 'Newsly’s version is waiting for your review.'}</p><ReviewButtons id={row.id} status={row.status} /></div>
          </div>
        );
      })()}
    </main>
  );
}
