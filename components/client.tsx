'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useTransition, type ReactNode } from 'react';
import { addNote, ask, collectNow, makeAnalysis, review, runComparison, saveProgress, toggleSave, type Result } from '@/app/actions';
import type { Sentence } from '@/lib/check';
import { LEVELS, MAP_LEVELS, QUESTIONS, type Analysis, type Answer, type LevelKey } from '@/lib/types';

const FAILED = 'That did not go through. Check your connection and try again.';

const NAV: [string, string, string][] = [
  ['/', 'Home', 'M4 10.5 12 4l8 6.5V20H4z'],
  ['/explore', 'Explore', 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM15.500 8.500l-2 5-5 2 2-5z'],
  ['/ask', 'Intelligence', 'M9.500 18h5M10.500 21h3M12 3a6 6 0 0 0-3.500 10.900c.7.500 1 1.200 1 2.100h5c0-.9.300-1.600 1-2.100A6 6 0 0 0 12 3z'],
  ['/briefing', 'Briefing', 'M4 14v-2a8 8 0 0 1 16 0v2M4 14h3v6H4zM17 14h3v6h-3z'],
  ['/library', 'Library', 'M6 3h12v18l-6-4-6 4z'],
];
export function Nav() {
  const path = usePathname();
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    const set = () => setOffline(!navigator.onLine);
    set();
    addEventListener('online', set); addEventListener('offline', set);
    if ('serviceWorker' in navigator && process.env.NODE_ENV === 'production') navigator.serviceWorker.register('/sw.js').catch(() => {});
    return () => { removeEventListener('online', set); removeEventListener('offline', set); };
  }, []);
  if (path === '/login') return null;
  const active = (href: string) => (href === '/' ? path === '/' || path.startsWith('/story') || path === '/usage' : path.startsWith(href));
  return (
    <>
      {offline && <div className="offline" role="status">You are offline. Showing saved pages.</div>}
      <nav className="nav" aria-label="Main">
        {NAV.map(([href, label, d]) => (
          <Link key={href} href={href} aria-current={active(href) ? 'page' : undefined}><svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d={d} /></svg>{label}</Link>
        ))}
      </nav>
    </>
  );
}

export function SaveButton({ id, saved }: { id: string; saved: boolean }) {
  const [on, setOn] = useState(saved);
  const [busy, start] = useTransition();
  return (
    <button className="icon-btn" aria-pressed={on} aria-label={on ? 'Remove bookmark' : 'Bookmark'} disabled={busy}
      onClick={() => { const next = !on; setOn(next); start(async () => { try { if (!(await toggleSave(id, next)).ok) setOn(!next); } catch { setOn(!next); } }); }}>
      <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h12v18l-6-4-6 4z" /></svg>
    </button>
  );
}

export function ActionButton({ run, children, busyText, className = 'btn', quiet }: { run: () => Promise<Result>; children: ReactNode; busyText: string; className?: string; quiet?: boolean }) {
  const [busy, start] = useTransition();
  const [msg, setMsg] = useState<Result | null>(null);
  const router = useRouter();
  return (
    <div className="stack" style={{ gap: 6 }}>
      <button className={className} disabled={busy} onClick={() => { setMsg(null); start(async () => { try { const r = await run(); setMsg(r); if (r.ok) router.refresh(); } catch { setMsg({ ok: false, message: FAILED }); } }); }}>{busy ? busyText : children}</button>
      {msg?.message && (!quiet || !msg.ok) && <p role="status" className={msg.ok ? 'quiet' : 'error'}>{msg.message}</p>}
    </div>
  );
}
export const CollectButton = ({ solid }: { solid?: boolean }) => <ActionButton run={collectNow} busyText="Collecting news…" className={`btn small${solid ? ' solid' : ''}`}>Collect news now</ActionButton>;
export const AnalyseButton = ({ id, label }: { id: string; label: string }) => <ActionButton run={() => makeAnalysis(id)} busyText="Reading the source and checking every line…" className="btn solid full" quiet>{label}</ActionButton>;
export const CompareButton = ({ id }: { id: string }) => <ActionButton run={() => runComparison(id)} busyText="Comparing wording…" className="btn full" quiet>Run the wording check</ActionButton>;
export function ReviewButtons({ id, status }: { id: string; status: string }) {
  if (status === 'approved') return <ActionButton run={() => review(id, 'unreviewed')} busyText="Saving…" className="btn full" quiet>Undo approval</ActionButton>;
  return (
    <div className="pair">
      <ActionButton run={() => review(id, 'removed')} busyText="Saving…" className="btn full" quiet>Keep original only</ActionButton>
      <ActionButton run={() => review(id, 'approved')} busyText="Saving…" className="btn solid full" quiet>Approve</ActionButton>
    </div>
  );
}

