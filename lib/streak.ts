// The rules of "Finish the paper". Plain functions, so they can be tested.
export type DayState = 'done' | 'rest' | 'missed' | 'open' | 'ahead' | 'before';
/** A newspaper day runs from 4 am to 4 am in India, so reading late at night still counts for that day. */
export const paperDay = (now = new Date()) => new Date(now.getTime() + 90 * 60000).toISOString().slice(0, 10);
export const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400e3).toISOString().slice(0, 10);
export const monday = (d: string) => addDays(d, -((new Date(`${d}T00:00:00Z`).getUTCDay() + 6) % 7));

/** Counts finished days in a row. The first missed day in each week, Monday to Sunday, is a rest day and breaks nothing. */
export function streakOf(done: Set<string>, today: string): { days: number; best: number; rests: Set<string> } {
  const first = [...done].sort()[0];
  const rests = new Set<string>();
  if (!first) return { days: 0, best: 0, rests };
  let days = 0, best = 0, used = '';
  for (let d = first; d <= today; d = addDays(d, 1)) {
    if (done.has(d)) { days++; best = Math.max(best, days); continue; }
    if (d === today) break; // still time
    if (used === monday(d)) days = 0; else { used = monday(d); if (days) rests.add(d); }
  }
  return { days, best, rests };
}
export function weekOf(done: Set<string>, today: string): { day: string; state: DayState }[] {
  const { rests } = streakOf(done, today), first = [...done].sort()[0] ?? today;
  return Array.from({ length: 7 }, (_, i) => { const day = addDays(monday(today), i); return { day, state: done.has(day) ? 'done' : day === today ? 'open' : day > today ? 'ahead' : day < first ? 'before' : rests.has(day) ? 'rest' : 'missed' }; });
}
/** Five stories from as many different sections as possible, in the order they were ranked. */
export function pickFive<T extends { category: string | null }>(ranked: T[], want = 5): T[] {
  const out: T[] = [];
  for (let most = 1; out.length < want && most <= want; most++) for (const s of ranked) if (out.length < want && !out.includes(s) && out.filter((o) => o.category === s.category).length < most) out.push(s);
  return out;
}
