'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { flushSync } from 'react-dom';
import { useCallback, useEffect, useRef, useState } from 'react';
import { padDelete, padPages, padSave } from '@/app/actions';
import { when } from '@/lib/format';
import type { PadPage } from '@/lib/pad';
import { storyId } from './reader';

type Ask = { quote?: string; toggle?: boolean };
export const openPad = (ask: Ask = {}) => dispatchEvent(new CustomEvent('nuspaper-pad', { detail: ask }));
const ICON = 'M5 3h11l3 3v15H5zM8.500 9h7M8.500 13h7M8.500 17h4';
export function PadButton({ wide }: { wide?: boolean }) {
  const art = <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d={ICON} /></svg>;
  return wide ? <button className="side-pad" onClick={() => openPad({ toggle: true })}>{art}Notepad<kbd>N</kbd></button> : <button className="icon-btn" aria-label="Notepad" onClick={() => openPad({ toggle: true })}>{art}</button>;
}
export const PadOpen = () => <button className="btn small" onClick={() => openPad()}>Open notepad</button>;

// Unsaved words stay on this device until they reach the database, so a lost connection loses nothing.
const DRAFTS = 'nuspaper-pad-drafts', LAST = 'nuspaper-pad-last';
type Draft = { page: PadPage; base: string };
const drafts = (): Record<string, Draft> => { try { return JSON.parse(localStorage.getItem(DRAFTS) ?? '{}'); } catch { return {}; } };
const setDraft = (id: string, d: Draft | null) => { try { const all = drafts(); if (d) all[id] = d; else delete all[id]; localStorage.setItem(DRAFTS, JSON.stringify(all)); } catch { /* private mode */ } };
const blank = (): PadPage => ({ id: crypto.randomUUID(), text: '', pinned: false, stories: [], updated: '' });
const titleOf = (p: PadPage) => p.text.split('\n').find((l) => l.trim())?.trim().slice(0, 90) || p.stories[0]?.headline || 'Untitled page';
const empty = (p: PadPage) => !p.text.trim() && !p.stories.length;

