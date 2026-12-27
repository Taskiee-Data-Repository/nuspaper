'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { addHighlight, dropHighlight, recolour } from '@/app/actions';
import { asColour, COLOURS, type Colour, type Mark } from '@/lib/marks';
import { openPad } from './pad';

const squash = (s: string) => s.replace(/\s+/g, '');
/** Finds a saved quote again in the open article, ignoring how the lines are broken. */
function findRange(root: Element, quote: string): Range | null {
  const want = squash(quote);
  if (want.length < 3) return null;
  const spots: { node: Text; at: number }[] = [];
  let all = '';
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode() as Text | null; n; n = walk.nextNode() as Text | null) for (let i = 0; i < n.data.length; i++) if (!/\s/.test(n.data[i])) { all += n.data[i]; spots.push({ node: n, at: i }); }
  const start = all.indexOf(want);
  if (start < 0) return null;
  const r = document.createRange();
  r.setStart(spots[start].node, spots[start].at);
  const end = spots[start + want.length - 1];
  r.setEnd(end.node, end.at + 1);
  return r;
}

type Bar = { quote: string; box: DOMRect; mark: Mark | null };
const LAST = 'nuspaper-colour';
const Glyph = ({ d }: { d: string }) => <svg width="19" height="19" viewBox="0 0 24 24" aria-hidden="true"><path d={d} /></svg>;

