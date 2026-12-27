import { saveLimits, setFeedActive } from '@/app/actions';
import { CollectButton } from '@/components/client';
import { BackLink } from '@/components/ui';
import { pacificDayStart, usageToday } from '@/lib/ai';
import { lastCollect } from '@/lib/data';
import { clock, plural, when } from '@/lib/format';
import { must, requireOwner } from '@/lib/supabase';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;
export const metadata = { title: 'AI usage and feeds' };

export default async function Usage() {
  const db = await requireOwner();
  const since = new Date(Math.min(pacificDayStart().getTime(), Date.now() - 24 * 3600e3)).toISOString();
  const [u, logR, srcR] = await Promise.all([usageToday(), db.from('ai_usage').select('at,provider,purpose,ok,counted,error').gte('at', since).order('at', { ascending: false }).limit(1000), db.from('sources').select('*').not('url', 'like', 'print:%').order('kind').order('publisher').order('section')]);
  const last = await lastCollect();
  const log = must(logR) as any[], sources = must(srcR) as any[];
  const today = (tier: string[]) => {
    const n = new Map<string, number>();
    for (const l of log) if (l.provider === 'gemini' && l.counted && tier.includes(l.purpose) && Date.parse(l.at) >= pacificDayStart().getTime()) n.set(l.purpose, (n.get(l.purpose) ?? 0) + 1);
    return n.size ? [...n].map(([k, v]) => `${v} ${k.toLowerCase()}`).join(', ') : 'Nothing used yet today';
  };
  const Meter = ({ name, left, total, text }: { name: string; left: number; total: number; text: string }) => (
    <section className="stack" style={{ gap: 6 }}><div className="row" style={{ border: 0, minHeight: 0, padding: 0, justifyContent: 'space-between' }}><h2 className="section-title" style={{ margin: 0 }}>{name}</h2><span><span className="big">{left}</span> of {total} left</span></div>
      <div className="bar" role="img" aria-label={`${left} of ${total} left`}><i style={{ width: `${total ? (left / total) * 100 : 0}%` }} /></div><p className="quiet">{text}</p></section>
  );
  const trouble = log.find((l) => !l.ok);
  const silent = (s: any) => s.active && !s.followed_only && s.last_ok && s.last_new_item && Date.now() - Date.parse(s.last_new_item) > 36 * 3600e3;
  return (
    <main className="page">
      <header className="top" style={{ justifyContent: 'flex-start', gap: 4, padding: '10px 0 8px' }}><BackLink href="/settings" /><h1 className="title" style={{ fontSize: '1.4rem' }}>AI allowance</h1></header>
      <div className="stack wide">
        <p className="serif">Gemini’s free allowance resets at {clock(u.resetsAt)}. If it runs out or fails, Groq takes over. News, search, saved analyses and notes keep working either way.</p>
        <Meter name="Deep reads" left={u.deep.left} total={u.limits.deep} text={today(['Story analysis', 'Deep answer'])} />
        <Meter name="Quick tasks" left={u.light.left} total={u.limits.light} text={today(['Accuracy check', 'Quick answer', 'Sorting'])} />
        <Meter name="Groq backup" left={u.groq.deepLeft} total={u.limits.groq} text={u.groq.used ? `${plural(u.groq.used, 'request')} in the last 24 hours` : 'Not needed in the last 24 hours'} />
        {trouble && <p className="note-box"><strong>Last AI problem, {when(trouble.at)}</strong>{trouble.provider === 'gemini' ? 'Gemini' : 'Groq'}: {trouble.error}</p>}
        <details className="block"><summary>Change the daily limits</summary><form action={saveLimits} className="stack"><p className="quiet">Free limits change. Copy your real numbers from Google AI Studio and the Groq console. Nuspaper stops just short of them.</p>
          <label className="stacked">Deep reads (Gemini Flash)<input className="field" name="deep" type="number" min={0} defaultValue={u.limits.deep} /></label><label className="stacked">Quick tasks (Gemini Flash-Lite)<input className="field" name="light" type="number" min={0} defaultValue={u.limits.light} /></label><label className="stacked">Groq requests per model<input className="field" name="groq" type="number" min={0} defaultValue={u.limits.groq} /></label><button className="btn solid small">Save limits</button></form></details>
        <section id="health"><h2 className="section-title">Automatic updates</h2><p className="quiet">{last ? <>Last collection: {when(last.at).toLowerCase()}. {Date.now() - Date.parse(last.at) > 2 * 3600e3 ? 'The half-hourly schedule in Supabase seems to have stopped. Open its SQL Editor and run 02_schedule.sql again with your site address and CRON_SECRET. Until then, a daily check from Vercel still collects the news once a day.' : 'The schedule is working. A second check runs once a day from Vercel and tells you if it stops.'}</> : 'No news has been collected yet.'}</p></section>
        <section id="feeds"><h2 className="section-title">News feeds</h2><CollectButton />
          <div style={{ marginTop: 12 }}>{sources.map((s) => (
            <div key={s.id} className="row"><span className="grow"><strong>{s.publisher}: {s.section}</strong><span className={s.fail_count ? 'error' : 'quiet'}>{!s.active ? 'Switched off' : s.fail_count ? `${s.last_error}. Failed ${plural(s.fail_count, 'time')}` : !s.last_ok ? 'Not read yet' : silent(s) ? `Working, but nothing new since ${when(s.last_new_item)}` : `Read ${when(s.last_ok)}`}</span><span className="quiet">{s.terms}{s.followed_only ? '. Only names you follow' : ''}</span></span>
              <form action={setFeedActive}><input type="hidden" name="id" value={s.id} /><input type="hidden" name="active" value={s.active ? '0' : '1'} /><button className="btn small" aria-label={`${s.active ? 'Switch off' : 'Switch on'} ${s.publisher} ${s.section}`}>{s.active ? 'Switch off' : 'Switch on'}</button></form></div>
          ))}</div></section>
      </div>
    </main>
  );
}
