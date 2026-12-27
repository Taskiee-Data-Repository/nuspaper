'use client';

import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Fragment, useCallback, useEffect, useRef, useState, useSyncExternalStore, useTransition, type ReactNode } from 'react';
import { addNote, ask, askStory, collectNow, saveProgress, type Result } from '@/app/actions';
import { indianVoice, keepSpeed, savedSpeed, SpeedRow } from './listen';
import { PAPERS } from '@/lib/papers';
import { PadButton } from './pad';
import { Photo } from './photo';
import { SearchButton } from './shell';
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
  const search = useSearchParams();
  if (path === '/login') return null;
  const paper = path === '/' ? search.get('paper') : null;
  const active = (href: string) => (href === '/' ? path === '/' || path.startsWith('/story') : path.startsWith(href));
  return (
    <>
      {offline && <div className="offline" role="status">You are offline. Showing saved pages.</div>}
      <nav className="nav" aria-label="Main">
        {NAV.map(([href, label, d]) => (
          <Link key={href} href={href} aria-current={active(href) ? 'page' : undefined}><svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d={d} /></svg>{label}</Link>
        ))}
        <div className="side">
          <SearchButton wide />
          <PadButton wide />
          <h2>Newspapers</h2>
          {PAPERS.map((p) => <Link key={p.slug} href={`/?paper=${p.slug}`} aria-current={paper === p.slug ? 'page' : undefined}>{p.name}</Link>)}
          <Link href="/settings" className="side-end" aria-current={path === '/settings' || path === '/usage' ? 'page' : undefined}><svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h9M17 7h3M4 17h3M11 17h9M15 4.500v5M9 14.500v5" /></svg>Settings</Link>
        </div>
      </nav>
    </>
  );
}

type Prep = { read: number; left: number; written: number; error?: string };
const pause = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

/** Reads every full article in batches, showing how many are left. */
async function prepareAll(say: (m: string) => void, refresh: () => void): Promise<string> {
  let read = 0;
  for (let round = 0; round < 12; round++) {
    const res = await fetch('/api/prepare', { method: 'POST' });
    const r = (await res.json()) as Prep;
    if (!res.ok || r.error) throw new Error(r.error ?? FAILED);
    if (r.left === -1) { say('Reading the full articles…'); refresh(); await pause(8000); continue; }
    read += r.read;
    refresh();
    if (!r.left) break;
    say(`Reading the full articles, ${r.left} to go…`);
  }
  return read ? `${read} full articles read` : 'Everything is up to date';
}
// One job for the whole app, so its progress survives moving between pages.
type Job = { busy: string; done: string; failed: string };
const IDLE: Job = { busy: '', done: '', failed: '' };
let job = IDLE;
const watchers = new Set<() => void>();
const setJob = (j: Partial<Job>) => { job = { ...IDLE, ...j }; watchers.forEach((f) => f()); };
const useJob = () => useSyncExternalStore((f) => { watchers.add(f); return () => { watchers.delete(f); }; }, () => job, () => IDLE);

async function runJob(collect: boolean, refresh: () => void) {
  if (job.busy) return;
  setJob({ busy: collect ? 'Collecting news…' : 'Reading the full articles…' });
  try {
    let first = '';
    if (collect) {
      const r = await collectNow();
      if (!r.ok) { setJob({ failed: r.message }); return; }
      first = `${r.message}. `;
      setJob({ busy: 'Reading the full articles…' });
    }
    setJob({ done: first + (await prepareAll((busy) => setJob({ busy }), refresh)) });
  } catch (e) { setJob({ failed: (e as Error).message || FAILED }); } finally { refresh(); }
}
export function CollectButton({ solid }: { solid?: boolean }) {
  const j = useJob();
  const router = useRouter();
  return (
    <div className="stack" style={{ gap: 6 }}>
      <button className={`btn small${solid ? ' solid' : ''}`} disabled={!!j.busy} onClick={() => runJob(true, () => router.refresh())}>{j.busy || 'Collect news now'}</button>
      {(j.done || j.failed) && <p role="status" className={j.failed ? 'error' : 'quiet'}>{j.failed || j.done}</p>}
    </div>
  );
}
/** Shows progress at the top of the page, and starts by itself when collected stories have not been read in full. */
export function PrepareStatus({ waiting, start }: { waiting: number; start: boolean }) {
  const j = useJob();
  const router = useRouter();
  const began = useRef(false);
  useEffect(() => { if (start && !began.current) { began.current = true; runJob(false, () => router.refresh()); } }, [start, router]);
  if (!j.busy && !j.failed) return null;
  return <div className="note-box prep" role="status">{j.failed ? <strong className="error">{j.failed}</strong> : <strong>{j.busy}</strong>}{start && !j.failed && <p>{waiting} stories are being prepared. Each one appears here as soon as its complete article and photo are ready.</p>}</div>;
}

