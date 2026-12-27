import Link from 'next/link';
import { follow, unfollow } from '@/app/actions';
import { Photo } from '@/components/photo';
import { BackLink, Icon, Page, StoryList } from '@/components/ui';
import { CATEGORIES, PLACES } from '@/lib/categories';
import { categoryPhotos, listStories, orTerms, searchStories } from '@/lib/data';
import { plural } from '@/lib/format';
import { must, requireOwner } from '@/lib/supabase';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Explore' };
type Follow = { id: string; label: string; kind: string; terms: string[] };

export default async function Explore({ searchParams }: { searchParams: Promise<{ q?: string; f?: string }> }) {
  const p = await searchParams;
  const db = await requireOwner();
  const follows = must(await db.from('follows').select('id,label,kind,terms').order('label')) as Follow[];
  const chosen = follows.find((f) => f.id === p.f);
  const q = (p.q ?? '').trim().slice(0, 200);
  const box = (
    <form action="/explore" role="search" className="ask-bar" style={{ marginBottom: 20 }}>
      <input className="field" type="search" name="q" aria-label="Search" placeholder="Search stories, companies, topics" defaultValue={q} />
      <button className="btn solid" aria-label="Search"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.200" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m16 16 5 5" /></svg></button>
    </form>
  );
  if (q || chosen) {
    const ids = await searchStories(db, chosen ? orTerms(chosen.terms) : q);
    const found = await listStories(db, { ids, limit: 60 });
    // Search keeps best matches first; a followed name shows the latest first.
    if (!chosen) found.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
    return (
      <Page title={chosen?.label ?? 'Search'} right={<BackLink href="/explore" label="Back to Explore" />}>
        {!chosen && box}
        <p className="quiet">{plural(found.length, 'story', 'stories')} in your saved news</p>
        {found.length ? <StoryList stories={found} /> : <p className="empty">{chosen ? 'Nothing collected about this yet. New items appear after the next collection.' : 'No match. Try fewer or simpler words.'}</p>}
        {chosen && <form action={unfollow} style={{ marginTop: 16 }}><input type="hidden" name="id" value={chosen.id} /><button className="btn small">Stop following</button></form>}
      </Page>
    );
  }
  const photos = await categoryPhotos(db);
  const fresh = await Promise.all(follows.slice(0, 20).map(async (f) => (await listStories(db, { ids: await searchStories(db, orTerms(f.terms), 30), limit: 30 }))));
  return (
    <Page title="Explore">
      {box}
      <div className="stack wide">
        <section><h2 className="section-title">Following</h2>
          {follows.map((f, i) => { const day = (fresh[i] ?? []).filter((s) => Date.now() - Date.parse(s.last_changed) < 24 * 3600e3); return <Link key={f.id} className="row" href={`/explore?f=${f.id}`}><span className="grow"><strong>{f.label}</strong><span className="quiet">{fresh[i]?.[0]?.headline ?? 'Nothing collected yet'}</span></span>{day.length > 0 && <span className="badge">{day.length} new</span>}</Link>; })}
          <details><summary>Follow a company, industry or topic</summary>
            <form action={follow} className="stack" style={{ paddingTop: 8 }}>
              <label className="stacked">Name<input className="field" name="label" required minLength={3} maxLength={60} placeholder="Tata Motors" /></label>
              <label className="stacked">Other names, separated by commas<input className="field" name="other" maxLength={200} placeholder="Jaguar Land Rover, JLR" /></label>
              <label className="stacked">Type<select className="field" name="kind"><option value="company">Company</option><option value="industry">Industry</option><option value="topic">Topic</option></select></label>
              <button className="btn solid small">Follow</button>
              <p className="quiet">Company names you follow also bring in their NSE filings.</p>
            </form>
          </details>
        </section>
        <section><h2 className="section-title">Categories</h2><div className="tiles">{CATEGORIES.map((c) => <Link key={c.slug} className="cat-tile" href={`/?category=${c.slug}`}>{photos[c.slug] && <Photo src={photos[c.slug]} />}<span><Icon d={c.icon} />{c.short}</span></Link>)}</div></section>
        <section><h2 className="section-title">Places</h2><div className="chips">{PLACES.map((x) => <Link key={x} className="chip" href={`/?place=${encodeURIComponent(x)}`}>{x}</Link>)}</div></section>
      </div>
    </Page>
  );
}
