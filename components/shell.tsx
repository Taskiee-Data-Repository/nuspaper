'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { quickFind } from '@/app/actions';
import { rememberList, storyId } from './reader';
import { toggleListen } from './listen';
import { autoDownload } from './offline';
import { openPad } from './pad';
import { UploadSheet } from './upload';

const PLACES: [string, string][] = [['Front page', '/'], ['Today', '/?when=today'], ['Yesterday', '/?when=yesterday'], ['Economic Times', '/?paper=economic-times'], ['Mint', '/?paper=mint'], ['Financial Express', '/?paper=financial-express'], ['Explore', '/explore'], ['Intelligence', '/ask'], ['Daily briefing', '/briefing'], ['Library', '/library'], ['Settings', '/settings'], ['Usage and feeds', '/usage'],
  ['Economy', '/?category=economy'], ['Markets', '/?category=markets'], ['Business', '/?category=business'], ['Industry', '/?category=industry'], ['Technology', '/?category=technology'], ['Global', '/?category=global'], ['Public affairs', '/?category=public'], ['Careers', '/?category=careers'], ['Energy', '/?category=energy'], ['Startups', '/?category=startups']];
export const KEYS: [string, string][] = [['/ or Ctrl K', 'Search'], ['J and K', 'Next and previous story'], ['Enter', 'Open the marked story'], ['U', 'Back to the list'], ['B', 'Bookmark'], ['L', 'Listen or stop'], ['N', 'Open or close the notepad'], ['V', 'Switch between the two versions'], ['?', 'Show these shortcuts']];

export const openSearch = () => dispatchEvent(new Event('nuspaper-search'));
export function SearchButton({ wide }: { wide?: boolean }) {
  return wide
    ? <button className="side-search" onClick={openSearch}><svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM16 16l5 5" /></svg>Search<kbd>/</kbd></button>
    : <button className="icon-btn tool" aria-label="Search" onClick={openSearch}><svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM16 16l5 5" /></svg></button>;
}

function Palette({ onClose }: { onClose: () => void }) {
  const box = useRef<HTMLDialogElement>(null);
  const [q, setQ] = useState('');
  const [found, setFound] = useState<Awaited<ReturnType<typeof quickFind>>>([]);
  const [state, setState] = useState<'idle' | 'busy' | 'failed'>('idle');
  const [at, setAt] = useState(0);
  const router = useRouter();
  useEffect(() => { box.current?.showModal(); }, []);
  useEffect(() => {
    setAt(0);
    if (q.trim().length < 2) { setFound([]); setState('idle'); return; }
    let live = true;
    setState('busy');
    const t = setTimeout(() => quickFind(q).then((r) => { if (live) { setFound(r); setState('idle'); } }).catch(() => { if (live) setState('failed'); }), 220);
    return () => { live = false; clearTimeout(t); };
  }, [q]);
  const low = q.trim().toLowerCase();
  const rows = [...PLACES.filter(([n]) => !low || n.toLowerCase().includes(low)).slice(0, low ? 5 : 9).map(([label, href]) => ({ href, label, sub: '' })), ...found.map((f) => ({ href: `/story/${f.id}`, label: f.headline, sub: `${f.publisher}, ${f.when.toLowerCase()}` })), ...(low.length > 1 ? [{ href: `/explore?q=${encodeURIComponent(q.trim())}`, label: `See everything about “${q.trim()}”`, sub: '' }] : [])];
  const go = (href: string) => { box.current?.close(); router.push(href); };
  return (
    <dialog ref={box} className="sheet palette" aria-label="Search" onClose={onClose} onClick={(e) => { if (e.target === e.currentTarget) e.currentTarget.close(); }}>
      <input className="field" type="search" autoFocus role="combobox" aria-expanded="true" aria-controls="found" aria-activedescendant={rows[at] ? `f${at}` : undefined} aria-label="Search stories and pages" placeholder="Search stories, papers and pages" value={q} maxLength={100} onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'ArrowDown') { e.preventDefault(); setAt(Math.min(rows.length - 1, at + 1)); } else if (e.key === 'ArrowUp') { e.preventDefault(); setAt(Math.max(0, at - 1)); } else if (e.key === 'Enter' && rows[at]) { e.preventDefault(); go(rows[at].href); } }} />
      <ul id="found" role="listbox" aria-label="Results">{rows.map((r, i) => <li key={`${r.href}${i}`} id={`f${i}`} role="option" aria-selected={i === at} onMouseMove={() => { if (at !== i) setAt(i); }} onClick={() => go(r.href)}><span>{r.label}</span>{r.sub && <small>{r.sub}</small>}</li>)}</ul>
      {state !== 'idle' && <p className="quiet" role="status">{state === 'busy' ? 'Searching your news…' : 'Search could not reach your news. Check your connection.'}</p>}
    </dialog>
  );
}
function Keys({ onClose }: { onClose: () => void }) {
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => { box.current?.showModal(); }, []);
  return <dialog ref={box} className="sheet" aria-labelledby="keys" onClose={onClose} onClick={(e) => { if (e.target === e.currentTarget) e.currentTarget.close(); }}><div className="sheet-body"><header><h2 id="keys">Keyboard shortcuts</h2><button className="close" aria-label="Close" onClick={() => box.current?.close()}><svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg></button></header><KeyList /></div></dialog>;
}
export const KeyList = () => <dl className="keys">{KEYS.map(([k, v]) => <div key={k}><dt><kbd>{k}</kbd></dt><dd>{v}</dd></div>)}</dl>;