/** Your highlights inside the article, and a small bar to colour, note or copy the words you select. */
export function Highlights({ storyId, marks }: { storyId: string; marks: Mark[] }) {
  const [list, setList] = useState(marks);
  const [bar, setBar] = useState<Bar | null>(null);
  const [say, setSay] = useState('');
  const [busy, setBusy] = useState(false);
  const [last, setLast] = useState<Colour>('yellow');
  const [at, setAt] = useState<{ left: number; top: number } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const spots = useRef<{ mark: Mark; range: Range }[]>([]);
  const router = useRouter();
  useEffect(() => { setList(marks); }, [marks]);
  useEffect(() => { try { setLast(asColour(localStorage.getItem(LAST))); } catch { /* private mode */ } }, []);

  useEffect(() => {
    const reg = (CSS as unknown as { highlights?: Map<string, unknown> }).highlights;
    const Paint = (window as unknown as { Highlight?: new (...r: Range[]) => unknown }).Highlight;
    let timer: ReturnType<typeof setTimeout>;
    const paint = () => {
      spots.current = list.flatMap((mark) => [...document.querySelectorAll('.article')].flatMap((a) => { const range = findRange(a, mark.quote); return range ? [{ mark, range }] : []; }));
      if (!reg || !Paint) return;
      for (const [c] of COLOURS) { const r = spots.current.filter((s) => s.mark.colour === c).map((s) => s.range); if (r.length) reg.set(`kept-${c}`, new Paint(...r)); else reg.delete(`kept-${c}`); }
    };
    paint();
    // The second version can arrive later.
    const seen = new MutationObserver((m) => { if (m.every((x) => box.current?.contains(x.target) || [...x.addedNodes, ...x.removedNodes].some((n) => n instanceof Element && n.classList.contains('mark-bar')))) return; clearTimeout(timer); timer = setTimeout(paint, 200); });
    const main = document.querySelector('main'); if (main) seen.observe(main, { childList: true, subtree: true });
    return () => { seen.disconnect(); clearTimeout(timer); for (const [c] of COLOURS) reg?.delete(`kept-${c}`); };
  }, [list]);

  const close = useCallback(() => { setBar(null); setSay(''); }, []);
  useEffect(() => {
    let wait: ReturnType<typeof setTimeout>, down = false;
    const look = () => { clearTimeout(wait); wait = setTimeout(() => {
      if (down) return;
      const s = getSelection(), text = s?.toString().trim() ?? '';
      const el = s?.anchorNode instanceof Element ? s.anchorNode : s?.anchorNode?.parentElement;
      if (text.length < 4 || !el?.closest('.article') || !s?.rangeCount) { setBar((b) => (b && !b.mark ? null : b)); return; }
      const quote = text.slice(0, 2000);
      setSay(''); setBar({ quote, box: s.getRangeAt(0).getBoundingClientRect(), mark: spots.current.find((x) => squash(x.mark.quote) === squash(quote))?.mark ?? null });
    }, 160); };
    const press = (e: PointerEvent) => { if (box.current?.contains(e.target as Node)) return; down = e.pointerType === 'mouse'; setBar((b) => (b?.mark ? null : b)); };
    const release = () => { if (down) { down = false; look(); } };
    // A tap on a highlight opens it for changing.
    const tap = (e: MouseEvent) => {
      if (getSelection()?.toString().trim() || !(e.target as Element).closest?.('.article') || (e.target as Element).closest('a,button')) return;
      const hit = spots.current.find(({ range }) => [...range.getClientRects()].some((r) => e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top - 2 && e.clientY <= r.bottom + 2));
      if (hit) { e.stopPropagation(); setSay(''); setBar({ quote: hit.mark.quote, box: hit.range.getBoundingClientRect(), mark: hit.mark }); }
    };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    document.addEventListener('selectionchange', look); document.addEventListener('pointerdown', press); document.addEventListener('pointerup', release); document.addEventListener('click', tap, true); addEventListener('scroll', close, { passive: true }); addEventListener('resize', close); addEventListener('keydown', key);
    return () => { clearTimeout(wait); document.removeEventListener('selectionchange', look); document.removeEventListener('pointerdown', press); document.removeEventListener('pointerup', release); document.removeEventListener('click', tap, true); removeEventListener('scroll', close); removeEventListener('resize', close); removeEventListener('keydown', key); };
  }, [close]);
  // Above the words when there is room, otherwise below, and never off the screen. Touch screens show their own menu above, so there it goes below.
  useLayoutEffect(() => {
    if (!bar || !box.current) { setAt(null); return; }
    const w = box.current.offsetWidth, h = box.current.offsetHeight, touch = matchMedia('(pointer: coarse)').matches, pad = document.querySelector('.pad')?.getBoundingClientRect().left ?? innerWidth;
    const above = bar.box.top - h - 10, below = bar.box.bottom + (touch ? 22 : 10), low = innerHeight - h - (innerWidth < 960 ? 84 : 12);
    setAt({ left: Math.max(8, Math.min(pad - w - 8, bar.box.left + bar.box.width / 2 - w / 2)), top: (touch || above < 8) ? Math.max(8, Math.min(low, below)) : above });
  }, [bar, say]);
  if (!bar) return null;

  const run = async (job: () => Promise<{ ok: boolean; message?: string }>, then: () => void) => {
    setBusy(true); setSay('');
    try { const r = await job(); if (r.ok) { then(); router.refresh(); } else setSay(r.message ?? 'Not saved. Try again.'); } catch { setSay('Not saved. Check your connection.'); } finally { setBusy(false); }
  };
  const paintIt = (c: Colour) => {
    setLast(c); try { localStorage.setItem(LAST, c); } catch { /* private mode */ }
    const m = bar.mark;
    if (m) { if (m.colour === c) { close(); return; } run(() => recolour(m.id, c), () => { setList((l) => l.map((x) => (x.id === m.id ? { ...x, colour: c } : x))); close(); }); return; }
    const quote = bar.quote;
    run(async () => { const r = await addHighlight(storyId, quote, c); if (r.ok) setList((l) => [...l, { id: r.id, quote, note: '', colour: c }]); return r; }, () => { getSelection()?.removeAllRanges(); close(); });
  };
  const end = () => { getSelection()?.removeAllRanges(); close(); };
  return (
    <div ref={box} className="mark-bar" role="toolbar" aria-label={bar.mark ? 'Change this highlight' : 'Highlight the selected words'} style={at ?? { left: 0, top: 0, visibility: 'hidden' }} onPointerDown={(e) => e.preventDefault()}>
      {say ? <p role="alert">{say}</p> : null}
      <div className="dots">{COLOURS.map(([c, n]) => <button key={c} className={`dot ${c}`} aria-label={`${n} highlight`} title={n} aria-pressed={(bar.mark?.colour ?? (bar.mark ? '' : last)) === c} disabled={busy} onClick={() => paintIt(c)}><i /></button>)}</div>
      <span className="split" />
      <button aria-label="Add a note" title="Add a note" onClick={() => { dispatchEvent(new CustomEvent('nuspaper-quote', { detail: bar.quote })); end(); }}><Glyph d="M4 20l1-4L16 5l3 3L8 19zM14 7l3 3" /></button>
      <button aria-label="To notepad" title="To notepad" onClick={() => { openPad({ quote: bar.quote }); end(); }}><Glyph d="M5 3h11l3 3v15H5zM12 10v7M8.500 13.500h7" /></button>
      <button aria-label="Copy" title="Copy" onClick={() => navigator.clipboard.writeText(bar.quote).then(end).catch(() => setSay('Could not copy'))}><Glyph d="M8 8h12v12H8zM16 8V4H4v12h4" /></button>
      {bar.mark && <button className="out" aria-label="Remove highlight" title="Remove" disabled={busy} onClick={() => { const m = bar.mark!; run(() => dropHighlight(m.id), () => { setList((l) => l.filter((x) => x.id !== m.id)); end(); }); }}><Glyph d="M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13" /></button>}
    </div>
  );
}
