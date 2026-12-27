const TZ = 'Asia/Kolkata';
export const istDate = (d = new Date()) => d.toLocaleDateString('en-CA', { timeZone: TZ });
const minutes = (hhmm: string) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };
/** The morning notification goes out once a day, at the first check after your chosen time and no more than four hours late. */
export function isDue(time: string, lastSent: string | null, now = new Date()): boolean {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time) || lastSent === istDate(now)) return false;
  const clock = now.toLocaleTimeString('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit' });
  const late = minutes(clock) - minutes(time);
  return late >= 0 && late < 240;
}