export function Sentences({ list, passages }: { list: Sentence[]; passages: { id: number; publisher: string; text: string }[] }) {
  const [open, setOpen] = useState<number | null>(null);
  return (
    <ul className="sentences">
      {list.map((s, i) => (
        <li key={i}>
          <p className="serif">{s.text}{s.label === 'fact' && <button className="cite" aria-expanded={open === i} aria-label="Show the source passage" onClick={() => setOpen(open === i ? null : i)}>source</button>}</p>
          {s.label !== 'fact' && <span className={`tag ${s.label}`}>{s.label === 'analysis' ? "Newsly's analysis" : 'Forecast'}</span>}
          {open === i && <div className="note-box">{passages.filter((p) => s.sources.includes(p.id)).map((p) => <p key={p.id}><strong>{p.publisher}:</strong> “{p.text}”</p>)}</div>}
        </li>
      ))}
    </ul>
  );
}

export function NewslyVersion({ a, storyId }: { a: Analysis; storyId: string }) {
  const [level, setLevel] = useState<LevelKey>('mba');
  useEffect(() => { const v = localStorage.getItem('newsly-level') as LevelKey | null; if (v && LEVELS.some(([k]) => k === v)) setLevel(v); }, []);
  const pick = (k: LevelKey) => { setLevel(k); try { localStorage.setItem('newsly-level', k); } catch { /* private mode */ } };
  return (
    <div className="stack">
      {a.change && <section className="change"><h2>What changed</h2><div><s>{a.change.before}</s><span aria-hidden="true">→</span><b>{a.change.after}</b></div><p>{a.change.what}</p></section>}
      <section className="stack" style={{ gap: 10 }}>
        <h2 className="quiet" style={{ fontWeight: 600 }}>Explain it for</h2>
        <div className="levels">{LEVELS.map(([k, name]) => <button key={k} className="chip" aria-pressed={level === k} onClick={() => pick(k)}>{name}</button>)}</div>
        {a.levels[level]?.length ? <Sentences key={level} list={a.levels[level]} passages={a.passages} /> : <p className="quiet">Nothing passed the accuracy check for this level.</p>}
        {a.map && MAP_LEVELS.includes(level) && <Link className="btn solid full" href={`/story/${storyId}/map`}>See the impact map</Link>}
      </section>
      {QUESTIONS.map(([k, q]) => a.answers[k]?.length > 0 && <section key={k} className="block"><h2>{q}</h2><Sentences list={a.answers[k]} passages={a.passages} /></section>)}
    </div>
  );
}

export function NoteTool({ storyId }: { storyId: string }) {
  const [quote, setQuote] = useState('');
  const [note, setNote] = useState('');
  const [msg, setMsg] = useState<Result | null>(null);
  const [busy, start] = useTransition();
  useEffect(() => {
    const read = () => {
      const sel = getSelection();
      const node = sel?.anchorNode;
      const el = node instanceof Element ? node : node?.parentElement;
      const t = sel?.toString().trim() ?? '';
      if (t.length > 3 && el?.closest('.article')) { setQuote(t.slice(0, 2000)); setMsg(null); }
    };
    document.addEventListener('selectionchange', read);
    return () => document.removeEventListener('selectionchange', read);
  }, []);
  return (
    <form className="block" onSubmit={(e) => { e.preventDefault(); getSelection()?.removeAllRanges(); start(async () => { try { const r = await addNote(storyId, quote, note); setMsg(r); if (r.ok) { setQuote(''); setNote(''); } } catch { setMsg({ ok: false, message: FAILED }); } }); }}>
      <h2>Highlight or note</h2>
      {quote ? <p className="serif"><mark>{quote}</mark> <button type="button" className="cite" onClick={() => setQuote('')}>clear</button></p> : <p className="quiet">Select words in the article to highlight them. Notes are never sent to an AI.</p>}
      <textarea className="field" aria-label="Your note" placeholder="Your note" value={note} onChange={(e) => setNote(e.target.value)} />
      <button className="btn small" disabled={busy || (!quote && !note.trim())}>{busy ? 'Saving…' : 'Save to library'}</button>
      {msg?.message && <p role="status" className={msg.ok ? 'quiet' : 'error'}>{msg.message}</p>}
    </form>
  );
}

