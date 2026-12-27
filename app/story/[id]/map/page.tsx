import Link from 'next/link';
import { redirect } from 'next/navigation';
import { BackLink } from '@/components/ui';
import { loadStory } from '@/lib/story';
import type { Effect } from '@/lib/types';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Impact map' };

function Branch({ e, all }: { e: Effect; all: Effect[] }) {
  return (
    <>
      <div className={`link ${e.kind}`} />
      <div className={`effect ${e.kind}`}><span className={`tag ${e.kind === 'stated' ? 'fact' : 'analysis'}`}>{e.kind === 'stated' ? 'Stated' : 'Possible'}</span><strong>{e.title}</strong><span>{e.detail}</span></div>
      {all.filter((x) => x.parent === e.id).map((x) => <Branch key={x.id} e={x} all={all} />)}
    </>
  );
}
export default async function ImpactMap({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { row } = await loadStory(id);
  const map = row?.payload.map;
  if (!row || !map) redirect(`/story/${id}?tab=nuspaper`);
  const roots = map.effects.filter((e) => !e.parent);
  const stated = map.effects.some((e) => e.kind === 'stated');
  return (
    <main className="page">
      <header className="top" style={{ justifyContent: 'flex-start', gap: 4, padding: '10px 0 8px' }}><BackLink href={`/story/${id}?tab=nuspaper`} label="Back to the story" /><h1 className="title" style={{ fontSize: '1.4rem' }}>Impact map</h1></header>
      <p className="serif" style={{ marginBottom: 16 }}>{map.fromPublisher ? 'Solid boxes follow the publisher’s own framework. ' : stated ? 'Solid boxes are effects the source states. ' : 'The source states no effects of its own. '}Dashed boxes are possible effects added by Nuspaper.</p>
      <div className="map-root">{map.root}</div>
      <div className={`branches${roots.length === 1 ? ' one' : ''}`}>{roots.map((e) => <div key={e.id}><Branch e={e} all={map.effects} /></div>)}</div>
      <Link className="btn full" style={{ marginTop: 20 }} href="/ask">Ask about these effects</Link>
      <p className="quiet" style={{ marginTop: 12 }}>{row.status === 'approved' ? 'You approved this version.' : 'Not reviewed yet.'}</p>
    </main>
  );
}