export function Sentences({ list, passages }: { list: Sentence[]; passages: { id: number; publisher: string; text: string }[] }) {
  const [open, setOpen] = useState<number | null>(null);
  return (
    <ul className="sentences">
      {list.map((s, i) => (
        <li key={i}>
          <p className="serif">{s.text}{s.label === 'fact' && <button className="cite" aria-expanded={open === i} aria-label="Show the source passage" onClick={() => setOpen(open === i ? null : i)}>source</button>}</p>
          {s.label !== 'fact' && <span className={`tag ${s.label}`}>{s.label === 'analysis' ? 'Our analysis' : 'Forecast'}</span>}
          {open === i && <div className="note-box">{passages.filter((p) => s.sources.includes(p.id)).map((p) => <p key={p.id}><strong>{p.publisher}:</strong> “{p.text}”</p>)}</div>}
        </li>
      ))}
    </ul>
  );
}

type Passages = { id: number; publisher: string; text: string }[];
/** Flowing paragraphs. Tapping a sentence shows the publisher's words behind it. */
function Prose({ sentences, passages }: { sentences: Sentence[]; passages: Passages }) {
  const [open, setOpen] = useState<number | null>(null);
  const paras: { s: Sentence; i: number }[][] = [];
  sentences.forEach((s, i) => { const last = paras.at(-1); if (last && last.length < 2) last.push({ s, i }); else paras.push([{ s, i }]); });
  const shown = open === null ? [] : passages.filter((p) => sentences[open].sources.includes(p.id));
  return <>{paras.map((p, n) => (
    <Fragment key={n}>
      <p>{p.map(({ s, i }) => s.label === 'fact'
        ? <span key={i}><span className="says" role="button" tabIndex={0} aria-expanded={open === i} onClick={() => { if (!getSelection()?.toString()) setOpen(open === i ? null : i); }} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setOpen(open === i ? null : i); } }}>{s.text}</span> </span>
        : <span key={i} className={`ours ${s.label}`}>{s.text} <small className={`tag ${s.label}`}>{s.label === 'analysis' ? 'Our analysis' : 'Forecast'}</small> </span>)}</p>
      {open !== null && p.some((x) => x.i === open) && <aside className="note-box source">{shown.map((x) => <p key={x.id}><strong>{x.publisher}:</strong> “{x.text}”</p>)}</aside>}
    </Fragment>
  ))}</>;
}

/** Nuspaper's own complete story, then the same facts for each kind of reader. */
export function OurVersion({ a, storyId }: { a: Analysis; storyId: string }) {
  const [level, setLevel] = useState<LevelKey>('mba');
  useEffect(() => { const v = localStorage.getItem('newsly-level') as LevelKey | null; if (v && LEVELS.some(([k]) => k === v)) setLevel(v); }, []);
  const pick = (k: LevelKey) => { setLevel(k); try { localStorage.setItem('newsly-level', k); } catch { /* private mode */ } };
  return (
    <div className="stack wide">
      {a.points.length > 0 && <section className="points"><h2>In short</h2><ul>{a.points.map((s, i) => <li key={i}>{s.text}{s.label !== 'fact' && <> <small className={`tag ${s.label}`}>{s.label === 'analysis' ? 'Our analysis' : 'Forecast'}</small></>}</li>)}</ul></section>}
      {a.change && <section className="change"><h2>{a.change.what}</h2><div><span><small>Before</small><s>{a.change.before}</s></span><span><small>Now</small><b>{a.change.after}</b></span></div></section>}
      <div className="article">{a.article.map((x, i) => <section key={i}>{x.heading && <h2>{x.heading}</h2>}<Prose sentences={x.sentences} passages={a.passages} /></section>)}</div>
      <p className="quiet">Tap any sentence to see the publisher’s words behind it.</p>
      <section className="panel">
        <h2>Explained for</h2>
        <div className="levels">{LEVELS.map(([k, name]) => <button key={k} className="chip" aria-pressed={level === k} onClick={() => pick(k)}>{name}</button>)}</div>
        {a.levels[level]?.length ? <Sentences key={level} list={a.levels[level]} passages={a.passages} /> : <p className="quiet">Nothing passed the accuracy check for this level.</p>}
        {a.map && MAP_LEVELS.includes(level) && <Link className="btn solid full" href={`/story/${storyId}/map`}>See the impact map</Link>}
      </section>
      <section><h2 className="section-title">Eight questions answered</h2>
        {QUESTIONS.map(([k, q], i) => a.answers[k]?.length > 0 && <details key={k} className="qa" open={i === 2}><summary>{q}</summary><Sentences list={a.answers[k]} passages={a.passages} /></details>)}
      </section>
    </div>
  );
}

