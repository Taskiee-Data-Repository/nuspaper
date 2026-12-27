'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

export const SPEEDS = [0.75, 1, 1.25, 1.5, 1.75, 2];
export const savedSpeed = () => { try { const v = Number(localStorage.getItem('nuspaper-speed')); return SPEEDS.includes(v) ? v : 1; } catch { return 1; } };
export const keepSpeed = (v: number) => { try { localStorage.setItem('nuspaper-speed', String(v)); } catch { /* private mode */ } };
export const indianVoice = () => speechSynthesis.getVoices().find((v) => v.lang.replace('_', '-') === 'en-IN');

export const SpeedRow = ({ speed, onPick }: { speed: number; onPick: (v: number) => void }) => (
  <div className="speeds" role="group" aria-label="Voice speed">{SPEEDS.map((v) => <button key={v} aria-pressed={v === speed} onClick={() => onPick(v)}>{v}x</button>)}</div>
);
const ICON = { play: 'M8 5v14l11-7z', pause: 'M7 5h4v14H7zM13 5h4v14h-4z', back: 'M11 6v12l-8-6zM20 6v12l-8-6z', next: 'M4 6v12l8-6zM13 6v12l8-6z' };
const Glyph = ({ d, size = 22 }: { d: string; size?: number }) => <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d={d} /></svg>;

/** Reads the open version aloud with the device's own voice, with speed, skip and pause. */
export function Listen() {
  const [can, setCan] = useState(false);
  const [open, setOpen] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [at, setAt] = useState(0);
  const [failed, setFailed] = useState(false);
  const parts = useRef<string[]>([]);
  const sizes = useRef<number[]>([]);
  const what = useRef('');
  const run = useRef(0);

  const halt = useCallback(() => { run.current++; window.speechSynthesis?.cancel(); setPlaying(false); }, []);
  const close = useCallback(() => { halt(); setOpen(false); setAt(0); }, [halt]);
  useEffect(() => {
    setCan('speechSynthesis' in window); setSpeed(savedSpeed());
    addEventListener('nuspaper-tab', close);
    return () => { removeEventListener('nuspaper-tab', close); run.current++; window.speechSynthesis?.cancel(); };
  }, [close]);

  // Speaks one sentence at a time, so speed changes and skips take effect at once.
  const speak = (from: number, rate = speed) => {
    const mine = ++run.current;
    speechSynthesis.cancel();
    setFailed(false); setPlaying(true);
    let n = Math.max(0, from);
    const next = () => {
      if (mine !== run.current) return;
      if (n >= parts.current.length) { setPlaying(false); setAt(0); return; }
      setAt(n);
      const u = new SpeechSynthesisUtterance(parts.current[n++]);
      u.lang = 'en-IN'; u.rate = rate;
      const voice = indianVoice(); if (voice) u.voice = voice;
      u.onend = next;
      u.onerror = (e) => { if (mine === run.current && e.error !== 'interrupted' && e.error !== 'canceled') { setPlaying(false); setFailed(true); } };
      speechSynthesis.speak(u);
    };
    next();
  };
  const start = () => {
    const pane = document.querySelector('[role=tabpanel]:not([hidden])');
    const text = [...((pane ?? document).querySelector('.article')?.querySelectorAll('p,h2,li,blockquote') ?? [])].filter((e) => !e.closest('.source')).map((e) => { const c = e.cloneNode(true) as HTMLElement; c.querySelectorAll('.tag').forEach((t) => t.remove()); return c.textContent ?? ''; });
    parts.current = [document.querySelector('h1')?.textContent ?? '', ...text].flatMap((x) => x.match(/(?:[^.!?]|[.!?](?!\s|$))+[.!?]*/g) ?? []).map((x) => x.trim()).filter((x) => /[\p{L}\p{N}]/u.test(x));
    sizes.current = parts.current.map((x) => x.split(/\s+/).length);
    what.current = pane?.id === 'pane-nuspaper' ? 'Nuspaper’s version' : 'Full article';
    setOpen(true); speak(0);
  };
  const pick = (v: number) => { setSpeed(v); keepSpeed(v); if (playing) speak(at, v); };
  const step = (by: number) => { const to = Math.min(parts.current.length - 1, Math.max(0, at + by)); if (playing) speak(to); else setAt(to); };

  if (!can) return null;
  const total = sizes.current.reduce((a, b) => a + b, 0) || 1;
  const left = sizes.current.slice(at).reduce((a, b) => a + b, 0);
  const mins = Math.max(1, Math.round(left / (160 * speed)));
  return (
    <>
      <button className="listen" aria-expanded={open} onClick={() => (open ? close() : start())}><Glyph d={open ? 'M6 6h12v12H6z' : ICON.play} size={18} />{open ? 'Stop' : 'Listen'}</button>
      {open && (
        <section className="audio" aria-label="Audio player">
          <div className="audio-line"><i style={{ transform: `scaleX(${1 - left / total})` }} /></div>
          <div className="audio-main">
            <div className="audio-what"><strong>{what.current}</strong><span role="status">{failed ? 'This device could not play the voice' : playing ? `About ${mins} min left` : 'Paused'}</span></div>
            <div className="audio-keys">
              <button aria-label="Previous sentence" onClick={() => step(-1)}><Glyph d={ICON.back} /></button>
              <button className="go" aria-label={playing ? 'Pause' : 'Play'} onClick={() => (playing ? halt() : speak(at))}><Glyph d={playing ? ICON.pause : ICON.play} size={26} /></button>
              <button aria-label="Next sentence" onClick={() => step(1)}><Glyph d={ICON.next} /></button>
            </div>
          </div>
          <SpeedRow speed={speed} onPick={pick} />
        </section>
      )}
    </>
  );
}
