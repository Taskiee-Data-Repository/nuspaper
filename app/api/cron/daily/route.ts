import { after, NextResponse } from 'next/server';
import { weeklyBackup } from '@/lib/backup';
import { collectNews } from '@/lib/collect';
import { cronAllowed } from '@/lib/cron';
import { lastCollect } from '@/lib/data';
import { clock } from '@/lib/format';
import { prepareNews } from '@/lib/prepare';
import { morningNotice, sendPush } from '@/lib/push';

export const maxDuration = 300;
export const dynamic = 'force-dynamic';

/** Vercel calls this once a day. It notices if the half-hourly schedule in Supabase has stopped, and keeps the weekly backup. */
export async function GET(req: Request) {
  if (!cronAllowed(req)) return NextResponse.json({ error: 'Not allowed' }, { status: 401 });
  const last = await lastCollect();
  const stopped = !last || Date.now() - Date.parse(last.at) > 3 * 3600e3;
  let backup = false;
  try { backup = await weeklyBackup(); } catch (e) { console.error('Backup failed', e); }
  if (stopped) after(async () => {
    try { await collectNews(); await prepareNews(150000); } catch (e) { console.error('Daily collection failed', e); }
    if (last) await sendPush({ title: 'Your news schedule has stopped', body: `The last update was at ${clock(last.at)}. Nuspaper has collected the news once now. Check the schedule in Supabase.`, url: '/usage#health', tag: 'health' });
    await morningNotice();
  });
  return NextResponse.json({ stopped, backup });
}
