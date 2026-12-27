'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { bookmark, bookmarkChoices } from '@/app/actions';

type Choice = { id: string; name: string; stories: number };
const FAILED = 'That did not go through. Check your connection and try again.';

/** The bookmark. It always asks which collection the story goes in. */
export function SaveButton({ id, saved, label }: { id: string; saved: boolean; label?: string }) {
  const [on, setOn] = useState(saved);
  const [open, setOpen] = useState(false);
  useEffect(() => setOn(saved), [saved]);
  return (
    <>
      <button className={label ? 'btn small' : 'icon-btn'} aria-pressed={label ? undefined : on} aria-haspopup="dialog" aria-label={label ? undefined : on ? 'Change or remove bookmark' : 'Bookmark'} onClick={() => setOpen(true)}>
        {label ?? <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h12v18l-6-4-6 4z" /></svg>}
      </button>
      {open && <SaveSheet id={id} onClose={() => setOpen(false)} onSaved={setOn} />}
    </>
  );
}

function SaveSheet({ id, onClose, onSaved }: { id: string; onClose: () => void; onSaved: (on: boolean) => void }) {
  const box = useRef<HTMLDialogElement>(null);
  const [data, setData] = useState<{ list: Choice[]; saved: boolean; current: string | null } | null>(null);
  const [making, setMaking] = useState(false);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const router = useRouter();
  useEffect(() => {
    box.current?.showModal();
    let live = true;
    bookmarkChoices(id).then((d) => { if (!live) return; setData(d); setMaking(!d.list.length); }).catch(() => { if (live) setError(FAILED); });
    return () => { live = false; };
  }, [id]);
  const send = async (what: { collection?: string; create?: string; remove?: boolean }, key: string) => {
    if (busy) return;
    setBusy(key); setError('');
    try {
      const r = await bookmark(id, what);
      if (!r.ok) { setError(r.message); setBusy(''); return; }
      onSaved(!what.remove);
      box.current?.close();
      router.refresh();
    } catch { setError(FAILED); setBusy(''); }
  };
  const create = (e: FormEvent) => { e.preventDefault(); if (name.trim()) send({ create: name }, 'new'); };
  return (
    <dialog ref={box} className="sheet" aria-labelledby="sheet-title" onClose={onClose} onClick={(e) => { if (e.target === e.currentTarget) e.currentTarget.close(); }}>
      <div className="sheet-body">
        <header><h2 id="sheet-title">{data?.saved ? 'Move to a collection' : 'Save to a collection'}</h2><button className="close" aria-label="Close" onClick={() => box.current?.close()}><svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg></button></header>
        {!data && !error && <p className="quiet" role="status">Loading your collections…</p>}
        {data && data.list.length > 0 && <ul>{data.list.map((c) => <li key={c.id}><button disabled={!!busy} aria-current={data.current === c.id ? 'true' : undefined} onClick={() => (data.current === c.id ? box.current?.close() : send({ collection: c.id }, c.id))}><span>{c.name}</span><small>{busy === c.id ? 'Saving…' : data.current === c.id ? 'Saved here' : `${c.stories} ${c.stories === 1 ? 'story' : 'stories'}`}</small></button></li>)}</ul>}
        {data && (making
          ? <form onSubmit={create}><label className="stacked">{data.list.length ? 'New collection name' : 'Name your first collection'}<input className="field" value={name} maxLength={60} autoFocus enterKeyHint="done" onChange={(e) => setName(e.target.value)} /></label><button className="btn solid full" disabled={!!busy || !name.trim()}>{busy === 'new' ? 'Saving…' : 'Create and save'}</button></form>
          : <button className="btn full" onClick={() => setMaking(true)}>New collection</button>)}
        {error && <p className="error" role="alert">{error}</p>}
        {data?.saved && <button className="remove" disabled={!!busy} onClick={() => send({ remove: true }, 'remove')}>{busy === 'remove' ? 'Removing…' : 'Remove bookmark'}</button>}
      </div>
    </dialog>
  );
}
