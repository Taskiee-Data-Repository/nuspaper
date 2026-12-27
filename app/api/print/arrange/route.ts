import { NextResponse } from 'next/server';
import { AiError } from '@/lib/ai';
import { arrangePage } from '@/lib/print-server';
import { ownerOrNull } from '@/lib/supabase';

export const maxDuration = 120;
export const dynamic = 'force-dynamic';

/** Gemini sorts one page's numbered blocks into articles. */
export async function POST(req: Request) {
  if (!(await ownerOrNull())) return NextResponse.json({ message: 'Please sign in again.' }, { status: 401 });
  const { layout } = (await req.json().catch(() => ({}))) as { layout?: string };
  if (typeof layout !== 'string' || layout.length < 40 || layout.length > 40000) return NextResponse.json({ message: 'That page could not be read.' }, { status: 400 });
  try { return NextResponse.json(await arrangePage(layout)); } catch (e) {
    return NextResponse.json({ message: e instanceof AiError ? e.message : 'The page could not be arranged.' }, { status: 503 });
  }
}
