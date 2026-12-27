import { NextResponse } from 'next/server';
import { saveEdition } from '@/lib/print-server';
import { ownerOrNull } from '@/lib/supabase';

export const maxDuration = 120;
export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  if (!(await ownerOrNull())) return NextResponse.json({ message: 'Please sign in again.' }, { status: 401 });
  try {
    const b = (await req.json()) as { paper: string; date: string; start: number; articles: Record<string, unknown>[] };
    return NextResponse.json(await saveEdition(b.paper, b.date, b.articles, Math.max(0, Number(b.start) || 0)));
  } catch (e) {
    console.error('Edition not saved', e);
    return NextResponse.json({ message: 'The articles could not be saved. Please try again.' }, { status: 500 });
  }
}
