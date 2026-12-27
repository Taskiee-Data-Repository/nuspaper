'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { mute } from '@/app/actions';
import { replaceTrail } from './back';
import { queueTrack, usePlayer } from './listen';
import { Photo } from './photo';

export type Entry = { href: string; id: string; headline: string; meta: string; image: string; read: boolean };
type List = { title: string; items: Entry[] };
const KEY = 'nuspaper-list';
export const storyId = (href: string) => href.match(/^\/story\/([0-9a-f-]{36})/i)?.[1] ?? '';
export const readList = (): List | null => { try { const l = JSON.parse(sessionStorage.getItem(KEY) ?? 'null'); return l?.items?.length ? l : null; } catch { return null; } };

/** Remembers the list a story was opened from, so you can move to the next one without going back. */
export function rememberList() {
  const items: Entry[] = [];
  for (const a of document.querySelectorAll<HTMLAnchorElement>('main a.story-main')) {
    const href = a.getAttribute('href') ?? '', id = storyId(href);
    if (!id || a.closest('details:not([open])') || !a.getClientRects().length || items.some((i) => i.id === id)) continue;
    items.push({ href, id, headline: a.querySelector('h2,h3')?.textContent ?? '', meta: [...a.querySelectorAll('.meta > :not(.sr)')].slice(0, 2).map((x) => x.textContent).join(', '), image: a.querySelector('img')?.src ?? '', read: !!a.closest('.is-read') });
  }
  if (items.length > 1) try { sessionStorage.setItem(KEY, JSON.stringify({ title: document.querySelector('main h1')?.textContent ?? 'Stories', items: items.slice(0, 120) })); } catch { /* private mode */ }
}
export function neighbours(id: string) {
  const list = readList();
  const at = list?.items.findIndex((i) => i.id === id) ?? -1;
  return { list, at, prev: at > 0 ? list!.items[at - 1] : null, next: at >= 0 ? list!.items[at + 1] ?? null : null };
}

/** The list beside the article, on laptops and on an iPad held sideways. */
export function ListPane() {
  const path = usePathname();
  const id = storyId(path);
  const [list, setList] = useState<List | null>(null);
  const [seen, setSeen] = useState<string[]>([]);
  const box = useRef<HTMLElement>(null);
  useEffect(() => { const n = neighbours(id); setList(n.at >= 0 ? n.list : null); setSeen((s) => (s.includes(id) ? s : [...s, id])); }, [id]);
  useEffect(() => {
    const el = box.current?.querySelector<HTMLElement>('[aria-current]');
    if (!el || !box.current) return;
    const r = el.getBoundingClientRect(), b = box.current.getBoundingClientRect();
    if (r.top < b.top + 60 || r.bottom > b.bottom - 20) box.current.scrollTo({ top: box.current.scrollTop + r.top - b.top - b.height / 3 });
  }, [id, list]);
  if (!list) return null;
  return (
    <aside className="list-pane" ref={box} aria-label={`Stories in ${list.title}`}>
      <h2>{list.title === 'Nuspaper' ? 'Front page' : list.title}</h2>
      {list.items.map((i) => <Link key={i.id} href={i.href} replace onClick={replaceTrail} aria-current={i.id === id ? 'page' : undefined} className={i.id !== id && (i.read || seen.includes(i.id)) ? 'is-read' : undefined}><span><strong>{i.headline}</strong><small>{i.meta}</small></span>{i.image && <Photo src={i.image} className="thumb" />}</Link>)}
    </aside>
  );
}

