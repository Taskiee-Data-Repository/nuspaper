'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { Step } from '@/lib/edition';

/** A quiet message when one of today's five is read to the end. */
export function EditionStep() {
  const [s, setS] = useState<Step | null>(null);
  useEffect(() => {
    const on = (e: Event) => setS((e as CustomEvent<Step>).detail);
    addEventListener('nuspaper-step', on);
    return () => removeEventListener('nuspaper-step', on);
  }, []);
  useEffect(() => { if (!s) return; const t = setTimeout(() => setS(null), s.done ? 12000 : 8000); return () => clearTimeout(t); }, [s]);
  if (!s) return null;
  return (
    <div className={`step${s.done ? ' done' : ''}`} role="status">
      <span className="step-page" aria-hidden="true">{Array.from({ length: s.total }, (_, i) => <i key={i} className={i < s.read ? 'on' : undefined} />)}</span>
      <span><strong>{s.done ? 'You finished today’s paper' : `${s.read} of ${s.total} read`}</strong>{s.done ? <small>{s.streak > 1 ? `${s.streak} days in a row` : 'Day one of your streak'}</small> : s.next && <Link href={`/story/${s.next.id}`} onClick={() => setS(null)}>Next: {s.next.headline}</Link>}</span>
      <button aria-label="Dismiss" onClick={() => setS(null)}><svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg></button>
    </div>
  );
}
