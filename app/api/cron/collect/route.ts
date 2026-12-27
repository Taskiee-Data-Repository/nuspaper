import { after, NextResponse } from 'next/server';
import { collectNews } from '@/lib/collect';
import { cronAllowed } from '@/lib/cron';
import { prepareNews } from '@/lib/prepare';
import { morningNotice } from '@/lib/push';
import { missingEnv } from '@/lib/supabase';

export const maxDuration = 300;
export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  if (!cronAllowed(req)) return NextResponse.json({ error: 'Not allowed' }, { status: 401 });
  if (missingEnv().length) return NextResponse.json({ error: `Missing in Vercel: ${missingEnv().join(', ')}` }, { status: 500 });
  const started = Date.now();
  try {
    const result = await collectNews();
    // Answers the schedule first, then reads full articles and writes the top stories with the time left.
    after(async () => { try { console.log('Prepared', await prepareNews(Math.min(210000, 270000 - (Date.now() - started)))); } catch (e) { console.error('Preparing failed', e); } try { await morningNotice(); } catch (e) { console.error('Morning notice failed', e); } });
    return NextResponse.json(result);
  } catch (e) {
    console.error('Collection failed', e);
    return NextResponse.json({ error: 'Collection failed. See the Vercel log.' }, { status: 500 });
  }
}
