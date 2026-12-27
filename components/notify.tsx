'use client';

import { useEffect, useState } from 'react';
import { saveNotify } from '@/app/actions';

const bytes = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const post = (b: unknown) => fetch('/api/push', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) });
const deviceName = () => { const u = navigator.userAgent; const kind = /iPad/.test(u) || (/Macintosh/.test(u) && navigator.maxTouchPoints > 1) ? 'iPad' : /iPhone/.test(u) ? 'iPhone' : /Android/.test(u) ? 'Android' : /Mac/.test(u) ? 'Mac' : /Windows/.test(u) ? 'Windows' : 'Computer'; return `${kind}, ${/Edg\//.test(u) ? 'Edge' : /Firefox/.test(u) ? 'Firefox' : /Chrome|CriOS/.test(u) ? 'Chrome' : 'Safari'}`; };

export function NotifySettings({ publicKey, on, time, devices }: { publicKey: string | null; on: boolean; time: string; devices: number }) {
  const [here, setHere] = useState<boolean | null>(null);
  const [at, setAt] = useState(time);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [apple, setApple] = useState(false);
  useEffect(() => {
    const ios = /iPhone|iPad/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
    if (!('PushManager' in window) || !('serviceWorker' in navigator)) { setApple(ios); setHere(null); return; }
    navigator.serviceWorker.ready.then((r) => r.pushManager.getSubscription()).then((s) => setHere(!!s && on)).catch(() => setHere(false));
  }, [on]);
  const turnOn = async () => {
    if ((await Notification.requestPermission()) !== 'granted') throw new Error('Notifications are blocked. Allow them for this site in your browser or phone settings.');
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    const key = bytes(publicKey!);
    // A new CRON_SECRET means a new key, so an old sign-up has to be replaced.
    if (sub && btoa(String.fromCharCode(...new Uint8Array(sub.options.applicationServerKey ?? new ArrayBuffer(0)))) !== btoa(String.fromCharCode(...key))) { await sub.unsubscribe(); sub = null; }
    sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
    const r = await post({ action: 'add', sub: sub.toJSON(), name: deviceName() });
    if (!r.ok) throw new Error((await r.json()).message);
    await saveNotify(true, at);
  };
  const turnOff = async () => {
    const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
    if (sub) { await post({ action: 'remove', endpoint: sub.endpoint }); await sub.unsubscribe(); }
  };
  const run = async (f: () => Promise<unknown>, done: string) => { setBusy(true); setMsg(''); try { await f(); setMsg(done); } catch (e) { setMsg((e as Error).message || 'That did not work. Please try again.'); } finally { setBusy(false); } };
  if (!publicKey) return <p className="quiet">Add CRON_SECRET in Vercel to use notifications.</p>;
  if (here === null) return <p className="quiet">{apple ? 'On an iPhone or iPad, first add Nuspaper to your Home Screen: open the Share menu in Safari and choose Add to Home Screen. Then open it from there and come back to this page.' : 'This browser does not support notifications.'}</p>;
  return (
    <div className="stack">
      <label className="switch"><input type="checkbox" role="switch" checked={here} disabled={busy} onChange={(e) => { const want = e.target.checked; run(async () => { if (want) await turnOn(); else await turnOff(); setHere(want); }, want ? 'This device will get your morning briefing.' : 'Turned off on this device.'); }} /><span>Morning briefing on this device</span></label>
      {here && <><label className="stacked" style={{ maxWidth: 220 }}>Send it at<input className="field" type="time" value={at} onChange={(e) => { const v = e.target.value; setAt(v); if (v) run(() => saveNotify(true, v), 'Time saved.'); }} /></label>
        <p className="quiet">It arrives with the first news collection after this time, so up to 30 minutes later. {devices > 1 ? `${devices} devices are signed up.` : ''}</p>
        <div><button className="btn small" disabled={busy} onClick={() => run(async () => { const r = await (await post({ action: 'test' })).json(); if (!r.ok) throw new Error('The test could not be delivered. Turn this off and on again.'); }, 'Sent. It should appear in a few seconds.')}>Send a test</button></div></>}
      {msg && <p className="quiet" role="status">{msg}</p>}
    </div>
  );
}