/** Things that work on every page. */
export function Shell() {
  const path = usePathname();
  const router = useRouter();
  const [search, setSearch] = useState(false);
  const [keys, setKeys] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [over, setOver] = useState(false);
  const [note, setNote] = useState('');
  const mark = useRef(-1);
  const out = path === '/login';

  useEffect(() => { mark.current = -1; }, [path]);
  // The list you return to was drawn before you read the story, so the marks are brought up to date here.
  useEffect(() => {
    if (out || path.startsWith('/story/')) return;
    const paint = () => { try { const all = JSON.parse(sessionStorage.getItem('nuspaper-progress') ?? '{}') as Record<string, number>; for (const a of document.querySelectorAll('main .story .story-main')) if ((all[storyId(a.getAttribute('href') ?? '')] ?? 0) >= 15) a.closest('.story')?.classList.add('is-read'); } catch { /* private mode */ } };
    paint(); const t = setTimeout(paint, 600);
    return () => clearTimeout(t);
  }, [path, out]);
  useEffect(() => {
    if (out) return;
    const open = () => setSearch(true);
    const list = (e: MouseEvent) => { const a = (e.target as Element).closest?.('a[href^="/story/"]'); if (a && a.closest('main') && !location.pathname.startsWith('/story/')) rememberList(); };
    addEventListener('nuspaper-search', open); document.addEventListener('click', list, true);
    return () => { removeEventListener('nuspaper-search', open); document.removeEventListener('click', list, true); };
  }, [out]);
  useEffect(() => { if (!out) autoDownload(); }, [out]);

  // A PDF shared from another app, opened with Nuspaper, or dropped on the window.
  useEffect(() => {
    if (out) return;
    const shared = new URLSearchParams(location.search).get('shared');
    if (shared) {
      history.replaceState(null, '', location.pathname);
      if (shared === 'again') setNote('Nuspaper was still starting. Please share the PDF once more.');
      else caches.open('nuspaper-shared').then(async (c) => { const r = await c.match('/shared.pdf'); if (!r) return; const b = await r.blob(); await c.delete('/shared.pdf'); setFile(new File([b], decodeURIComponent(r.headers.get('X-Name') ?? 'paper.pdf'), { type: 'application/pdf' })); }).catch(() => {});
    }
    (window as any).launchQueue?.setConsumer(async (p: any) => { const h = p?.files?.[0]; if (h) setFile(await h.getFile()); });
    let depth = 0;
    const has = (e: DragEvent) => [...(e.dataTransfer?.types ?? [])].includes('Files') && !document.querySelector('dialog[open]');
    const enter = (e: DragEvent) => { if (has(e)) { depth++; setOver(true); } };
    const move = (e: DragEvent) => { if (has(e)) e.preventDefault(); };
    const leave = () => { depth = Math.max(0, depth - 1); if (!depth) setOver(false); };
    const drop = (e: DragEvent) => { depth = 0; setOver(false); if (!has(e)) return; e.preventDefault(); const f = [...(e.dataTransfer?.files ?? [])].find((x) => /pdf$/i.test(x.type) || /\.pdf$/i.test(x.name)); if (f) setFile(f); else setNote('Only a newspaper PDF can be dropped here.'); };
    document.addEventListener('dragenter', enter); document.addEventListener('dragover', move); document.addEventListener('dragleave', leave); document.addEventListener('drop', drop);
    return () => { document.removeEventListener('dragenter', enter); document.removeEventListener('dragover', move); document.removeEventListener('dragleave', leave); document.removeEventListener('drop', drop); };
  }, [out]);
  useEffect(() => { if (!note) return; const t = setTimeout(() => setNote(''), 6000); return () => clearTimeout(t); }, [note]);

  const onKey = useCallback((e: KeyboardEvent) => {
    const el = e.target as HTMLElement;
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setSearch(true); return; }
    if (e.metaKey || e.ctrlKey || e.altKey || el.closest('input,textarea,select,[contenteditable]') || document.querySelector('dialog[open]')) return;
    const id = storyId(location.pathname);
    const cards = () => [...document.querySelectorAll<HTMLElement>('main .story')].filter((x) => x.getClientRects().length);
    const move = (by: number) => {
      if (id) { dispatchEvent(new CustomEvent('nuspaper-go', { detail: by > 0 ? 'next' : 'prev' })); return; }
      const list = cards(); if (!list.length) return;
      mark.current = Math.max(0, Math.min(list.length - 1, mark.current + by));
      const c = list[mark.current]; c.querySelector<HTMLElement>('.story-main')?.focus({ preventScroll: true }); c.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    };
    const k = e.key.toLowerCase();
    if (e.key === '/') { e.preventDefault(); setSearch(true); } else if (e.key === '?') setKeys(true);
    else if (k === 'j' || (id && e.key === 'ArrowRight')) move(1); else if (k === 'k' || (id && e.key === 'ArrowLeft')) move(-1);
    else if (k === 'u' && id) document.querySelector<HTMLElement>('.back')?.click();
    else if (k === 'b') (id ? document.querySelector<HTMLElement>('.story-top [aria-label*="ookmark"]') : cards()[mark.current]?.querySelector<HTMLElement>('.icon-btn'))?.click();
    else if (k === 'l' && id) toggleListen(id, document.querySelector('h1')?.textContent ?? '');
    else if (k === 'n') openPad({ toggle: true });
    else if (k === 'v' && id) document.querySelector<HTMLElement>('[role=tab][aria-selected=false]')?.click();
    else return;
    if (k !== '?') e.preventDefault();
  }, []);
  useEffect(() => { if (out) return; addEventListener('keydown', onKey); return () => removeEventListener('keydown', onKey); }, [out, onKey]);

  if (out) return null;
  return <>
    {search && <Palette onClose={() => setSearch(false)} />}
    {keys && <Keys onClose={() => setKeys(false)} />}
    {file && <UploadSheet key={file.name + file.lastModified} initial={file} paper="mint" name="Mint" dates={[]} onClose={() => { setFile(null); router.refresh(); }} />}
    {over && <div className="drop-here" aria-hidden="true"><strong>Drop your newspaper PDF</strong></div>}
    {note && <div className="toast float" role="status">{note}</div>}
    <Peek />
  </>;
}