const TABS = [['original', 'Full article'], ['nuspaper', 'Nuspaper’s version']] as const;
export type Tab = (typeof TABS)[number][0];
/** Switches instantly between the two versions, and writes ours in the background if it is not there yet. */
export function StoryTabs({ id, start, original, ours, needsWriting }: { id: string; start: Tab; original: ReactNode; ours: ReactNode; needsWriting: boolean }) {
  const [tab, setTab] = useState<Tab>(start);
  const [error, setError] = useState('');
  const router = useRouter();
  const bar = useRef<HTMLDivElement>(null);
  const alive = useRef(true);
  const wrote = useRef(false);
  // Coming back from another page, the address knows which version was open.
  useEffect(() => { if (new URLSearchParams(location.search).get('tab') === 'nuspaper') setTab('nuspaper'); }, []);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const write = useCallback(async () => {
    setError('');
    for (let n = 0; n < 25 && alive.current; n++) {
      let r: { ok: boolean; busy?: boolean; message?: string };
      try { r = await (await fetch(`/api/story/${id}/prepare`, { method: 'POST' })).json(); } catch { r = { ok: false, message: FAILED }; }
      if (!alive.current) return;
      if (r.ok) { router.refresh(); return; }
      if (!r.busy) { setError(r.message ?? FAILED); return; }
      await pause(5000);
    }
  }, [router, id]);
  useEffect(() => { if (needsWriting && !wrote.current) { wrote.current = true; write(); } }, [needsWriting, write]);

  const go = (t: Tab) => {
    if (t === tab) return;
    setTab(t);
    dispatchEvent(new CustomEvent('nuspaper-tab', { detail: id }));
    const q = new URLSearchParams(location.search);
    if (t === 'original') q.delete('tab'); else q.set('tab', t);
    history.replaceState(null, '', `${location.pathname}${q.size ? `?${q}` : ''}`);
    const top = bar.current?.getBoundingClientRect().top ?? 0;
    if (top <= 1 && bar.current) scrollTo({ top: scrollY + (bar.current.nextElementSibling?.getBoundingClientRect().top ?? 0) - bar.current.offsetHeight });
  };
  const waiting = error
    ? <div className="note-box" role="status"><strong>Nuspaper’s version is not ready</strong><p>{error}</p><p>The complete original article is in the first tab.</p><div><button className="btn small" onClick={write}>Try again</button></div></div>
    : <div className="writing" role="status"><strong>Writing this story now</strong><p>Every figure, date and name is being checked against the full article. This takes under a minute, and you can keep reading the original.</p><i /><i /><i /><i /></div>;
  return (
    <>
      <div className="tabbar" ref={bar}><div className="segment" role="tablist" aria-label="Version">{TABS.map(([k, n]) => <button key={k} role="tab" id={`tab-${k}`} aria-selected={tab === k} aria-controls={`pane-${k}`} onClick={() => go(k)}>{n}</button>)}</div></div>
      <div className="panes">
        <div role="tabpanel" id="pane-original" aria-labelledby="tab-original" hidden={tab !== 'original'}>{original}</div>
        <div role="tabpanel" id="pane-nuspaper" aria-labelledby="tab-nuspaper" hidden={tab !== 'nuspaper'}>{ours && needsWriting && <p className="quiet" role="status" style={{ marginBottom: 12 }}>A newer report has come in. {error ? <>It could not be added yet. <button className="cite" onClick={write}>Try again</button></> : 'This version is being updated.'}</p>}{ours ?? waiting}</div>
      </div>
    </>
  );
}

