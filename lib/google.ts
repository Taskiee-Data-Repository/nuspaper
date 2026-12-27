import 'server-only';
import { env } from './supabase';

/** True once Google is switched on in Supabase, so the button never appears before it works. */
export async function googleOn(): Promise<boolean> {
  try {
    const r = await fetch(`${env.url}/auth/v1/settings`, { headers: { apikey: env.publishable }, signal: AbortSignal.timeout(2500), next: { revalidate: 120 } });
    return r.ok && !!(await r.json())?.external?.google;
  } catch { return false; }
}
