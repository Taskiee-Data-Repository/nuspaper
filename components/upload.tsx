'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { editionDates } from '@/app/actions';
import type { Arrangement, Box, PrintArticle, PrintPage, SectionKey } from '@/lib/print';

type Kept = PrintArticle & { image?: string; chart?: string };
type Done = { saved: number; pages: number; skipped: string[]; plain: number; unplaced: number; date: string; note: string };
const NAMES: Record<string, string> = { 'economic-times': 'The Economic Times', mint: 'Mint', 'financial-express': 'Financial Express' };
const SHORT: Record<string, string> = { 'economic-times': 'Economic Times', mint: 'Mint', 'financial-express': 'Financial Express' };
const CHOICES: [string, string][] = [['front', 'Front page'], ['economy', 'Economy'], ['business', 'Business'], ['markets', 'Markets'], ['international', 'International'], ['government', 'Government'], ['technology', 'Technology'], ['consumer', 'Consumer']];
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
/** A chart or table goes near the top of its story at full size, never cropped as a cover. */
const withChart = (a: Kept) => { if (!a.chart) return a.blocks; const at = Math.min(a.blocks.length, a.deck ? 3 : 2); return [...a.blocks.slice(0, at), { t: 'img', s: a.chart, c: 'From the printed page' }, ...a.blocks.slice(at)]; };
class Stopped extends Error {}

/** Adds a newspaper PDF to one paper's section. The PDF itself never leaves this device. */
export function UploadPaper({ paper, name, dates }: { paper: string; name: string; dates: string[] }) {
  const [open, setOpen] = useState(false);
  return <><button className="btn solid small upload" onClick={() => setOpen(true)}><svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 16V5M7 10l5-5 5 5M5 19h14" /></svg>Upload PDF</button>{open && <UploadSheet key={paper} paper={paper} name={name} dates={dates} onClose={() => setOpen(false)} />}</>;
}

