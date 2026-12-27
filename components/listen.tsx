'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useState, useSyncExternalStore } from 'react';

export const SPEEDS = [0.75, 1, 1.25, 1.5, 1.75, 2];
export const savedSpeed = () => { try { const v = Number(localStorage.getItem('nuspaper-speed')); return SPEEDS.includes(v) ? v : 1; } catch { return 1; } };
export const keepSpeed = (v: number) => { try { localStorage.setItem('nuspaper-speed', String(v)); } catch { /* private mode */ } };
export const indianVoice = () => speechSynthesis.getVoices().find((v) => v.lang.replace('_', '-') === 'en-IN');

export const SpeedRow = ({ speed, onPick }: { speed: number; onPick: (v: number) => void }) => (
  <div className="speeds" role="group" aria-label="Voice speed">{SPEEDS.map((v) => <button key={v} aria-pressed={v === speed} onClick={() => onPick(v)}>{v}x</button>)}</div>
);
const ICON = { play: 'M8 5v14l11-7z', pause: 'M7 5h4v14H7zM13 5h4v14h-4z', back: 'M11 6v12l-8-6zM20 6v12l-8-6z', next: 'M4 6v12l8-6zM13 6v12l8-6z', stop: 'M6 6h12v12H6z', close: 'M6.400 5 5 6.400 10.600 12 5 17.600 6.400 19 12 13.400 17.600 19 19 17.600 13.400 12 19 6.400 17.600 5 12 10.600z' };
const Glyph = ({ d, size = 22 }: { d: string; size?: number }) => <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d={d} /></svg>;

// One player for the whole app, so it keeps reading while you move between pages.
export type Track = { id: string; headline: string; what: string; parts?: string[] };
type State = { tracks: Track[]; i: number; at: number; playing: boolean; loading: boolean; failed: boolean; speed: number };
const EMPTY: State = { tracks: [], i: 0, at: 0, playing: false, loading: false, failed: false, speed: 1 };
let state = EMPTY;
let run = 0;
const watchers = new Set<() => void>();
const set = (c: Partial<State>) => { state = { ...state, ...c }; watchers.forEach((f) => f()); };
export const usePlayer = () => useSyncExternalStore((f) => { watchers.add(f); return () => { watchers.delete(f); }; }, () => state, () => EMPTY);

const cut = (list: string[]) => list.flatMap((x) => x.match(/(?:[^.!?]|[.!?](?!\s|$))+[.!?]*/g) ?? []).map((x) => x.trim()).filter((x) => /[\p{L}\p{N}]/u.test(x));
const hush = () => { run++; if (typeof window !== 'undefined') window.speechSynthesis?.cancel(); };

async function speak(i: number, from: number) {
  hush();
  const mine = run;
  const t = state.tracks[i];
  if (!t) { set({ playing: false, at: 0 }); return; }
  set({ i, at: from, playing: true, failed: false, loading: !t.parts });
  dispatchEvent(new Event('nuspaper-voice'));
  let parts = t.parts;
  if (!parts) {
    try { parts = cut((await (await fetch(`/api/story/${t.id}/text`)).json()).text); } catch { parts = []; }
    if (mine !== run) return;
    if (!parts?.length) { if (state.tracks[i + 1]) { speak(i + 1, 0); return; } set({ playing: false, loading: false, failed: true }); return; }
    set({ tracks: state.tracks.map((x) => (x.id === t.id && x.what === t.what ? { ...x, parts } : x)), loading: false });
  }
  const say = parts;
  let n = Math.min(from, say.length - 1);
  const next = () => {
    if (mine !== run) return;
    if (n >= say.length) { if (state.tracks[i + 1]) speak(i + 1, 0); else set({ playing: false, at: 0 }); return; }
    set({ at: n });
    const u = new SpeechSynthesisUtterance(say[n++]);
    u.lang = 'en-IN'; u.rate = state.speed;
    const voice = indianVoice(); if (voice) u.voice = voice;
    u.onend = next;
    u.onerror = (e) => { if (mine === run && e.error !== 'interrupted' && e.error !== 'canceled') set({ playing: false, failed: true }); };
    speechSynthesis.speak(u);
  };
  next();
}
export const stopPlayer = () => { hush(); set({ ...EMPTY, speed: state.speed }); };
export const playTracks = (tracks: Track[]) => { if (!tracks.length) return; set({ tracks, i: 0, at: 0, speed: savedSpeed() }); speak(0, 0); };
/** Adds to the end of the queue. Starts straight away when nothing is playing. */
export const queueTrack = (t: Track) => { if (!state.tracks.length) { playTracks([t]); return; } if (!state.tracks.some((x) => x.id === t.id)) set({ tracks: [...state.tracks, t] }); };
const pause = () => { hush(); set({ playing: false }); };
const pickSpeed = (v: number) => { set({ speed: v }); keepSpeed(v); if (state.playing) speak(state.i, state.at); };
const step = (by: number) => { const max = (state.tracks[state.i]?.parts?.length ?? 1) - 1; const to = Math.min(max, Math.max(0, state.at + by)); if (state.playing) speak(state.i, to); else set({ at: to }); };
const drop = (n: number) => { if (n === state.i) { if (state.tracks.length === 1) { stopPlayer(); return; } const tracks = state.tracks.filter((_, k) => k !== n); set({ tracks }); speak(Math.min(n, tracks.length - 1), 0); return; } set({ tracks: state.tracks.filter((_, k) => k !== n), i: n < state.i ? state.i - 1 : state.i }); };

