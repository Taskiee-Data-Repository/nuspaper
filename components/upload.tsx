'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { editionDates } from '@/app/actions';
import type { Arrangement, Box, PrintArticle, PrintPage, SectionKey } from '@/lib/print';

type Kept = PrintArticle & { image?: string; chart?: string };
type Done = { saved: number; pages: number; skipped: string[]; plain: number; unplaced: number; date: string; note: string };
type Notice = 'scrambled' | 'picture' | null;
const NAMES: Record<string, string> = { 'economic-times': 'The Economic Times', mint: 'Mint', 'financial-express': 'Financial Express' };
const SHORT: Record<string, string> = { 'economic-times': 'Economic Times', mint: 'Mint', 'financial-express': 'Financial Express' };
const CHOICES: [string, string][] = [['front', 'Front page'], ['economy', 'Economy'], ['business', 'Business'], ['markets', 'Markets'], ['international', 'International'], ['government', 'Government'], ['technology', 'Technology'], ['consumer', 'Consumer']];
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
/** A chart or table goes near the top of its story at full size, never cropped as a cover. */
const withChart = (a: Kept) => { if (!a.chart) return a.blocks; const at = Math.min(a.blocks.length, a.deck ? 3 : 2); return [...a.blocks.slice(0, at), { t: 'img', s: a.chart, c: 'From the printed page' }, ...a.blocks.slice(at)]; };
/** Many files carry their date in the name: "Delhi-December-27-2026.pdf" or "mumbai-2026-12-27.pdf". */
const dateInName = (f: string) => { const a = f.match(/(20\d\d)[-_ ](\d\d)[-_ ](\d\d)(?!\d)/); if (a) return `${a[1]}-${a[2]}-${a[3]}`; const b = f.match(/([A-Za-z]{3,9})[-_ ](\d{1,2})[-_ ](20\d\d)/), m = b ? 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ').indexOf(b[1].slice(0, 3).toLowerCase()) : -1; return b && m >= 0 ? `${b[3]}-${String(m + 1).padStart(2, '0')}-${b[2].padStart(2, '0')}` : null; };
const about = (ms: number) => { const m = Math.round(ms / 60000); return m < 1 ? 'less than a minute left' : `about ${m} ${m === 1 ? 'minute' : 'minutes'} left`; };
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
  const [slow, setSlow] = useState<Notice>(null);
  const [done, setDone] = useState<Done | null>(null);
  const stop = useRef(false);
  const turn = useRef(0);
  const doc = useRef<any>(null);
  const reader = useRef<import('@/lib/print-scan').PageReader | null>(null);
  const router = useRouter();
  const busy = !!step;

  useEffect(() => {
    try { const v = JSON.parse(localStorage.getItem(`nuspaper-sections-${paper}`) ?? 'null'); if (Array.isArray(v) && v.length) setKeep(v.filter((k) => CHOICES.some(([c]) => c === k))); } catch { /* first time */ }
  }, [paper]);
  useEffect(() => { box.current?.showModal(); return () => { stop.current = true; reader.current?.close(); doc.current?.destroy?.(); }; }, []);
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
    setFile(null); setError(''); setWarn(''); setSlow(null); setStep('Opening the PDF…');
    try {
      const pdf = await load();
      const { readPdfPage } = await import('@/lib/print-read');
      const { editionDate, isReadable, looksLike, toPage } = await import('@/lib/print');
      doc.current?.destroy?.();
      doc.current = await pdf.getDocument({ data: new Uint8Array(await f.arrayBuffer()), cMapUrl: '/pdf/cmaps/', cMapPacked: true, standardFontDataUrl: '/pdf/standard_fonts/', wasmUrl: '/pdf/wasm/', isEvalSupported: false, fontExtraProperties: true } as any).promise;
      const pages: PrintPage[] = [];
      // The first pages can be full-page advertisements.
      for (let n = 1; n <= Math.min(6, doc.current.numPages) && (n <= 2 || !pages.some(isReadable)); n++) pages.push(toPage(await readPdfPage(await doc.current.getPage(n), pdf.OPS as any)));
      if (!pages.some(isReadable)) {
        // The letters cannot be copied. Read just the top of one page now, for the date and the name of the paper.
        const S = await import('@/lib/print-scan'), O = await import('@/lib/print-ocr');
        let at = 1;
        for (let n = 1; n <= Math.min(6, doc.current.numPages); n++) if (O.isScrambled(await O.readGlyphs(await doc.current.getPage(n), pdf.OPS as any))) { at = n; break; }
        setStep('Finding the date and the paper…');
        reader.current ??= new S.PageReader();
        try {
          const top = await reader.current.read(await doc.current.getPage(at), pdf.OPS as any, 0, 0.22);
          setSlow(top.kind);
          pages.splice(0, pages.length, ...S.finish([top]));
        } catch (e) { console.error('The top of the page was not read', e); setSlow('picture'); }
      }
      const printed = pages.map(editionDate).find(Boolean) ?? dateInName(f.name);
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
    const mine = ++turn.current;
    const check = () => { if (stop.current || mine !== turn.current) throw new Stopped(); };
    const total = doc.current.numPages as number;
    try {
      const pages: PrintPage[] = [];
      const O = await import('@/lib/print-ocr');
      const pictures: number[] = [], scrambled: number[] = [];
      for (let n = 1; n <= total; n++) {
        check(); setStep(`Opening page ${n} of ${total}`); setPart((n / total) * 0.1);
        const page = await doc.current.getPage(n), p = P.toPage(await readPdfPage(page, pdf.OPS as any));
        pages.push(p);
        if (!P.isReadable(p)) (O.isScrambled(await O.readGlyphs(page, pdf.OPS as any)) ? scrambled : pictures).push(n);
        page.cleanup();
      }
      // In a paper that has text, a page without any is a full-page advertisement.
      const slowly = pictures.length > total / 2 && !scrambled.length ? [...scrambled, ...pictures].sort((a, b) => a - b) : scrambled;
      const seenByEye = slowly.length > 0;
      if (seenByEye) {
        const S = await import('@/lib/print-scan');
        reader.current ??= new S.PageReader();
        const use = reader.current, many = S.readersFor(slowly.length), began = Date.now(), scans: import('@/lib/print-scan').Scan[] = [], queue = [...slowly];
        let failed = 0;
        const tell = () => { const n = scans.length + failed; setStep(`Reading the print: ${n} of ${slowly.length} pages done${n ? `, ${about(((Date.now() - began) / n) * (slowly.length - n))}` : ''}`); setPart(0.1 + (n / slowly.length) * 0.5); };
        tell();
        await Promise.all(Array.from({ length: many }, async (_, w) => {
          for (let n = queue.shift(); n !== undefined; n = queue.shift()) {
            check();
            try { scans.push(await use.read(await doc.current.getPage(n), pdf.OPS as any, w)); } catch (e) { check(); console.error(`Page ${n} was not read`, e); failed++; }
            check(); tell();
          }
        }));
        await use.close(); reader.current = null;
        for (const p of S.finish(scans)) pages[p.n - 1] = p;
      }
      const base = seenByEye ? 0.6 : 0.25;
      const readable = pages.filter(P.isReadable);
      if (!readable.length) { setError('No news text could be read in this PDF. The pages may be too blurred, or not in English.'); return; }
      const known = P.knownWords(pages);
      const skipped = pages.filter((p) => !P.isReadable(p) || P.isSkipped(p)).map((p) => String(p.n));
      const news = readable.filter((p) => !P.isSkipped(p));
      const all: Kept[] = [];
      const printed = new Map<number, string>();
      let plain = 0, unplaced = 0, note = '', next = 0, fails = 0;
      for (const [i, p] of news.entries()) {
        check(); setStep(`Arranging page ${p.n}`); setPart(base + (i / news.length) * (0.9 - base));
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
        if (wanted.length && (p.seen || wanted.some((x) => x.photo || x.graphic))) { const whole = await crop(p, wanted, paper, date); if (whole) printed.set(p.n, whole); }
        all.push(...wanted);
        setFound(P.joinPages(structuredClone(all)).length);
      }
      const list = (P.joinPages(all) as Kept[]).sort((a, b) => Number(b.page === 1) - Number(a.page === 1) || b.importance - a.importance || Number(!!b.image) - Number(!!a.image) || a.page - b.page);
      if (!list.length) { setError('No articles were found in the sections you chose. Try again with more sections switched on.'); return; }
      let saved = 0;
      for (let n = 0; n < list.length; n += 12) {
        check(); setStep('Saving the articles'); setPart(0.9 + (n / list.length) * 0.1);
        const articles = list.slice(n, n + 12).map((a) => ({ headline: a.headline, deck: a.deck, author: a.author, page: a.page, section: a.section, caption: a.caption, image: a.image, blocks: [...withChart(a), ...[a.page, a.also].flatMap((n) => (n && printed.has(n) ? [{ t: 'img', s: printed.get(n)!, c: `Printed page ${n}` }] : []))] }));
        const res = await fetch('/api/print/save', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ paper, date, start: n, articles }) });
        const r = await res.json();
        if (!res.ok) throw new Error(r.message);
        saved += r.saved;
      }
      setDone({ saved, pages: news.length, skipped, plain, unplaced, date, note });
      router.refresh();
    } catch (e) { if (mine === turn.current) { reader.current?.close(); reader.current = null; if (!(e instanceof Stopped) && !stop.current) setError((e as Error).message || 'Something went wrong. Please try again.'); } } finally { if (mine === turn.current) setStep(''); }
  };

  /** Cuts the photos and charts out of the printed page. */
  const crop = async (p: PrintPage, list: Kept[], slug: string, day: string): Promise<string | undefined> => {
    const page = await doc.current.getPage(p.n);
    const scale = Math.min(2.2, 2600 / p.w);
    const canvas = document.createElement('canvas');
    const view = page.getViewport({ scale });
    canvas.width = Math.round(view.width); canvas.height = Math.round(view.height);
    try {
      await page.render({ canvas, viewport: view }).promise;
      const send = async (b: Box, most = 1200, quality = 0.82): Promise<string | undefined> => {
        const w = Math.min(most, Math.round(b.w * scale)), h = Math.round(w * (b.h / b.w));
        const out = document.createElement('canvas'); out.width = w; out.height = h;
        const ctx = out.getContext('2d')!; ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h);
        ctx.drawImage(canvas, b.x * scale, b.y * scale, b.w * scale, b.h * scale, 0, 0, w, h);
        const blob = await new Promise<Blob | null>((ok) => out.toBlob(ok, 'image/jpeg', quality));
        if (!blob) return undefined;
        const res = await fetch(`/api/print/photo?path=${slug}/${day}/${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}.jpg`, { method: 'POST', body: blob });
        return res.ok ? (await res.json()).url : undefined;
      };
      for (const a of list) { if (a.photo) a.image = await send(a.photo).catch(() => undefined); if (a.graphic) a.chart = await send(a.graphic).catch(() => undefined); }
      // Pages read from a picture can hold a wrong letter, so the page itself is kept to check against.
      if (p.seen) return await send({ x: 0, y: 0, w: p.w, h: p.h }, 1500, 0.6).catch(() => undefined);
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
          <button className="btn full" onClick={() => { stop.current = true; reader.current?.close(); reader.current = null; setStep(''); }}>Stop</button>
        </> : <>
          <label className={`drop${file ? ' has' : ''}`} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); choose(e.dataTransfer.files[0]); }}>
            <input type="file" accept="application/pdf,.pdf" disabled={busy} onChange={(e) => choose(e.target.files?.[0])} />
            <strong>{step || file?.name || 'Choose the newspaper PDF'}</strong><span>{file ? 'Choose a different file' : 'Or drop it here'}</span>
          </label>
          {initial && file && <fieldset className="picks"><legend>Newspaper</legend>{Object.entries(SHORT).map(([k, n]) => <button key={k} type="button" className="chip" aria-pressed={paper === k} onClick={() => setPaper(k)}>{n}</button>)}</fieldset>}
          {slow && <p className="note-box">{slow === 'scrambled' ? 'The letters in this PDF are scrambled, so they cannot be copied directly.' : 'The pages in this PDF are pictures.'} Nuspaper will read them on this device, which takes a few minutes. A laptop is quickest. No Gemini use is needed for the reading.</p>}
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