/** Remembers how far you read, for Continue reading. */
export function ReadTracker({ id }: { id: string }) {
  const best = useRef(0);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const measure = () => {
      const el = document.querySelector('.article');
      if (!el) return;
      const r = el.getBoundingClientRect();
      const seen = Math.min(100, Math.max(1, ((innerHeight - r.top) / Math.max(r.height, 1)) * 100));
      if (seen < best.current + 10 && !(seen >= 95 && best.current < 95)) return;
      best.current = seen;
      clearTimeout(timer);
      timer = setTimeout(() => { saveProgress(id, seen).catch(() => {}); }, 1200);
    };
    measure();
    addEventListener('scroll', measure, { passive: true });
    return () => { removeEventListener('scroll', measure); clearTimeout(timer); };
  }, [id]);
  return null;
}

export function AskBox({ quickLeft, deepLeft }: { quickLeft: number; deepLeft: number }) {
  const [mode, setMode] = useState<'quick' | 'deep'>('quick');
  const [q, setQ] = useState('');
  const [asked, setAsked] = useState('');
  const [res, setRes] = useState<{ ok: true; answer: Answer } | { ok: false; message: string } | null>(null);
  const [busy, start] = useTransition();
  const send = () => { const text = q.trim(); if (!text || busy) return; setAsked(text); setRes(null); start(async () => { try { setRes(await ask(text, mode)); } catch { setRes({ ok: false, message: FAILED }); } }); };
  return (
    <div className="stack">
      <div>
        <div className="segment" style={{ marginBottom: 8 }}>
          <button aria-pressed={mode === 'quick'} onClick={() => setMode('quick')}>Quick answer</button>
          <button aria-pressed={mode === 'deep'} onClick={() => setMode('deep')}>Deep answer</button>
        </div>
        <p className="quiet">{mode === 'quick' ? `Uses 1 of ${quickLeft} quick tasks left` : `Uses 1 of ${deepLeft} deep reads left`}. Answers come only from saved news.</p>
      </div>
      <form className="ask-bar" onSubmit={(e) => { e.preventDefault(); send(); }}>
        <input className="field" aria-label="Your question" placeholder="Ask about the news" value={q} maxLength={400} onChange={(e) => setQ(e.target.value)} />
        <button className="btn solid" aria-label="Send question" disabled={busy || !q.trim()}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 20V5M5 12l7-7 7 7" /></svg></button>
      </form>
      {asked && <div className="bubble">{asked}</div>}
      <div aria-live="polite">{busy && <p className="quiet">Searching saved news and checking the answer…</p>}{res && !res.ok && <p className="error">{res.message}</p>}{res?.ok && <AnswerView a={res.answer} />}</div>
    </div>
  );
}
export function AnswerView({ a }: { a: Answer }) {
  if (!a.found) return <p className="note-box">{a.note}</p>;
  return (
    <div className="stack">
      <Sentences list={a.sentences} passages={a.passages} />
      {a.note && <p className="quiet">{a.note}</p>}
      <ul>{[...new Map(a.passages.map((p) => [p.articleId, p])).values()].map((p) => <li key={p.articleId}><Link className="row" href={`/story/${p.storyId}?a=${p.articleId}`}><span className="grow"><strong>{p.publisher}</strong><span className="quiet">{p.headline}</span></span></Link></li>)}</ul>
    </div>
  );
}

