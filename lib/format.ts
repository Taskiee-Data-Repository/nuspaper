const TZ = 'Asia/Kolkata';
const day = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: TZ });
export const clock = (iso: string | Date) => new Date(iso).toLocaleTimeString('en-IN', { timeZone: TZ, hour: 'numeric', minute: '2-digit', hour12: true }).toLowerCase();
export const longDate = (d = new Date()) => d.toLocaleDateString('en-GB', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long' }).replace(/^(\w+) /, '$1, ');
export function when(iso: string): string {
  const d = new Date(iso), now = new Date();
  if (day(d) === day(now)) return clock(d);
  if (day(d) === day(new Date(now.getTime() - 86400e3))) return `Yesterday, ${clock(d)}`;
  return `${d.toLocaleDateString('en-GB', { timeZone: TZ, day: 'numeric', month: 'short' })}, ${clock(d)}`;
}
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export function sourceLabel(s: { has_official: boolean; publisher_count: number; article_count: number }) {
  if (s.has_official) return s.publisher_count > 1 ? 'Official source and press' : 'Official source';
  return s.publisher_count > 1 ? `${s.publisher_count} publishers` : 'Single source';
}

export const readTime = (words: number) => `${Math.max(1, Math.round(words / 220))} min read`;