/** On a laptop, resting the pointer on a story shows its key points. */
function Peek() {
  const [p, setP] = useState<{ points: string[]; x: number; y: number; up: boolean } | null>(null);
  useEffect(() => {
    if (!matchMedia('(hover: hover) and (pointer: fine) and (min-width: 960px)').matches) return;
    let t: ReturnType<typeof setTimeout>, on: Element | null = null;
    const off = () => { clearTimeout(t); on = null; setP(null); };
    const move = (e: MouseEvent) => {
      const el = (e.target as Element).closest?.('[data-points]') ?? null;
      if (el === on) return;
      off(); on = el;
      if (el) t = setTimeout(() => { const r = el.getBoundingClientRect(); const w = 380; const right = r.right + w + 20 < innerWidth; setP({ points: JSON.parse(el.getAttribute('data-points')!), x: right ? r.right + 12 : Math.max(220, r.left - w - 12) < r.left - w ? r.left - w - 12 : Math.min(innerWidth - w - 16, Math.max(220, r.left)), y: right || r.left - w - 12 > 215 ? Math.max(12, Math.min(innerHeight - 260, r.top)) : r.bottom + 8 > innerHeight - 240 ? r.top - 12 : r.bottom + 8, up: !(right || r.left - w - 12 > 215) && r.bottom + 8 > innerHeight - 240 }); }, 550);
    };
    document.addEventListener('mousemove', move, { passive: true }); addEventListener('scroll', off, { passive: true }); document.addEventListener('click', off, true);
    return () => { off(); document.removeEventListener('mousemove', move); removeEventListener('scroll', off); document.removeEventListener('click', off, true); };
  }, []);
  if (!p) return null;
  return <aside className="peek" style={{ left: p.x, top: p.y, transform: p.up ? 'translateY(-100%)' : undefined }}><strong>In short</strong><ul>{p.points.slice(0, 3).map((x) => <li key={x}>{x}</li>)}</ul></aside>;
}

