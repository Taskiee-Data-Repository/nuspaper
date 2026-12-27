'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { mute } from '@/app/actions';
import { LEVELS } from '@/lib/types';
import { keepSpeed, savedSpeed, SpeedRow } from './listen';

const put = (k: string, v: string | null) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* private mode */ } };
export function ReadingSettings() {
  const [theme, setTheme] = useState('auto');
  const [size, setSize] = useState('1');
  const [speed, setSpeed] = useState(1);
  const [level, setLevel] = useState('mba');
  useEffect(() => { setTheme(localStorage.getItem('newsly-theme') ?? 'auto'); setSize(localStorage.getItem('newsly-size') ?? '1'); setLevel(localStorage.getItem('newsly-level') ?? 'mba'); setSpeed(savedSpeed()); }, []);
  const look = (t: string) => { setTheme(t); put('newsly-theme', t === 'auto' ? null : t); document.documentElement.dataset.theme = t === 'auto' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : t; };
  const row = (label: string, now: string, list: readonly (readonly [string, string])[], pick: (v: string) => void) => <div><h3>{label}</h3><div className="segment" role="group" aria-label={label}>{list.map(([v, n]) => <button key={v} aria-pressed={now === v} onClick={() => pick(v)}>{n}</button>)}</div></div>;
  return (
    <div className="stack">
      {row('Colours', theme, [['auto', 'Match device'], ['light', 'Light'], ['dark', 'Dark']], look)}
      {row('Text size', size, [['0.92', 'Small'], ['1', 'Normal'], ['1.12', 'Large'], ['1.25', 'Larger']], (v) => { setSize(v); document.documentElement.style.setProperty('--size', v); put('newsly-size', v); })}
      {row('Explain stories for', level, LEVELS, (v) => { setLevel(v); put('newsly-level', v); })}
      <div><h3>Voice speed</h3><SpeedRow speed={speed} onPick={(v) => { setSpeed(v); keepSpeed(v); }} /></div>
    </div>
  );
}
export function MuteForm() {
  const [t, setT] = useState('');
  const [msg, setMsg] = useState('');
  const send = async (e: FormEvent) => { e.preventDefault(); if (!t.trim()) return; try { const r = await mute(t); setMsg(r.message ?? ''); if (r.ok) setT(''); } catch { setMsg('That did not go through. Please try again.'); } };
  return <form onSubmit={send} className="stack" style={{ gap: 6 }}><div className="ask-bar"><input className="field" aria-label="Topic to hide" placeholder="Company, person or topic" maxLength={50} value={t} onChange={(e) => setT(e.target.value)} /><button className="btn" style={{ width: 'auto', padding: '0 16px' }} disabled={!t.trim()}>Hide</button></div>{msg && <p className="quiet" role="status">{msg}</p>}</form>;
}
