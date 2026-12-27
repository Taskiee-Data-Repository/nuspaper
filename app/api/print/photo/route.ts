import { NextResponse } from 'next/server';
import { savePhoto } from '@/lib/print-server';
import { ownerOrNull } from '@/lib/supabase';

export const maxDuration = 60;
export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  if (!(await ownerOrNull())) return NextResponse.json({ message: 'Please sign in again.' }, { status: 401 });
  try { return NextResponse.json({ url: await savePhoto(new URL(req.url).searchParams.get('path') ?? '', new Uint8Array(await req.arrayBuffer())) }); } catch (e) {
    console.error('Photo not saved', (e as Error).message);
    return NextResponse.json({ message: 'The photo could not be saved.' }, { status: 400 });
  }
}
