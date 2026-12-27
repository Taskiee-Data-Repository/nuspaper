import { NextResponse } from 'next/server';
import { compareStory, explainStory } from '@/lib/prepare';
import { ownerOrNull } from '@/lib/supabase';

export const maxDuration = 120;
export const dynamic = 'force-dynamic';
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** Writes Nuspaper's version, or with ?compare=<version id> checks its wording against the publisher. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await ownerOrNull())) return NextResponse.json({ ok: false, message: 'Please sign in again.' }, { status: 401 });
  const { id } = await params;
  const version = new URL(req.url).searchParams.get('compare');
  if (!UUID.test(id) || (version && !UUID.test(version))) return NextResponse.json({ ok: false, message: 'That story could not be found.' }, { status: 404 });
  return NextResponse.json(version ? await compareStory(version) : await explainStory(id));
}
