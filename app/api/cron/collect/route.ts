import { timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { collectNews } from '@/lib/collect';
import { missingEnv } from '@/lib/supabase';

export const maxDuration = 300;
export const dynamic = 'force-dynamic';

function allowed(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 16) return false;
  const a = Buffer.from(req.headers.get('authorization') ?? ''), b = Buffer.from(`Bearer ${secret}`);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(req: Request) {
  if (!allowed(req)) return NextResponse.json({ error: 'Not allowed' }, { status: 401 });
  if (missingEnv().length) return NextResponse.json({ error: `Missing in Vercel: ${missingEnv().join(', ')}` }, { status: 500 });
  try { return NextResponse.json(await collectNews()); } catch (e) {
    console.error('Collection failed', e);
    return NextResponse.json({ error: 'Collection failed. See the Vercel log.' }, { status: 500 });
  }
}
