import Link from 'next/link';
import { addCollection, deleteNote, moveToCollection } from '@/app/actions';
import { Page } from '@/components/ui';
import { when, plural } from '@/lib/format';
import { must, requireOwner } from '@/lib/supabase';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Library' };
export default async function Library({ searchParams }: { searchParams: Promise<{ c?: string }> }) {
  const { c } = await searchParams;
  const db = await requireOwner();
  const [cols, savedAll, notes, reading] = await Promise.all([
    db.from('collections').select('id,name').order('created_at').order('name'),
    db.from('saved_stories').select('story_id,collection_id,saved_at,stories(headline)').order('saved_at', { ascending: false }).limit(500),
    db.from('notes').select('id,quote,note,created_at,story_id,stories(headline)').order('created_at', { ascending: false }).limit(100),
    db.from('reading').select('story_id,progress,stories(headline)').gte('progress', 1).lt('progress', 95).order('updated_at', { ascending: false }).limit(3),
  ]);
  const collections = must(cols) as { id: string; name: string }[];
  const saved = must(savedAll) as any[], noteList = must(notes) as any[], going = must(reading) as any[];
  const chosen = collections.find((x) => x.id === c);
  const shown = chosen ? saved.filter((s) => s.collection_id === chosen.id) : saved;
  return (
    <Page title="Library">
      <div className="stack wide">
        {going.length > 0 && <section><h2 className="section-title">Continue reading</h2>{going.map((r) => <Link key={r.story_id} className="row" href={`/story/${r.story_id}`}><span className="grow" style={{ gap: 8 }}><strong>{r.stories?.headline}</strong><span className="meta"><span className="bar thin"><i style={{ width: `${r.progress}%` }} /></span>{r.progress}% read</span></span></Link>)}</section>}
        <section><h2 className="section-title">Collections</h2>
          <div className="tiles">{collections.map((x) => <Link key={x.id} className="book" href={chosen?.id === x.id ? '/library' : `/library?c=${x.id}`} aria-current={chosen?.id === x.id ? 'true' : undefined}>{x.name}<small>{plural(saved.filter((s) => s.collection_id === x.id).length, 'story', 'stories')}</small></Link>)}</div>
          <details><summary>Add a collection</summary><form action={addCollection} className="ask-bar"><input className="field" name="name" aria-label="Collection name" required maxLength={60} /><button className="btn solid" style={{ width: 'auto', padding: '0 16px' }}>Add</button></form></details>
        </section>
        <section><h2 className="section-title">{chosen ? chosen.name : 'Saved stories'}</h2>
          {shown.length ? shown.map((s) => (
            <div key={s.story_id} className="row" style={{ flexWrap: 'wrap' }}><Link className="grow" style={{ flexBasis: 220, color: 'var(--ink)' }} href={`/story/${s.story_id}`}><strong>{s.stories?.headline}</strong><span className="quiet">Saved {when(s.saved_at).toLowerCase()}</span></Link>
              <form action={moveToCollection} className="ask-bar"><input type="hidden" name="story" value={s.story_id} /><select className="field" name="collection" aria-label="Collection" defaultValue={s.collection_id ?? ''}><option value="">No collection</option>{collections.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select><button className="btn small" style={{ width: 'auto', padding: '0 14px' }}>Move</button></form></div>
          )) : <p className="quiet">{chosen ? 'Nothing in this collection yet.' : 'Tap the bookmark on a story to keep it here.'}</p>}
        </section>
        <section><h2 className="section-title">Highlights and notes</h2>
          {noteList.length ? noteList.map((n) => <div key={n.id} className="block" style={{ marginBottom: 14 }}>{n.quote && <p className="serif"><mark>{n.quote}</mark></p>}{n.note && <p style={{ whiteSpace: 'pre-line' }}><b>My note:</b> {n.note}</p>}<div className="meta"><Link href={`/story/${n.story_id}`}>{n.stories?.headline}</Link><span>{when(n.created_at)}</span><form action={deleteNote}><input type="hidden" name="id" value={n.id} /><button className="cite" style={{ verticalAlign: 'baseline' }}>Delete</button></form></div></div>) : <p className="quiet">Select words in an article to highlight them. Notes are never sent to an AI.</p>}
        </section>
      </div>
    </Page>
  );
}