const PROMPTS = ['Explain this in simpler words', 'Give me a practical example', 'What are the financial implications?', 'Challenge the argument', 'What should I look into next?'];
/** Questions about the story you are reading, with follow-ups. */
export function StoryAsk({ id }: { id: string }) {
  const [q, setQ] = useState('');
  const [thread, setThread] = useState<{ q: string; a?: Answer; error?: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const send = async (text: string) => {
    const question = text.trim();
    if (!question || busy) return;
    const before = thread.filter((t) => t.a?.found).slice(-2).map((t) => ({ q: t.q, a: t.a!.sentences.map((s) => s.text).join(' ') }));
    setBusy(true); setQ(''); setThread((t) => [...t, { q: question }]);
    let done: { a?: Answer; error?: string };
    try { const r = await askStory(id, question, before); done = r.ok ? { a: r.answer } : { error: r.message }; } catch { done = { error: FAILED }; }
    setThread((t) => t.map((x, i) => (i === t.length - 1 ? { ...x, ...done } : x)));
    setBusy(false);
  };
  return (
    <section className="panel ask-story">
      <h2>Ask about this story</h2>
      {thread.map((t, i) => <div key={i} className="stack" style={{ gap: 10 }}><div className="bubble">{t.q}</div><div aria-live="polite">{t.error ? <p className="error">{t.error}</p> : !t.a ? <p className="quiet">Reading the story and checking the answer…</p> : t.a.found ? <><Sentences list={t.a.sentences} passages={t.a.passages} />{t.a.note && <p className="quiet">{t.a.note}</p>}</> : <p>{t.a.note}</p>}</div></div>)}
      <div className="prompts">{PROMPTS.filter((x) => !thread.some((t) => t.q === x)).map((x) => <button key={x} className="chip" disabled={busy} onClick={() => send(x)}>{x}</button>)}</div>
      <form className="ask-bar" onSubmit={(e) => { e.preventDefault(); send(q); }}>
        <input className="field" aria-label="Your question about this story" placeholder="Ask anything about it" value={q} maxLength={400} onChange={(e) => setQ(e.target.value)} />
        <button className="btn solid" aria-label="Send question about this story" disabled={busy || !q.trim()}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 20V5M5 12l7-7 7 7" /></svg></button>
      </form>
    </section>
  );
}

export function NoteTool({ storyId }: { storyId: string }) {
  const area = useRef<HTMLTextAreaElement>(null);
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
    const given = (e: Event) => { setQuote((e as CustomEvent<string>).detail); setMsg(null); const a = area.current; a?.scrollIntoView({ block: 'center' }); a?.focus({ preventScroll: true }); };
    document.addEventListener('selectionchange', read); addEventListener('nuspaper-quote', given);
    return () => { document.removeEventListener('selectionchange', read); removeEventListener('nuspaper-quote', given); };
  }, []);
  return (
    <form className="panel" onSubmit={(e) => { e.preventDefault(); getSelection()?.removeAllRanges(); start(async () => { try { const r = await addNote(storyId, quote, note); setMsg(r); if (r.ok) { setQuote(''); setNote(''); } } catch { setMsg({ ok: false, message: FAILED }); } }); }}>
      <h2>Highlight or note</h2>
      {quote ? <p className="serif"><mark>{quote}</mark> <button type="button" className="cite" onClick={() => setQuote('')}>clear</button></p> : <p className="quiet">Select words in the article to highlight them. Notes are never sent to an AI.</p>}
      <textarea ref={area} className="field" aria-label="Your note" placeholder="Your note" value={note} onChange={(e) => setNote(e.target.value)} />
      <button className="btn small" disabled={busy || (!quote && !note.trim())}>{busy ? 'Saving…' : 'Save to library'}</button>
      {msg?.message && <p role="status" className={msg.ok ? 'quiet' : 'error'}>{msg.message}</p>}
    </form>
  );
}

