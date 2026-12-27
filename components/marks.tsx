'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { addNote } from '@/app/actions';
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

/** Shows your highlights inside the article, and a button to add one when you select words. */
export function Highlights({ storyId, quotes }: { storyId: string; quotes: string[] }) {
  const [mine, setMine] = useState<string[]>([]);
  const [pill, setPill] = useState<{ quote: string; x: number; y: number } | null>(null);
  const [busy, setBusy] = useState('');
  const router = useRouter();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => {
    const reg = (CSS as unknown as { highlights?: Map<string, unknown> }).highlights;
    const Mark = (window as unknown as { Highlight?: new (...r: Range[]) => unknown }).Highlight;
    if (!reg || !Mark) return;
    const paint = () => { const found = [...quotes, ...mine].flatMap((q) => [...document.querySelectorAll('.article')].flatMap((a) => findRange(a, q) ?? [])); if (found.length) reg.set('kept', new Mark(...found)); else reg.delete('kept'); };
    paint();
    // The second version can arrive later.
    const seen = new MutationObserver(() => { clearTimeout(timer.current); timer.current = setTimeout(paint, 200); });
    const main = document.querySelector('main'); if (main) seen.observe(main, { childList: true, subtree: true });
    return () => { seen.disconnect(); clearTimeout(timer.current); reg.delete('kept'); };
  }, [quotes, mine]);
  useEffect(() => {
    let wait: ReturnType<typeof setTimeout>;
    const look = () => { clearTimeout(wait); wait = setTimeout(() => {
      const s = getSelection(), text = s?.toString().trim() ?? '';
      const el = s?.anchorNode instanceof Element ? s.anchorNode : s?.anchorNode?.parentElement;
      if (text.length < 4 || !el?.closest('.article') || !s?.rangeCount) { setPill(null); return; }
      const r = s.getRangeAt(0).getBoundingClientRect();
      setBusy(''); setPill({ quote: text.slice(0, 2000), x: Math.min(innerWidth - 185, Math.max(185, r.left + r.width / 2)), y: r.top < 70 ? r.bottom + 12 : r.top - 58 });
    }, 180); };
    const hide = () => setPill(null);
    document.addEventListener('selectionchange', look); addEventListener('scroll', hide, { passive: true });
    return () => { clearTimeout(wait); document.removeEventListener('selectionchange', look); removeEventListener('scroll', hide); };
  }, []);
  if (!pill) return null;
  const save = async () => {
    setBusy('Saving…');
    try { const r = await addNote(storyId, pill.quote, ''); if (!r.ok) { setBusy(r.message); return; } setMine((m) => [...m, pill.quote]); getSelection()?.removeAllRanges(); setPill(null); router.refresh(); } catch { setBusy('Not saved. Try again'); }
  };
  return (
    <div className="mark-pill" style={{ '--x': `${pill.x}px`, '--y': `${pill.y}px` } as React.CSSProperties} onPointerDown={(e) => e.preventDefault()}>
      <button onClick={save} disabled={busy === 'Saving…'}>{busy || 'Highlight'}</button>
      <button onClick={() => { document.querySelector<HTMLTextAreaElement>('form.panel textarea')?.focus(); setPill(null); }}>Add a note</button>
      <button onClick={() => { openPad({ quote: pill.quote }); getSelection()?.removeAllRanges(); setPill(null); }}>To notepad</button>
    </div>
  );
}
