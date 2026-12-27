/**
 * Accepts the address people usually copy by mistake and returns the project's API address.
 * Dashboard links and links ending in /rest/v1 are corrected. Anything else returns null.
 */
export function supabaseUrl(raw: string | undefined): string | null {
  const s = (raw ?? '').trim().replace(/^["']|["']$/g, '');
  if (!s) return null;
  if (/^[a-z0-9]{20}$/.test(s)) return `https://${s}.supabase.co`;
  try {
    const u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
    const local = u.hostname === 'localhost' || u.hostname === '127.0.0.1';
    if (local) return u.origin;
    const dashboard = /(^|\.)supabase\.com$/.test(u.hostname) && u.pathname.match(/\/project\/([a-z0-9]{20})(\/|$)/);
    if (dashboard) return `https://${dashboard[1]}.supabase.co`;
    return /^[a-z0-9]{20}\.supabase\.co$/.test(u.hostname) ? `https://${u.hostname}` : null;
  } catch {
    return null;
  }
}