/** Next and previous: buttons, a swipe on touch screens, and arrow keys. */
export function NextStory({ id, fallback }: { id: string; fallback: { id: string; headline: string; image: string | null } | null }) {
  const router = useRouter();
  const [n, setN] = useState<{ prev: Entry | null; next: Entry | null; place: string }>({ prev: null, next: null, place: '' });
  useEffect(() => { const x = neighbours(id); setN({ prev: x.prev, next: x.next, place: x.at >= 0 && x.list ? `${x.at + 1} of ${x.list.items.length}` : '' }); }, [id]);
  const go = useCallback((e: Entry | null) => { if (!e) return; replaceTrail(); router.replace(e.href); }, [router]);
  useEffect(() => {
    let x = 0, y = 0, at = 0, ok = false;
    const down = (e: TouchEvent) => {
      const t = e.touches[0], el = e.target as Element;
      // Leaves the screen edge to the system's own back gesture, and sideways-scrolling parts to themselves.
      ok = e.touches.length === 1 && t.clientX > 28 && t.clientX < innerWidth - 28 && !el.closest('.table,.prompts,.levels,.speeds,.tabbar,.audio,dialog,textarea,input') && !!el.closest('main');
      x = t.clientX; y = t.clientY; at = Date.now();
    };
    const up = (e: TouchEvent) => {
      const t = e.changedTouches[0], dx = t.clientX - x, dy = t.clientY - y;
      if (!ok || Date.now() - at > 600 || Math.abs(dx) < 80 || Math.abs(dx) < 2.4 * Math.abs(dy) || getSelection()?.toString()) return;
      go(dx < 0 ? n.next : n.prev);
    };
    const key = (e: Event) => go((e as CustomEvent<string>).detail === 'next' ? n.next : n.prev);
    document.addEventListener('touchstart', down, { passive: true }); document.addEventListener('touchend', up, { passive: true }); addEventListener('nuspaper-go', key);
    return () => { document.removeEventListener('touchstart', down); document.removeEventListener('touchend', up); removeEventListener('nuspaper-go', key); };
  }, [n, go]);
  const next = n.next ?? (fallback && !n.place ? { href: `/story/${fallback.id}`, id: fallback.id, headline: fallback.headline, meta: '', image: fallback.image ?? '', read: false } : null);
  if (!next && !n.prev) return null;
  return (
    <nav className="next-story" aria-label="Next story">
      {next && <Link href={next.href} replace={!!n.next} onClick={n.next ? replaceTrail : undefined} className="next-link">{next.image && <Photo src={next.image} className="thumb" />}<span><small>Next story{n.place && `, ${n.place}`}</small><strong>{next.headline}</strong></span><svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg></Link>}
      {n.prev && <button className="cite prev" onClick={() => go(n.prev)}>Previous: {n.prev.headline}</button>}
    </nav>
  );
}

/** Share, queue, mute and open the original. */
export function MoreMenu({ id, headline, publisher, url, topics }: { id: string; headline: string; publisher: string; url: string | null; topics: string[] }) {
  const box = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [msg, setMsg] = useState('');
  const [own, setOwn] = useState('');
  const [can, setCan] = useState(false);
  const p = usePlayer();
  const router = useRouter();
  useEffect(() => setCan('speechSynthesis' in window), []);
  useEffect(() => { if (open) { setMsg(''); box.current?.showModal(); } }, [open]);
  const share = async () => {
    // Only the headline and the publisher's own link are shared, never the copied article.
    const data = url ? { title: headline, text: `${headline} (${publisher})`, url } : { title: headline, text: `${headline} (${publisher})` };
    if (navigator.share && matchMedia('(pointer: coarse)').matches) { try { await navigator.share(data); box.current?.close(); } catch { /* closed the share sheet */ } return; }
    try { await navigator.clipboard.writeText(url ? `${headline}\n${url}` : data.text); setMsg('Copied. Paste it anywhere.'); } catch { setMsg('Copying was blocked by the browser.'); }
  };
  const hide = async (t: string) => { try { const r = await mute(t); setMsg(r.message ?? ''); if (r.ok) { setOwn(''); router.refresh(); } } catch { setMsg('That did not go through. Please try again.'); } };
  const queued = p.tracks.some((t) => t.id === id);
  const row = (label: string, run: () => void, off?: boolean): ReactNode => <li><button disabled={off} onClick={run}><span>{label}</span></button></li>;
  return (
    <>
      <button className="icon-btn" aria-label="More" aria-haspopup="dialog" onClick={() => setOpen(true)}><svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h.01M12 12h.01M19 12h.01" strokeWidth="3.500" /></svg></button>
      {open && <dialog ref={box} className="sheet" aria-labelledby="more-title" onClose={() => setOpen(false)} onClick={(e) => { if (e.target === e.currentTarget) e.currentTarget.close(); }}><div className="sheet-body">
        <header><h2 id="more-title">This story</h2><button className="close" aria-label="Close" onClick={() => box.current?.close()}><svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg></button></header>
        <ul>{row(url ? 'Share the headline and link' : 'Share the headline', share)}{can && row(queued ? 'In your listening queue' : 'Add to listening queue', () => { queueTrack({ id, headline, what: 'Full article' }); setMsg('Added to your listening queue.'); }, queued)}{url && <li><a href={url} target="_blank" rel="noopener noreferrer">Open at {publisher}</a></li>}</ul>
        <form onSubmit={(e) => { e.preventDefault(); if (own.trim()) hide(own); }}><strong>Hide stories about</strong>{topics.length > 0 && <div className="chips">{topics.map((t) => <button type="button" key={t} className="chip" onClick={() => hide(t)}>{t}</button>)}</div>}<div className="ask-bar"><input className="field" aria-label="Topic to hide" placeholder="Any company or topic" value={own} maxLength={50} onChange={(e) => setOwn(e.target.value)} /><button className="btn" style={{ width: 'auto', padding: '0 16px' }} disabled={!own.trim()}>Hide</button></div></form>
        {msg && <p className="quiet" role="status">{msg}</p>}
      </div></dialog>}
    </>
  );
}