// ---------------------------------------------------------------- since your last visit, and hiding what you have read
const VISIT = 'nuspaper-visit';
let before: number | null = null;
function lastVisit(): number {
  if (before !== null) return before;
  try { const v = JSON.parse(localStorage.getItem(VISIT) ?? 'null') as { now: number; before: number } | null; const now = Date.now(); before = !v ? 0 : now - v.now > 30 * 60000 ? v.now : v.before; localStorage.setItem(VISIT, JSON.stringify({ now, before })); } catch { before = 0; }
  return before;
}
const never = () => () => {};
const useVisit = () => useSyncExternalStore(never, lastVisit, () => 0);
export function NewDot({ at }: { at: string }) { const v = useVisit(); return v && Date.parse(at) > v ? <span className="new-dot">New</span> : null; }
export function VisitLine({ times, read }: { times: string[]; read: number }) {
  const v = useVisit();
  const [only, setOnly] = useState(false);
  useEffect(() => { const on = localStorage.getItem('nuspaper-unread') === '1'; setOnly(on); document.documentElement.toggleAttribute('data-unread', on); }, []);
  const n = v ? times.filter((t) => Date.parse(t) > v).length : 0;
  const flip = () => { const on = !only; setOnly(on); localStorage.setItem('nuspaper-unread', on ? '1' : '0'); document.documentElement.toggleAttribute('data-unread', on); };
  if (!n && !read && !only) return null;
  return <div className="visit"><span>{n ? <><b>{n} new</b> since your last visit</> : v ? 'Nothing new since your last visit' : ''}</span>{(read > 0 || only) && <button aria-pressed={only} onClick={flip}>{only ? 'Show read stories' : 'Hide read stories'}</button>}</div>;
}
