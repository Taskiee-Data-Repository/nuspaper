import { readPhoto } from '@/lib/print-server';
import { ownerOrNull } from '@/lib/supabase';

export const dynamic = 'force-dynamic';

/** Photos from your uploaded papers. Only you can open them. */
export async function GET(_: Request, { params }: { params: Promise<{ path: string[] }> }) {
  if (!(await ownerOrNull())) return new Response('Not allowed', { status: 401 });
  const photo = await readPhoto((await params).path.join('/'));
  return photo ? new Response(photo, { headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=2592000, immutable' } }) : new Response('Not found', { status: 404 });
}