export type BriefItem = { id: string; headline: string; excerpt: string; publisher: string; category: string };
export function Briefing({ items }: { items: BriefItem[] }) {
  const [at, setAt] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [rate, setRate] = useState(1);
  const [can, setCan] = useState(true);
  const run = useRef(0);
  useEffect(() => { setCan('speechSynthesis' in window); return () => { run.current++; window.speechSynthesis?.cancel(); }; }, []);
  const speak = (i: number, r = rate) => {
    const synth = window.speechSynthesis;
    const mine = ++run.current;
    synth.cancel();
    if (i >= items.length) { setPlaying(false); setAt(0); return; }
    setAt(i); setPlaying(true);
    const s = items[i];
    // Short pieces, because some phones stop speaking a long one part-way.
    const parts = [`${s.category}. ${s.headline}.`, ...(s.excerpt.match(/[^.!?]+[.!?]*/g) ?? []).map((x) => x.trim()).filter(Boolean), `Reported by ${s.publisher}.`];
    const voice = synth.getVoices().find((v) => v.lang.replace('_', '-') === 'en-IN');
    let n = 0;
    const next = () => {
      if (mine !== run.current) return;
      if (n >= parts.length) { speak(i + 1, r); return; }
      const u = new SpeechSynthesisUtterance(parts[n++]);
      u.lang = 'en-IN'; u.rate = r; if (voice) u.voice = voice;
      u.onend = next;
      u.onerror = (e) => { if (mine === run.current && e.error !== 'interrupted' && e.error !== 'canceled') setPlaying(false); };
      synth.speak(u);
    };
    next();
  };
  const stop = () => { run.current++; window.speechSynthesis.cancel(); setPlaying(false); };
  const faster = () => { const list = [1, 1.2, 1.5, 0.8]; const r = list[(list.indexOf(rate) + 1) % list.length]; setRate(r); if (playing) speak(at, r); };
  return (
    <div className="stack wide">
      {can ? (
        <section className="player" aria-label="Audio briefing">
          <div className="steps" role="img" aria-label={`Story ${at + 1} of ${items.length}`}>{items.map((s, i) => <i key={s.id} className={i < at || (i === at && playing) ? 'done' : ''} />)}</div>
          <div className="player-buttons">
            <button onClick={faster} aria-label={`Speed ${rate} times`}>{rate}x</button>
            <button onClick={() => speak(Math.max(0, at - 1))} aria-label="Previous story">Back</button>
            <button className="play" onClick={() => (playing ? stop() : speak(at))} aria-label={playing ? 'Pause' : 'Play'}><svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d={playing ? 'M6 4h4v16H6zM14 4h4v16h-4z' : 'M7 4l13 8-13 8z'} /></svg></button>
            <button onClick={() => speak(at + 1)} aria-label="Next story">Next</button>
            <button onClick={() => { stop(); setAt(0); }} aria-label="Start again">Reset</button>
          </div>
          <p className="quiet">Read by your device’s own voice, so it uses no AI. It may stop when the phone locks.</p>
        </section>
      ) : <p className="note-box">This browser cannot read aloud. The stories are below.</p>}
      <section><h2 className="section-title">In this edition</h2>
        {items.map((s, i) => <Link key={s.id} className="brief-row" href={`/story/${s.id}`} aria-current={playing && i === at ? 'true' : undefined}><b>{i + 1}</b><span className="stack" style={{ gap: 3 }}><strong>{s.headline}</strong><span className="quiet">{s.category} · {s.publisher}</span></span></Link>)}
      </section>
    </div>
  );
}

export function Comfort() {
  const [dark, setDark] = useState(false);
  const [size, setSize] = useState('1');
  useEffect(() => { setDark(document.documentElement.dataset.theme === 'dark'); setSize(localStorage.getItem('newsly-size') ?? '1'); }, []);
  const theme = (d: boolean) => { setDark(d); document.documentElement.dataset.theme = d ? 'dark' : 'light'; localStorage.setItem('newsly-theme', d ? 'dark' : 'light'); };
  const text = (v: string) => { setSize(v); document.documentElement.style.setProperty('--size', v); localStorage.setItem('newsly-size', v); };
  return (
    <div className="stack">
      <div className="segment" style={{ margin: 0 }}><button aria-pressed={!dark} onClick={() => theme(false)}>Light</button><button aria-pressed={dark} onClick={() => theme(true)}>Dark</button></div>
      <div className="segment" style={{ margin: 0 }}>{[['0.92', 'Small'], ['1', 'Normal'], ['1.12', 'Large'], ['1.25', 'Larger']].map(([v, n]) => <button key={v} aria-pressed={size === v} onClick={() => text(v)}>{n}</button>)}</div>
    </div>
  );
}
