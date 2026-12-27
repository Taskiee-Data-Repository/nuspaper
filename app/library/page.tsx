import Link from 'next/link';
import { deleteCollection, deleteNote } from '@/app/actions';
import { PlayAll } from '@/components/listen';
import { PadOpen } from '@/components/pad';
import { Photo } from '@/components/photo';
import { SaveButton } from '@/components/save';
import { Page } from '@/components/ui';
import { listCollections } from '@/lib/collections';
import { COLOURS } from '@/lib/marks';
import { coloursOf } from '@/lib/mark-store';
import { when, plural } from '@/lib/format';
import { must, requireOwner } from '@/lib/supabase';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Library' };
type Q = { c?: string; hl?: string };
const NoteExport = ({ c }: { c?: string }) => <div className="chips"><a className="btn small" href={`/api/export/notes${c ? `?c=${c}` : ''}`} download>Notes as Word</a><Link className="btn small" href={`/library/print${c ? `?c=${c}` : ''}`}>Notes as PDF</Link></div>;
export default async function Library({ searchParams }: { searchParams: Promise<Q> }) {
  const { c, hl } = await searchParams;
  const db = await requireOwner();
  const [cols, savedAll, notes, reading] = await Promise.all([
    listCollections(),
    db.from('saved_stories').select('story_id,collection_id,saved_at,stories(headline,title,image_url)').order('saved_at', { ascending: false }).limit(500),
    db.from('notes').select('id,quote,note,created_at,story_id,stories(headline)').order('created_at', { ascending: false }).limit(100),
    db.from('reading').select('story_id,progress,stories(headline)').gte('progress', 1).lt('progress', 95).order('updated_at', { ascending: false }).limit(3),
  ]);
  const collections = cols;
  const saved = must(savedAll) as any[], noteList = must(notes) as any[], going = must(reading) as any[];
  const colours = await coloursOf(noteList.filter((n) => n.quote).map((n) => n.id));
  const colour = (n: any) => (n.quote ? colours.get(n.id) ?? 'yellow' : '');
  const has = COLOURS.filter(([k]) => noteList.some((n) => colour(n) === k));
  const notesShown = has.some(([k]) => k === hl) ? noteList.filter((n) => colour(n) === hl) : noteList;
  const chosen = collections.find((x) => x.id === c);
  const shown = chosen ? saved.filter((s) => s.collection_id === chosen.id) : saved;
  return (
    <Page title="Library">
      <div className="stack wide">
        {going.length > 0 && <section><h2 className="section-title">Continue reading</h2>{going.map((r) => <Link key={r.story_id} className="row" href={`/story/${r.story_id}`}><span className="grow" style={{ gap: 8 }}><strong>{r.stories?.headline}</strong><span className="meta"><span className="bar thin"><i style={{ width: `${r.progress}%` }} /></span>{r.progress}% read</span></span></Link>)}</section>}
        <section className="with-tools"><div><h2 className="section-title">Notepad</h2><p className="quiet">Pages for your own writing. You can link stories to them.</p></div><PadOpen /></section>
        <section><h2 className="section-title">Collections</h2>
          {collections.length ? <div className="tiles">{collections.map((x) => <Link key={x.id} className="book" href={chosen?.id === x.id ? '/library' : `/library?c=${x.id}`} aria-current={chosen?.id === x.id ? 'true' : undefined}>{x.name}<small>{plural(x.stories, 'story', 'stories')}</small></Link>)}</div>
            : <p className="quiet">You have no collections yet. Tap the bookmark on any story and name your first one.</p>}
        </section>
        {(shown.length > 0 || chosen) && <section><div className="with-tools"><h2 className="section-title">{chosen ? chosen.name : 'All saved stories'}</h2><div className="chips"><PlayAll stories={shown.map((s) => ({ id: s.story_id, headline: s.stories?.title ?? s.stories?.headline ?? '' }))} />{chosen && <NoteExport c={chosen.id} />}</div></div>
          {shown.map((s) => <div key={s.story_id} className="row saved-row"><Link className="grow" href={`/story/${s.story_id}`}><strong>{s.stories?.title ?? s.stories?.headline}</strong><span className="quiet">{collections.find((x) => x.id === s.collection_id)?.name ?? 'No collection'}, saved {when(s.saved_at).toLowerCase()}</span></Link>{s.stories?.image_url && <Photo src={s.stories.image_url} className="thumb" />}<SaveButton id={s.story_id} saved /></div>)}
          {!shown.length && <p className="quiet">Nothing in this collection yet.</p>}
          {chosen && <form action={deleteCollection} style={{ marginTop: 14 }}><input type="hidden" name="id" value={chosen.id} /><button className="btn small">Delete this collection</button><p className="quiet" style={{ marginTop: 6 }}>Its stories stay saved.</p></form>}
        </section>}
        <section id="marks"><div className="with-tools"><h2 className="section-title">Highlights and notes</h2>{noteList.length > 0 && <NoteExport />}</div>
          {has.length > 1 && <nav className="chips by-colour" aria-label="Highlight colour"><Link className="chip" href="/library#marks" aria-current={notesShown === noteList ? 'true' : undefined}>All</Link>{has.map(([k, n]) => <Link key={k} className="chip" href={`/library?hl=${k}#marks`} aria-current={hl === k ? 'true' : undefined}><i className={`swatch ${k}`} />{n}</Link>)}</nav>}
          {noteList.length ? notesShown.map((n) => <div key={n.id} className="block" style={{ marginBottom: 14 }}>{n.quote && <p className="serif"><mark className={colour(n)}>{n.quote}</mark></p>}{n.note && <p style={{ whiteSpace: 'pre-line' }}><b>My note:</b> {n.note}</p>}<div className="meta"><Link href={`/story/${n.story_id}`}>{n.stories?.headline}</Link><span>{when(n.created_at)}</span><form action={deleteNote}><input type="hidden" name="id" value={n.id} /><button className="cite" style={{ verticalAlign: 'baseline' }}>Delete</button></form></div></div>) : <p className="quiet">Select words in an article to highlight them. Notes are never sent to an AI.</p>}
        </section>
      </div>
    </Page>
  );
}
