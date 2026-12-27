import { BackButton } from '@/components/back';
import { PrintButton } from '@/components/print';
import { loadNotes } from '@/lib/notes';
import { requireOwner } from '@/lib/supabase';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Notes' };
export default async function PrintNotes({ searchParams }: { searchParams: Promise<{ c?: string }> }) {
  await requireOwner();
  const { c } = await searchParams;
  const { title, items } = await loadNotes(c ?? null);
  return (
    <main className="page notes-doc">
      <header className="story-top"><BackButton fallback="/library" /><div><PrintButton /></div></header>
      <h1>{title}</h1>
      {items.map((s) => <section key={s.id}><h2>{s.headline}</h2><p className="quiet">{s.publisher}, {s.date}{s.url && <>. <a href={s.url}>{new URL(s.url).hostname.replace(/^www\./, '')}</a></>}</p>{s.notes.map((n, i) => <div key={i}>{n.quote && <blockquote>{n.quote}</blockquote>}{n.note && <p style={{ whiteSpace: 'pre-line' }}>{n.note}</p>}</div>)}</section>)}
      {!items.length && <p>There are no saved stories or notes here yet.</p>}
    </main>
  );
}