/** Remembers how far you read, for Continue reading. */
export function ReadTracker({ id }: { id: string }) {
  const best = useRef(0);
  const line = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>, due = false;
    const send = () => { if (!due) return; due = false; saveProgress(id, best.current).then((s) => { if (s) dispatchEvent(new CustomEvent('nuspaper-step', { detail: s })); }).catch(() => {}); };
    best.current = 0;
    const measure = () => {
      const el = document.querySelector('.article');
      if (!el) return;
      const r = [...document.querySelectorAll('.article')].map((x) => x.getBoundingClientRect()).find((x) => x.height > 0);
      if (!r) return;
      if (line.current) line.current.style.transform = `scaleX(${Math.min(1, Math.max(0, (innerHeight * 0.6 - r.top) / Math.max(r.height, 1)))})`;
      const seen = Math.min(100, Math.max(1, ((innerHeight - r.top) / Math.max(r.height, 1)) * 100));
      if (seen < best.current + 10 && !(seen >= 95 && best.current < 95)) return;
      best.current = seen;
      try { const all = JSON.parse(sessionStorage.getItem('nuspaper-progress') ?? '{}'); all[id] = Math.max(all[id] ?? 0, Math.round(seen)); sessionStorage.setItem('nuspaper-progress', JSON.stringify(all)); } catch { /* private mode */ }
      clearTimeout(timer);
      due = true;
      timer = setTimeout(send, 1200);
    };
    measure();
    addEventListener('scroll', measure, { passive: true });
    // Leaving early still counts.
    return () => { removeEventListener('scroll', measure); clearTimeout(timer); send(); };
  }, [id]);
  return <div className="progress" ref={line} aria-hidden="true" />;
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

export type BriefItem = { id: string; headline: string; excerpt: string; publisher: string; category: string; image: string | null };
export function Briefing({ items }: { items: BriefItem[] }) {
  const [at, setAt] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [rate, setRate] = useState(1);
  const [can, setCan] = useState(true);
  const run = useRef(0);
  useEffect(() => { setCan('speechSynthesis' in window); setRate(savedSpeed()); return () => { run.current++; window.speechSynthesis?.cancel(); }; }, []);
  useEffect(() => { const quiet = () => { run.current++; setPlaying(false); }; addEventListener('nuspaper-voice', quiet); return () => removeEventListener('nuspaper-voice', quiet); }, []);
  const speak = (i: number, r = rate) => {
    dispatchEvent(new Event('nuspaper-hush'));
    const synth = window.speechSynthesis;
    const mine = ++run.current;
    synth.cancel();
    if (i >= items.length) { setPlaying(false); setAt(0); return; }
    setAt(i); setPlaying(true);
    const s = items[i];
    // Short pieces, because some phones stop speaking a long one part-way.
    const parts = [`${s.category}. ${s.headline}.`, ...(s.excerpt.match(/[^.!?]+[.!?]*/g) ?? []).map((x) => x.trim()).filter(Boolean), `Reported by ${s.publisher}.`];
    const voice = indianVoice();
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
  const pick = (r: number) => { setRate(r); keepSpeed(r); if (playing) speak(at, r); };
  return (
    <div className="stack wide">
      {can ? (
        <section className="player" aria-label="Audio briefing">
          <div className="steps" role="img" aria-label={`Story ${at + 1} of ${items.length}`}>{items.map((s, i) => <i key={s.id} className={i < at || (i === at && playing) ? 'done' : ''} />)}</div>
          <div className="player-buttons">
            <button onClick={() => speak(Math.max(0, at - 1))} aria-label="Previous story">Back</button>
            <button className="play" onClick={() => (playing ? stop() : speak(at))} aria-label={playing ? 'Pause' : 'Play'}><svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d={playing ? 'M6 4h4v16H6zM14 4h4v16h-4z' : 'M7 4l13 8-13 8z'} /></svg></button>
            <button onClick={() => speak(at + 1)} aria-label="Next story">Next</button>
          </div>
          <SpeedRow speed={rate} onPick={pick} />
          <p className="quiet">Read by your device’s own voice, so it uses no AI. It may stop when the phone locks.</p>
        </section>
      ) : <p className="note-box">This browser cannot read aloud. The stories are below.</p>}
      <section><h2 className="section-title">In this edition</h2>
        {items.map((s, i) => <Link key={s.id} className="brief-row" href={`/story/${s.id}`} aria-current={playing && i === at ? 'true' : undefined}><span className="stack" style={{ gap: 3, flex: 1 }}><span className="quiet">{s.category}</span><strong>{s.headline}</strong><span className="quiet">{s.publisher}</span></span>{s.image && <Photo src={s.image} className="thumb" />}</Link>)}
      </section>
    </div>
  );
}
