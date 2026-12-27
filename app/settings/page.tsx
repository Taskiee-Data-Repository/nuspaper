import Link from 'next/link';
import { signOut, unmute } from '@/app/actions';
import { MuteForm, ReadingSettings } from '@/components/settings';
import { NotifySettings } from '@/components/notify';
import { OfflineSettings } from '@/components/offline';
import { KeyList } from '@/components/shell';
import { Page } from '@/components/ui';
import { listBackups } from '@/lib/backup';
import { getPrefs } from '@/lib/prefs';
import { listDevices, pushKey } from '@/lib/push';
import { requireOwner } from '@/lib/supabase';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Settings' };
export default async function Settings() {
  await requireOwner();
  const [prefs, devices, backups] = await Promise.all([getPrefs(), listDevices(), listBackups().catch(() => [])]);
  return (
    <Page title="Settings" sub="Reading choices are kept on each device">
      <div className="settings">
        <section><h2>Reading</h2><ReadingSettings /></section>
        <section><h2>Morning notification</h2><NotifySettings publicKey={pushKey()} on={prefs.notify.on} time={prefs.notify.time} devices={devices.length} /></section>
        <section><h2>Offline reading</h2><OfflineSettings /></section>
        <section><h2>Hidden topics</h2>
          <p className="quiet">Stories that mention these stay off your pages and briefing. Search still finds them.</p>
          {prefs.mutes.length > 0 && <div className="chips">{prefs.mutes.map((m) => <form key={m} action={unmute}><input type="hidden" name="term" value={m} /><button className="chip" aria-label={`Show stories about ${m} again`}>{m}<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" aria-hidden="true"><path d="M5 5l14 14M19 5 5 19" /></svg></button></form>)}</div>}
          <MuteForm />
        </section>
        <section className="only-keys"><h2>Keyboard shortcuts</h2><KeyList /></section>
        <section><h2>Your data</h2>
          <p className="quiet">A copy of your notes, saved stories and settings is made every week in your own Supabase storage, and the latest five are kept. Download one now and then too, so you have a copy somewhere else.</p>
          <div className="chips"><a className="btn small" href="/api/export" download>Download a backup</a>{backups.slice(0, 5).map((b) => <a key={b} className="chip" href={`/api/export?saved=${b}`} download>{b.slice(9, 19)}</a>)}</div>
        </section>
        <section><h2>App</h2><div className="chips"><Link className="btn small" href="/usage">AI usage and news feeds</Link><form action={signOut}><button className="btn small">Sign out</button></form></div></section>
      </div>
    </Page>
  );
}
