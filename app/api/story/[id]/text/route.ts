import { NextResponse } from 'next/server';
import { storyReports } from '@/lib/data';
import { adminDb, ownerOrNull } from '@/lib/supabase';

export const dynamic = 'force-dynamic';

/** The publisher's words of one story, for the listening queue. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await ownerOrNull())) return NextResponse.json({ message: 'Please sign in again.' }, { status: 401 });
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ text: [] }, { status: 404 });
  const r = (await storyReports(adminDb(), id)).sort((a, b) => b.words - a.words)[0];
  if (!r) return NextResponse.json({ text: [] }, { status: 404 });
  return NextResponse.json({ text: [`${r.headline}. From ${r.publisher}.`, ...(r.complete ? r.blocks.flatMap((b) => ('x' in b ? [b.x] : [])) : [r.body])] });
}
