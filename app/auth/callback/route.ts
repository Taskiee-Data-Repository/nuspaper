import { NextResponse } from 'next/server';
import { userDb } from '@/lib/supabase';

export const dynamic = 'force-dynamic';

/** Google sends you back here. The owner check then happens on the front page, as it does after a password. */
export async function GET(req: Request) {
  const code = new URL(req.url).searchParams.get('code');
  const ok = !!code && !(await (await userDb()).auth.exchangeCodeForSession(code)).error;
  return new NextResponse(null, { status: 303, headers: { Location: ok ? '/' : '/login?google=failed' } });
}