/** A notepad that sits beside what you are reading. */
export function Pad() {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [pages, setPages] = useState<PadPage[] | null>(null);
  const [cur, setCur] = useState<PadPage | null>(null);
  const [find, setFind] = useState('');
  const [state, setState] = useState<{ at: 'saved' | 'typing' | 'saving' | 'failed'; say?: string }>({ at: 'saved' });
  const [gone, setGone] = useState<PadPage | null>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const live = useRef<PadPage | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const chain = useRef<Promise<void>>(Promise.resolve());
  const from = useRef<Element | null>(null);
  const isOpen = useRef(false);

  const show = useCallback((p: PadPage | null) => { live.current = p; setCur(p); setState({ at: 'saved' }); try { if (p) localStorage.setItem(LAST, p.id); } catch { /* private mode */ } }, []);
  /** Sends one page, in turn, so an older version can never land after a newer one. */
  const send = useCallback((id: string) => {
    clearTimeout(timer.current);
    chain.current = chain.current.then(async () => {
      const d = drafts()[id];
      if (!d) return;
      if (live.current?.id === id) setState({ at: 'saving' });
      let r: Awaited<ReturnType<typeof padSave>>;
      try { r = await padSave(d.page, d.base); } catch { r = { ok: false, message: 'No connection. Kept on this device, and it will be saved when you are back online.' }; }
      if (!r.ok) { if (live.current?.id === id) setState({ at: 'failed', say: r.message }); return; }
      const { page, split } = r, now = drafts()[id], newer = !!now && JSON.stringify(now.page) !== JSON.stringify(d.page);
      setDraft(id, null);
      if (newer) setDraft(page.id, { page: { ...now.page, id: page.id }, base: page.updated });
      setPages((l) => [page, ...(l ?? []).filter((x) => x.id !== page.id)].sort((a, b) => Number(b.pinned) - Number(a.pinned) || (a.updated < b.updated ? 1 : -1)));
      if (live.current?.id === id) {
        live.current = { ...live.current, id: page.id, updated: page.updated };
        setCur(live.current);
        setState(newer ? { at: 'typing' } : { at: 'saved', say: split ? 'This page was also changed on another device. Both versions are kept.' : undefined });
        if (split) padPages().then(setPages).catch(() => {});
      }
      if (newer) timer.current = setTimeout(() => send(page.id), 900);
    });
  }, []);
  const change = useCallback((next: PadPage) => {
    live.current = next; setCur(next);
    if (empty(next) && !next.updated) { setDraft(next.id, null); setState({ at: 'saved' }); return; }
    setDraft(next.id, { page: next, base: drafts()[next.id]?.base ?? next.updated });
    setState({ at: 'typing' });
    clearTimeout(timer.current);
    timer.current = setTimeout(() => send(next.id), 900);
  }, [send]);
  const leave = useCallback(() => { const p = live.current; if (p && drafts()[p.id]) send(p.id); }, [send]);

  const load = useCallback(async () => {
    const kept = Object.values(drafts()).map((d) => d.page);
    const mix = (l: PadPage[]) => [...kept, ...l.filter((p) => !kept.some((k) => k.id === p.id))];
    try { const l = mix(await padPages()); setPages(l); return l; } catch { const l = mix([]); setPages(l); setState({ at: 'failed', say: 'Your saved pages could not be loaded. You can still write, and it will be saved later.' }); return l; }
  }, []);

  /** Brings in what another device wrote, unless there are unsaved words here. */
  const refresh = useCallback(async () => {
    await chain.current;
    const l = await load(), p = live.current, now = l.find((x) => x.id === p?.id);
    if (p && now && live.current === p && now.updated !== p.updated && !drafts()[p.id]) show(now);
  }, [load, show]);

  useEffect(() => { isOpen.current = open; document.documentElement.toggleAttribute('data-pad', open); return () => document.documentElement.removeAttribute('data-pad'); }, [open]);
  const close = useCallback(() => { leave(); setOpen(false); setGone(null); if (from.current instanceof HTMLElement && from.current.isConnected) from.current.focus({ preventScroll: true }); }, [leave]);
  useEffect(() => {
    const onAsk = async (e: Event) => {
      const ask = (e as CustomEvent<Ask>).detail ?? {};
      if (ask.toggle && isOpen.current) { close(); return; }
      if (!isOpen.current) from.current = document.activeElement;
      setOpen(true);
      if (!live.current) { const l = await load(); let last = ''; try { last = localStorage.getItem(LAST) ?? ''; } catch { /* private mode */ } if (!live.current) show(l.find((p) => p.id === last) ?? l[0] ?? blank()); } else if (!ask.quote) refresh();
      if (ask.quote) {
        const p = live.current!, id = storyId(location.pathname), headline = document.querySelector('main h1')?.textContent ?? '';
        change({ ...p, text: `${p.text.trimEnd()}${p.text.trim() ? '\n\n' : ''}“${ask.quote}”\n`, stories: id && !p.stories.some((s) => s.id === id) ? [...p.stories, { id, headline }] : p.stories });
      }
      requestAnimationFrame(() => { const a = area.current; if (!a) return; a.focus({ preventScroll: true }); if (ask.quote) { a.setSelectionRange(a.value.length, a.value.length); a.scrollTop = a.scrollHeight; } });
    };
    const online = () => Object.keys(drafts()).forEach((id) => send(id));
    const hide = () => { if (document.visibilityState === 'hidden') leave(); else if (isOpen.current) refresh(); };
    online();
    addEventListener('nuspaper-pad', onAsk); addEventListener('online', online); document.addEventListener('visibilitychange', hide);
    return () => { removeEventListener('nuspaper-pad', onAsk); removeEventListener('online', online); document.removeEventListener('visibilitychange', hide); };
  }, [change, close, leave, load, refresh, send, show]);

  if (!open) return null;
  const here = storyId(path);
  const linked = !!cur?.stories.some((s) => s.id === here);
  const low = find.trim().toLowerCase();
  const shown = (pages ?? []).filter((p) => !low || `${p.text} ${p.stories.map((s) => s.headline).join(' ')}`.toLowerCase().includes(low));
  const start = () => { leave(); flushSync(() => { show(blank()); setGone(null); }); area.current?.focus(); };
  const back = () => { leave(); show(null); };
  const remove = async () => {
    const p = live.current; if (!p) return;
    clearTimeout(timer.current); setDraft(p.id, null); show(null);
    if (!p.updated) return;
    setPages((l) => (l ?? []).filter((x) => x.id !== p.id)); setGone(p);
    chain.current = chain.current.then(() => padDelete(p.id)).catch(() => { setGone(null); load(); setState({ at: 'failed', say: 'The page could not be deleted.' }); });
  };
  const undo = () => { const p = gone; if (!p) return; setGone(null); const next = { ...p, updated: '' }; show(next); change(next); };
  const said = state.at === 'failed' || state.say ? state.say : state.at === 'typing' ? 'Writing…' : state.at === 'saving' ? 'Saving…' : cur?.updated ? `Saved ${when(cur.updated).toLowerCase()}` : 'Saves by itself';
  return (
    <aside className="pad" aria-label="Notepad" onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } }}>
      <header>
        {cur ? <button className="pad-all" onClick={back}><svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>All pages</button> : <h2>Notepad</h2>}
        <div>
          <button className="icon-btn" aria-label="New page" onClick={start}><svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg></button>
          <button className="icon-btn" aria-label="Close notepad" onClick={close}><svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg></button>
        </div>
      </header>
      {cur ? <>
        <textarea ref={area} aria-label="Page" placeholder={'Write anything.\nThe first line becomes the title.'} value={cur.text} maxLength={60000} onChange={(e) => change({ ...cur, text: e.target.value })} />
        {(cur.stories.length > 0 || (here && !linked)) && <div className="pad-stories">
          {cur.stories.map((s) => <span key={s.id}><Link href={`/story/${s.id}`} onClick={() => { if (matchMedia('(max-width: 959px)').matches) close(); }}>{s.headline}</Link><button aria-label={`Unlink ${s.headline}`} onClick={() => change({ ...cur, stories: cur.stories.filter((x) => x.id !== s.id) })}><svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg></button></span>)}
          {here && !linked && <button className="btn small" onClick={() => change({ ...cur, stories: [...cur.stories, { id: here, headline: document.querySelector('main h1')?.textContent ?? 'Story' }] })}>Link this story</button>}
        </div>}
        <footer>
          <p role="status" className={state.at === 'failed' ? 'error' : 'quiet'}>{said}</p>
          <div>
            {state.at === 'failed' && drafts()[cur.id] && <button onClick={() => send(cur.id)}>Try again</button>}
            <button aria-pressed={cur.pinned} onClick={() => change({ ...cur, pinned: !cur.pinned })}>{cur.pinned ? 'Unpin' : 'Pin'}</button>
            {cur.updated && state.at === 'saved' && <a href={`/api/export/pad?id=${cur.id}`} download>Word file</a>}
            {(cur.updated || !empty(cur)) && <button className="danger" onClick={remove}>Delete</button>}
          </div>
        </footer>
      </> : <div className="pad-list">
        {gone && <div className="note-box pad-undo" role="status"><span>Page deleted</span><button onClick={undo}>Undo</button></div>}
        {state.at === 'failed' && <p className="error" role="status">{state.say}</p>}
        {(pages?.length ?? 0) > 5 && <input className="field" type="search" aria-label="Search your pages" placeholder="Search your pages" value={find} onChange={(e) => setFind(e.target.value)} />}
        <ul>{shown.map((p) => <li key={p.id}><button onClick={() => { show(drafts()[p.id]?.page ?? p); setGone(null); }}><strong>{titleOf(p)}</strong><span>{p.text.trim().split('\n').slice(1).join(' ').trim().slice(0, 120)}</span><small>{[p.pinned ? 'Pinned' : '', p.updated ? when(p.updated) : 'Not saved yet', p.stories.length ? `${p.stories.length} linked ${p.stories.length === 1 ? 'story' : 'stories'}` : ''].filter(Boolean).join(', ')}</small></button></li>)}</ul>
        {pages && !shown.length && <div className="empty"><p>{low ? 'No page has those words.' : 'Your notepad is empty.'}</p>{!low && <button className="btn solid small" onClick={start}>Start a page</button>}</div>}
        <p className="quiet">Your notepad is private and is never sent to an AI.</p>
      </div>}
    </aside>
  );
}
