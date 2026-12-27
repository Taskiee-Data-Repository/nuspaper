import { NextResponse } from 'next/server';
import { addDevice, removeDevice, sendPush } from '@/lib/push';
import { ownerOrNull } from '@/lib/supabase';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  if (!(await ownerOrNull())) return NextResponse.json({ message: 'Please sign in again.' }, { status: 401 });
  try {
    const b = await req.json();
    if (b.action === 'add') { await addDevice(b.sub, String(b.name ?? 'This device')); return NextResponse.json({ ok: true }); }
    if (b.action === 'remove') { await removeDevice(String(b.endpoint)); return NextResponse.json({ ok: true }); }
    if (b.action === 'test') { const sent = await sendPush({ title: 'Nuspaper can reach you', body: 'This is how your morning briefing will arrive.', url: '/briefing', tag: 'test' }); return NextResponse.json({ ok: sent > 0, sent }); }
  } catch (e) { console.error('Notifications', (e as Error).message); }
  return NextResponse.json({ message: 'That did not work. Please try again.' }, { status: 400 });
}
