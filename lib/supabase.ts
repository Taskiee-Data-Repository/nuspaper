import 'server-only';
import { cache } from 'react';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { createServerClient } from '@supabase/ssr';
import { createClient } from '@supabase/supabase-js';
import { supabaseUrl } from './env';

export const env = {
  url: supabaseUrl(process.env.NEXT_PUBLIC_SUPABASE_URL) ?? '',
  publishable: (process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '').trim(),
  secret: (process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY ?? '').trim(),
};
export const missingEnv = () =>
  [!env.url && (process.env.NEXT_PUBLIC_SUPABASE_URL ? 'NEXT_PUBLIC_SUPABASE_URL (it should look like https://yourprojectid.supabase.co)' : 'NEXT_PUBLIC_SUPABASE_URL'), !env.publishable && 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', !env.secret && 'SUPABASE_SECRET_KEY'].filter(Boolean) as string[];

/** Reads as the signed-in person, so the database rules apply. */
export const userDb = cache(async () => {
  const jar = await cookies();
  return createServerClient(env.url, env.publishable, {
    cookies: {
      getAll: () => jar.getAll(),
      setAll: (list) => { try { for (const c of list) jar.set(c.name, c.value, c.options); } catch { /* pages cannot set cookies; proxy.ts does */ } },
    },
  });
});

/** Full access. Only call after requireOwner(), or from the protected collector. */
export const adminDb = cache(() => createClient(env.url, env.secret, { auth: { persistSession: false, autoRefreshToken: false } }));

export const requireOwner = cache(async () => {
  if (missingEnv().length) redirect('/login');
  const db = await userDb();
  const { data } = await db.auth.getClaims();
  if (!data?.claims) redirect('/login');
  const { data: owner, error } = await db.rpc('is_owner');
  if (error) throw new Error(`Database check failed: ${error.message}`);
  if (!owner) redirect('/login?denied=1');
  const { data: version } = await db.rpc('app_version');
  if (Number(version ?? 0) < 3) redirect('/login?update=1');
  return db;
});

/** For API routes, which answer with an error instead of a redirect. */
export async function ownerOrNull() {
  if (missingEnv().length) return null;
  const db = await userDb();
  const { data } = await db.auth.getClaims();
  if (!data?.claims) return null;
  return (await db.rpc('is_owner')).data ? db : null;
}

export function must<T>(r: { data: T; error: { message: string } | null }): NonNullable<T> {
  if (r.error) throw new Error(r.error.message);
  return (r.data ?? []) as NonNullable<T>;
}
