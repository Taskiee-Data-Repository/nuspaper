'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect } from 'react';

const KEY = 'nuspaper-trail';
const read = (): string[] => { try { const v = JSON.parse(sessionStorage.getItem(KEY) ?? '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };
const write = (v: string[]) => { try { sessionStorage.setItem(KEY, JSON.stringify(v.slice(-50))); } catch { /* private mode */ } };
// layout.tsx sets window.__wentBack before anything else runs, because the router redraws the page inside the same event.
const wentBack = () => { const w = window as { __wentBack?: boolean }; const v = !!w.__wentBack; w.__wentBack = false; return v; };

const pageKey = (path: string, search: string) => { const q = new URLSearchParams(search); q.delete('tab'); return `${path}${q.size ? `?${q}` : ''}`; };
const PLACES = 'nuspaper-places';
const places = (): Record<string, number> => { try { return JSON.parse(sessionStorage.getItem(PLACES) ?? '{}') ?? {}; } catch { return {}; } };
/** Waits for the page to be tall enough, then returns to where you were. Stops if you start scrolling. */
function restore(y: number) {
  const until = Date.now() + 4000;
  let stop = false;
  const quit = () => { stop = true; };
  for (const e of ['wheel', 'touchstart', 'keydown']) addEventListener(e, quit, { once: true, passive: true });
  let steady = 0;
  const tick = () => {
    if (stop || Date.now() > until) return;
    if (document.documentElement.scrollHeight >= y + innerHeight - 2) { if (Math.abs(scrollY - y) > 2) { scrollTo({ top: y, behavior: 'instant' }); steady = 0; } else if (++steady > 12) return; }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

/** The next page takes the place of this one, so Back still leads to the list. */
export const replaceTrail = () => write(read().slice(0, -1));

/** Remembers the pages opened in this tab, so Back knows whether there is one to return to. */
export function Trail() {
  const path = usePathname();
  const search = useSearchParams();
  useEffect(() => {
    // Notes the reading place just before a tap can open another page.
    const mark = () => { try { const all = Object.entries(places()).slice(-40); sessionStorage.setItem(PLACES, JSON.stringify({ ...Object.fromEntries(all), [pageKey(location.pathname, location.search)]: Math.round(scrollY) })); } catch { /* private mode */ } };
    document.addEventListener('click', mark, true);
    return () => document.removeEventListener('click', mark, true);
  }, []);
  useEffect(() => {
    const here = pageKey(path, search.toString()); // Switching version stays on the same page.
    const list = read();
    if (list.at(-1) === here) return;
    const wasBack = wentBack();
    if (wasBack) { const y = places()[here]; if (y) restore(y); }
    write(wasBack && list.at(-2) === here ? list.slice(0, -1) : [...list, here]);
  }, [path, search]);
  return null;
}

/** Returns to the page you came from, at the place you left it. Opens the fallback when there is none. */
export function BackButton({ fallback }: { fallback: string }) {
  const router = useRouter();
  return (
    <button className="back" aria-label="Back" onClick={() => { if (read().length > 1) router.back(); else router.push(fallback); }}>
      <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
    </button>
  );
}