const canSpeak = () => typeof window !== 'undefined' && 'speechSynthesis' in window;
function useCan() { const [can, setCan] = useState(false); useEffect(() => setCan(canSpeak()), []); return can; }

/** Reads the version that is open. */
export function toggleListen(id: string, headline: string) {
  const pane = document.querySelector('[role=tabpanel]:not([hidden])');
  const what = pane?.id === 'pane-nuspaper' ? 'Nuspaper’s version' : 'Full article';
  const now = state.tracks[state.i];
  if (now?.id === id && now.what === what) { stopPlayer(); return; }
  const text = [...((pane ?? document).querySelector('.article')?.querySelectorAll('p,h2,li,blockquote') ?? [])].filter((e) => !e.closest('.source')).map((e) => { const c = e.cloneNode(true) as HTMLElement; c.querySelectorAll('.tag').forEach((t) => t.remove()); return c.textContent ?? ''; });
  playTracks([{ id, headline, what, parts: cut([headline, ...text]) }]);
}
export function Listen({ id, headline }: { id: string; headline: string }) {
  const p = usePlayer();
  const mine = p.tracks[p.i]?.id === id;
  if (!useCan()) return null;
  return <button className="listen" aria-expanded={mine} onClick={() => toggleListen(id, headline)}><Glyph d={mine ? ICON.stop : ICON.play} size={18} />{mine ? 'Stop' : 'Listen'}</button>;
}
export function PlayAll({ stories, label = 'Play all' }: { stories: { id: string; headline: string }[]; label?: string }) {
  if (!useCan() || !stories.length) return null;
  return <button className="btn small" onClick={() => playTracks(stories.map((s) => ({ ...s, what: 'Full article' })))}><Glyph d={ICON.play} size={16} />{label}</button>;
}

/** The player bar, shown on every page while something is queued. */
export function PlayerBar() {
  const p = usePlayer();
  const path = usePathname();
  const [list, setList] = useState(false);
  useEffect(() => {
    set({ speed: savedSpeed() });
    // Switching version stops a story that is being read from that page.
    const swap = (e: Event) => { const id = (e as CustomEvent<string>).detail; if (state.tracks[state.i]?.id === id) stopPlayer(); };
    addEventListener('nuspaper-tab', swap); addEventListener('nuspaper-hush', stopPlayer);
    return () => { removeEventListener('nuspaper-tab', swap); removeEventListener('nuspaper-hush', stopPlayer); };
  }, []);
  const t = p.tracks[p.i];
  if (!t || path === '/login') return null;
  const sizes = (t.parts ?? []).map((x) => x.split(/\s+/).length);
  const total = sizes.reduce((a, b) => a + b, 0) || 1, left = sizes.slice(p.at).reduce((a, b) => a + b, 0);
  const more = p.tracks.length - p.i - 1;
  return (
    <section className="audio" aria-label="Audio player">
      <div className="audio-line"><i style={{ transform: `scaleX(${t.parts ? 1 - left / total : 0})` }} /></div>
      {list && p.tracks.length > 1 && <ol className="audio-list">{p.tracks.map((x, n) => <li key={`${x.id}${n}`} aria-current={n === p.i ? 'true' : undefined}><button onClick={() => speak(n, 0)}>{x.headline}</button><button className="close" aria-label={`Remove ${x.headline}`} onClick={() => drop(n)}><Glyph d={ICON.close} size={16} /></button></li>)}</ol>}
      <div className="audio-main">
        <div className="audio-what"><strong>{t.headline}</strong><span role="status">{t.what}, {p.failed ? 'the voice could not play on this device' : p.loading ? 'getting ready' : p.playing ? `about ${Math.max(1, Math.round(left / (160 * p.speed)))} min left` : 'paused'}</span></div>
        <div className="audio-keys">
          <button aria-label="Previous sentence" onClick={() => step(-1)}><Glyph d={ICON.back} /></button>
          <button className="go" aria-label={p.playing ? 'Pause' : 'Play'} onClick={() => (p.playing ? pause() : speak(p.i, p.at))}><Glyph d={p.playing ? ICON.pause : ICON.play} size={26} /></button>
          <button aria-label="Next sentence" onClick={() => step(1)}><Glyph d={ICON.next} /></button>
          <button aria-label="Close player" onClick={stopPlayer}><Glyph d={ICON.close} size={18} /></button>
        </div>
      </div>
      <div className="audio-foot"><SpeedRow speed={p.speed} onPick={pickSpeed} />{p.tracks.length > 1 && <div className="audio-queue"><button aria-expanded={list} onClick={() => setList(!list)}>{more ? `${more} more in the queue` : 'Last in the queue'}</button>{more > 0 && <button onClick={() => speak(p.i + 1, 0)}>Next story</button>}</div>}</div>
    </section>
  );
}
