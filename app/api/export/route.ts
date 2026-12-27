import { makeBackup, openBackup } from '@/lib/backup';
import { istDate } from '@/lib/due';
import { requireOwner } from '@/lib/supabase';

export const dynamic = 'force-dynamic';

/** Downloads everything that is yours, or one of the weekly copies. */
export async function GET(req: Request) {
  await requireOwner();
  const name = new URL(req.url).searchParams.get('saved');
  const file = name ? await openBackup(name) : await makeBackup();
  if (!file) return new Response('That backup no longer exists', { status: 404 });
  return new Response(file, { headers: { 'Content-Type': 'application/json', 'Content-Disposition': `attachment; filename="${name ?? `nuspaper-backup-${istDate()}.json`}"`, 'Cache-Control': 'no-store' } });
}
