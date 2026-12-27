import { NextResponse } from 'next/server';
import { prepareNews } from '@/lib/prepare';
import { ownerOrNull } from '@/lib/supabase';

export const maxDuration = 120;
export const dynamic = 'force-dynamic';

/** Reads the next batch of full articles. The Home page calls it until none are left. */
export async function POST() {
  if (!(await ownerOrNull())) return NextResponse.json({ error: 'Sign in again' }, { status: 401 });
  try { return NextResponse.json(await prepareNews(50000, 2)); } catch (e) {
    console.error('Preparing failed', e);
    return NextResponse.json({ error: 'The articles could not be prepared. Please try again.' }, { status: 500 });
  }
}