export function UploadSheet({ paper: opened, name: openedName, dates: openedDates, initial, onClose }: { paper: string; name: string; dates: string[]; initial?: File; onClose: () => void }) {
  const [paper, setPaper] = useState(opened);
  const [dates, setDates] = useState(openedDates);
  const name = initial ? SHORT[paper] : openedName;
  const box = useRef<HTMLDialogElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [date, setDate] = useState(today());
  const [keep, setKeep] = useState<string[]>(CHOICES.map(([k]) => k));
  const [step, setStep] = useState('');
  const [part, setPart] = useState(0);
  const [found, setFound] = useState(0);
  const [error, setError] = useState('');
  const [warn, setWarn] = useState('');
  const [done, setDone] = useState<Done | null>(null);
  const stop = useRef(false);
  const doc = useRef<any>(null);
  const router = useRouter();
  const busy = !!step;

  useEffect(() => {
    try { const v = JSON.parse(localStorage.getItem(`nuspaper-sections-${paper}`) ?? 'null'); if (Array.isArray(v) && v.length) setKeep(v.filter((k) => CHOICES.some(([c]) => c === k))); } catch { /* first time */ }
  }, [paper]);
  useEffect(() => { box.current?.showModal(); return () => { stop.current = true; doc.current?.destroy?.(); }; }, []);
  useEffect(() => {
    if (!busy) return;
    const ask = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener('beforeunload', ask);
    // Keeps the phone awake while it works.
    let lock: { release: () => Promise<void> } | null = null;
    (navigator as any).wakeLock?.request('screen').then((l: any) => { lock = l; }).catch(() => {});
    return () => { removeEventListener('beforeunload', ask); lock?.release().catch(() => {}); };
  }, [busy]);

  // A shared or dropped file: open it, and look up which editions of that paper exist.
  useEffect(() => { if (initial) choose(initial); // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initial]);
  useEffect(() => { if (initial) editionDates(paper).then(setDates).catch(() => {}); }, [initial, paper]);

  const load = async () => {
    const pdf = await import('pdfjs-dist');
    pdf.GlobalWorkerOptions.workerSrc = '/pdf/pdf.worker.min.mjs';
    return pdf;
  };
  /** Opens the file, then fills in the date printed on it and checks it is the right paper. */
  const choose = async (f: File | undefined) => {
    if (!f) return;
    setFile(null); setError(''); setWarn(''); setStep('Opening the PDF…');
    try {
      const pdf = await load();
      const { readPdfPage } = await import('@/lib/print-read');
      const { editionDate, looksLike, toPage } = await import('@/lib/print');
      doc.current?.destroy?.();
      doc.current = await pdf.getDocument({ data: new Uint8Array(await f.arrayBuffer()), cMapUrl: '/pdf/cmaps/', cMapPacked: true, standardFontDataUrl: '/pdf/standard_fonts/', wasmUrl: '/pdf/wasm/', isEvalSupported: false } as any).promise;
      const pages: PrintPage[] = [];
      for (let n = 1; n <= Math.min(2, doc.current.numPages); n++) pages.push(toPage(await readPdfPage(await doc.current.getPage(n), pdf.OPS as any)));
      const printed = editionDate(pages[0]);
      if (printed && printed <= today()) setDate(printed);
      const like = looksLike(pages);
      if (initial) { if (like) setPaper(like); } else if (like && like !== paper) setWarn(`This looks like ${NAMES[like]}, not ${name}. If that is right, close this and open its own section first.`);
      setFile(f);
    } catch (e) {
      const n = (e as Error).name;
      setError(n === 'PasswordException' ? 'This PDF is locked with a password. Save an unlocked copy and choose that.' : n === 'InvalidPDFException' ? 'This file is not a working PDF.' : 'The PDF could not be opened.');
    } finally { setStep(''); }
  };

  const run = async () => {
    const pdf = await load();
    const P = await import('@/lib/print');
    const { readPdfPage } = await import('@/lib/print-read');
    stop.current = false; setError(''); setDone(null); setFound(0); setPart(0);
    try { localStorage.setItem(`nuspaper-sections-${paper}`, JSON.stringify(keep)); } catch { /* private mode */ }
    const check = () => { if (stop.current) throw new Stopped(); };
    const total = doc.current.numPages as number;
    try {
      const pages: PrintPage[] = [];
      for (let n = 1; n <= total; n++) {
        check(); setStep(`Reading page ${n} of ${total}`); setPart((n / total) * 0.25);
        const page = await doc.current.getPage(n);
        pages.push(P.toPage(await readPdfPage(page, pdf.OPS as any)));
        page.cleanup();
      }
      const readable = pages.filter(P.isReadable);
      if (!readable.length) { setError('This PDF is a set of pictures with no text inside, so the articles cannot be copied from it. Look for a “text” or “e-paper” PDF of the same edition.'); return; }
      const known = P.knownWords(pages);
      const skipped = pages.filter((p) => !P.isReadable(p) || P.isSkipped(p)).map((p) => String(p.n));
      const news = readable.filter((p) => !P.isSkipped(p));
      const all: Kept[] = [];
      let plain = 0, unplaced = 0, note = '', next = 0, fails = 0;
      for (const [i, p] of news.entries()) {
        check(); setStep(`Arranging page ${p.n}`); setPart(0.25 + (i / news.length) * 0.65);
        let a: Arrangement | null = null;
        for (let go = 0; go < 2 && !a && fails < 3; go++) {
          // The free plan allows only a few requests a minute.
          await wait(Math.max(0, next - Date.now())); check(); next = Date.now() + 4300;
          const res = await fetch('/api/print/arrange', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ layout: P.describe(p) }) }).catch(() => null);
          if (res?.ok) { a = await res.json(); fails = 0; } else {
            if (res?.status === 401) throw new Error('Please sign in again, then upload the paper once more.');
            const m = (await res?.json().catch(() => null))?.message ?? 'Gemini could not be reached.';
            note = m; if (/used up|no key/i.test(m)) fails = 3; else if (go === 0) await wait(9000); else fails++;
          }
        }
        if (!a) { a = P.arrangeByLayout(p); plain++; }
        const r = P.compose(p, a, known);
        unplaced += r.unplaced;
        const wanted = r.articles.filter((x) => x.continuedFrom || (p.n === 1 && keep.includes('front')) || (x.section !== 'other' && keep.includes(x.section as SectionKey)));
        if (wanted.some((x) => x.photo || x.graphic)) await crop(p, wanted, paper, date);
        all.push(...wanted);
        setFound(P.joinPages(structuredClone(all)).length);
      }
      const list = (P.joinPages(all) as Kept[]).sort((a, b) => Number(b.page === 1) - Number(a.page === 1) || b.importance - a.importance || Number(!!b.image) - Number(!!a.image) || a.page - b.page);
      if (!list.length) { setError('No articles were found in the sections you chose. Try again with more sections switched on.'); return; }
      let saved = 0;
      for (let n = 0; n < list.length; n += 12) {
        check(); setStep('Saving the articles'); setPart(0.9 + (n / list.length) * 0.1);
        const articles = list.slice(n, n + 12).map((a) => ({ headline: a.headline, deck: a.deck, author: a.author, page: a.page, section: a.section, caption: a.caption, image: a.image, blocks: withChart(a) }));
        const res = await fetch('/api/print/save', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ paper, date, start: n, articles }) });
        const r = await res.json();
        if (!res.ok) throw new Error(r.message);
        saved += r.saved;
      }
      setDone({ saved, pages: news.length, skipped, plain, unplaced, date, note });
      router.refresh();
    } catch (e) { if (!(e instanceof Stopped)) setError((e as Error).message || 'Something went wrong. Please try again.'); } finally { setStep(''); }
  };

  /** Cuts the photos and charts out of the printed page. */
  const crop = async (p: PrintPage, list: Kept[], slug: string, day: string) => {
    const page = await doc.current.getPage(p.n);
    const scale = Math.min(2.2, 2600 / p.w);
    const canvas = document.createElement('canvas');
    const view = page.getViewport({ scale });
    canvas.width = Math.round(view.width); canvas.height = Math.round(view.height);
    try {
      await page.render({ canvas, viewport: view }).promise;
      const send = async (b: Box): Promise<string | undefined> => {
        const w = Math.min(1200, Math.round(b.w * scale)), h = Math.round(w * (b.h / b.w));
        const out = document.createElement('canvas'); out.width = w; out.height = h;
        const ctx = out.getContext('2d')!; ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h);
        ctx.drawImage(canvas, b.x * scale, b.y * scale, b.w * scale, b.h * scale, 0, 0, w, h);
        const blob = await new Promise<Blob | null>((ok) => out.toBlob(ok, 'image/jpeg', 0.82));
        if (!blob) return undefined;
        const res = await fetch(`/api/print/photo?path=${slug}/${day}/${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}.jpg`, { method: 'POST', body: blob });
        return res.ok ? (await res.json()).url : undefined;
      };
      for (const a of list) { if (a.photo) a.image = await send(a.photo).catch(() => undefined); if (a.graphic) a.chart = await send(a.graphic).catch(() => undefined); }
    } catch (e) { console.error('Photos on this page were skipped', e); } finally { canvas.width = canvas.height = 0; page.cleanup(); }
  };

  const toggle = (k: string) => setKeep((v) => (v.includes(k) ? v.filter((x) => x !== k) : [...v, k]));
  const close = () => { if (!busy) box.current?.close(); };
  return (
    <dialog ref={box} className="sheet" aria-labelledby="upload-title" onClose={onClose} onCancel={(e) => { if (busy) e.preventDefault(); }} onClick={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div className="sheet-body">
        <header><h2 id="upload-title">{done ? 'Your paper is ready' : initial ? 'Add this newspaper' : `Add ${name}`}</h2>{!busy && <button className="close" aria-label="Close" onClick={close}><svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg></button>}</header>
        {done ? <>
          <p><strong>{done.saved} complete {done.saved === 1 ? 'article' : 'articles'}</strong> from {done.pages} {done.pages === 1 ? 'page' : 'pages'}.</p>
          {(done.plain > 0 || done.unplaced > 60 || done.skipped.length > 0) && <div className="note-box">
            {done.plain > 0 && <p>{done.plain} {done.plain === 1 ? 'page was' : 'pages were'} arranged without Gemini, so check the order there. {done.note}</p>}
            {done.unplaced > 60 && <p>About {done.unplaced} words could not be matched to a story and were left out.</p>}
            {done.skipped.length > 0 && <p>Skipped {done.skipped.length === 1 ? 'page' : 'pages'} {done.skipped.join(', ')}: advertisements, sport or pictures only.</p>}
          </div>}
          <button className="btn solid full" onClick={() => { box.current?.close(); router.push(`/?paper=${paper}&edition=${done.date}`); }}>Read it</button>
        </> : busy && file ? <>
          <div className="stack" role="status"><strong className="big-step">{step}</strong><div className="bar"><i style={{ width: `${Math.round(part * 100)}%` }} /></div><p className="quiet">{found ? `${found} ${found === 1 ? 'article' : 'articles'} found so far. ` : ''}Keep this page open until it finishes.</p></div>
          <button className="btn full" onClick={() => { stop.current = true; }}>Stop</button>
        </> : <>
          <label className={`drop${file ? ' has' : ''}`} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); choose(e.dataTransfer.files[0]); }}>
            <input type="file" accept="application/pdf,.pdf" disabled={busy} onChange={(e) => choose(e.target.files?.[0])} />
            <strong>{step || file?.name || 'Choose the newspaper PDF'}</strong><span>{file ? 'Choose a different file' : 'Or drop it here'}</span>
          </label>
          {initial && file && <fieldset className="picks"><legend>Newspaper</legend>{Object.entries(SHORT).map(([k, n]) => <button key={k} type="button" className="chip" aria-pressed={paper === k} onClick={() => setPaper(k)}>{n}</button>)}</fieldset>}
          {warn && <p className="note-box" role="alert">{warn}</p>}
          <label className="stacked">Edition date<input className="field" type="date" value={date} max={today()} onChange={(e) => setDate(e.target.value || today())} /></label>
          {dates.includes(date) && <p className="note-box">You already have this edition. It will be replaced, and stories you bookmarked are kept.</p>}
          <fieldset className="picks"><legend>Sections to keep</legend>{CHOICES.map(([k, n]) => <button key={k} type="button" className="chip" aria-pressed={keep.includes(k)} onClick={() => toggle(k)}>{n}</button>)}</fieldset>
          <button className="btn solid full" disabled={!file || !keep.length || busy} onClick={run}>Extract articles</button>
          <p className="quiet">The PDF stays on this device. Gemini sees where each block sits and its first and last words, to put articles in order. It does not rewrite them.</p>
        </>}
        {error && <p className="error" role="alert">{error}</p>}
      </div>
    </dialog>
  );
}
