'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';

const CACHE = 'nuspaper-offline', META = 'nuspaper-offline-at', AUTO = 'nuspaper-offline-auto';
type Job = { busy: string; part: number; done: string; failed: string };
let job: Job = { busy: '', part: 0, done: '', failed: '' };
const NONE = job;
const watchers = new Set<() => void>();
const set = (j: Partial<Job>) => { job = { ...NONE, ...j }; watchers.forEach((f) => f()); };
const useJob = () => useSyncExternalStore((f) => { watchers.add(f); return () => { watchers.delete(f); }; }, () => job, () => NONE);
const day = (t = Date.now()) => new Date(t).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
export const lastSaved = (): { at: number; stories: number } | null => { try { return JSON.parse(localStorage.getItem(META) ?? 'null'); } catch { return null; } };

/** Saves today's papers, top stories and their photos on this device. */
export async function download() {
  if (job.busy) return;
  set({ busy: 'Getting the list…' });
  try {
    if (!('caches' in window)) throw new Error('This browser cannot save pages for offline reading.');
    const res = await fetch('/api/offline');
    const list = await res.json();
    if (!res.ok) throw new Error(list.message);
    const cache = await caches.open(CACHE);
    const keep = new Set<string>(), files = new Set<string>();
    let n = 0, missed = 0;
    const each = async (urls: string[], run: (u: string) => Promise<void>, many: number, from: number, to: number, label: string) => {
      const work = [...urls]; const total = work.length || 1; let k = 0;
      await Promise.all(Array.from({ length: many }, async () => { for (let u = work.shift(); u; u = work.shift()) { try { await run(u); } catch { missed++; } k++; set({ busy: label, part: from + ((to - from) * k) / total }); } }));
    };
    await each(list.pages, async (u) => {
      const r = await fetch(u, { headers: { Accept: 'text/html' } });
      if (!r.ok || r.redirected) throw new Error();
      for (const m of (await r.clone().text()).matchAll(/\/_next\/static\/[\w./~%()[\]-]+\.(?:js|css|woff2)/g)) files.add(m[0]);
      await cache.put(u, r); keep.add(new URL(u, location.origin).href);
      if (u.startsWith('/story/')) n++;
    }, 3, 0, 0.7, 'Saving stories…');
    const have = async (u: string) => { keep.add(new URL(u, location.origin).href); return !!(await cache.match(u, { ignoreVary: true })); };
    await each([...files], async (u) => { if (!(await have(u))) await cache.put(u, await fetch(u)); }, 4, 0.7, 0.8, 'Saving the app…');
    await each([...new Set<string>(list.images)], async (u) => { if (await have(u)) return; const same = new URL(u, location.origin).origin === location.origin; await cache.put(u, await fetch(u, same ? {} : { mode: 'no-cors', referrerPolicy: 'no-referrer' })); }, 5, 0.8, 1, 'Saving photos…');
    for (const r of await cache.keys()) if (!keep.has(r.url)) await cache.delete(r);
    if (!n) throw new Error('Nothing could be saved. Check your connection and try again.');
    navigator.storage?.persist?.().catch(() => {});
    localStorage.setItem(META, JSON.stringify({ at: Date.now(), stories: n }));
    set({ done: `${n} stories are saved on this device${missed ? `. ${missed} items could not be saved` : ''}` });
  } catch (e) { set({ failed: (e as Error).name === 'QuotaExceededError' ? 'This device is out of space for saved stories.' : (e as Error).message || 'The download stopped. Please try again.' }); }
}

/** The small button on the front page. */
export function DownloadButton() {
  const j = useJob();
  const [today, setToday] = useState(false);
  useEffect(() => { const l = lastSaved(); setToday(!!l && day(l.at) === day()); }, [j.done]);
  const label = j.busy ? `${j.busy} ${Math.round(j.part * 100)}%` : today ? 'Saved for offline today. Save again' : 'Save today’s news for offline reading';
  return <>
    <button className={`icon-btn tool${today ? ' ok' : ''}`} aria-label={label} title={label} disabled={!!j.busy} onClick={download}>{j.busy ? <span className="ring" style={{ '--p': j.part } as React.CSSProperties} /> : <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d={today ? 'M5 12.500l4.500 4.500L19 7.500' : 'M12 4v11M7 10.500l5 5 5-5M5 20h14'} /></svg>}</button>
    {(j.busy || j.done || j.failed) && <span className="toast" role="status">{j.busy ? `${j.busy} ${Math.round(j.part * 100)}%` : j.failed || j.done}</span>}
  </>;
}
export function OfflineSettings() {
  const j = useJob();
  const [last, setLast] = useState<ReturnType<typeof lastSaved>>(null);
  const [auto, setAuto] = useState(false);
  useEffect(() => { setLast(lastSaved()); setAuto(localStorage.getItem(AUTO) === '1'); }, [j.done]);
  return (
    <div className="stack">
      <p className="quiet">{last ? `${last.stories} stories saved on this device, ${new Date(last.at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}.` : 'Nothing is saved on this device yet.'} It keeps today’s papers, the top 40 stories and their photos.</p>
      <label className="switch"><input type="checkbox" role="switch" checked={auto} onChange={(e) => { setAuto(e.target.checked); localStorage.setItem(AUTO, e.target.checked ? '1' : '0'); if (e.target.checked && !(last && day(last.at) === day())) download(); }} /><span>Save it when I first open Nuspaper each day</span></label>
      <div><button className="btn small" disabled={!!j.busy} onClick={download}>{j.busy ? `${j.busy} ${Math.round(j.part * 100)}%` : 'Save today’s news now'}</button></div>
      {(j.done || j.failed) && <p role="status" className={j.failed ? 'error' : 'quiet'}>{j.failed || j.done}</p>}
    </div>
  );
}
export function autoDownload() {
  try { const l = lastSaved(); if (localStorage.getItem(AUTO) === '1' && navigator.onLine && (!l || day(l.at) !== day())) setTimeout(download, 6000); } catch { /* private mode */ }
}
