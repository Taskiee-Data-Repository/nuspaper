import 'server-only';
import { createECDH, hkdfSync } from 'node:crypto';
import { sendNotification, type PushSubscription } from 'web-push';
import { listStories } from './data';
import { istDate, isDue } from './due';
import { getPrefs, readSetting, writeSetting } from './prefs';
import { score } from './prepare';
import { adminDb } from './supabase';

export type Device = { sub: PushSubscription; name: string; added: string };
/** The notification keys are worked out from CRON_SECRET, so there is nothing more to set up or store. */
function keys() {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 16) return null;
  const pair = createECDH('prime256v1');
  pair.setPrivateKey(Buffer.from(hkdfSync('sha256', secret, 'nuspaper', 'web push key', 32)));
  return { publicKey: pair.getPublicKey().toString('base64url'), privateKey: pair.getPrivateKey().toString('base64url').padStart(43, 'A') };
}
export const pushKey = () => keys()?.publicKey ?? null;
export const listDevices = async () => (await readSetting<Device[]>('push')) ?? [];

export async function addDevice(sub: PushSubscription, name: string) {
  const u = new URL(sub?.endpoint ?? '');
  if (u.protocol !== 'https:' || !sub.keys?.p256dh || !sub.keys?.auth) throw new Error('That device could not be added');
  const rest = (await listDevices()).filter((d) => d.sub.endpoint !== sub.endpoint).slice(-9);
  await writeSetting('push', [...rest, { sub: { endpoint: sub.endpoint, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth } }, name: name.slice(0, 40), added: new Date().toISOString() }]);
}
export const removeDevice = async (endpoint: string) => writeSetting('push', (await listDevices()).filter((d) => d.sub.endpoint !== endpoint));

export async function sendPush(message: { title: string; body: string; url: string; tag: string }): Promise<number> {
  const k = keys();
  const devices = await listDevices();
  if (!k || !devices.length) return 0;
  const gone: string[] = [];
  const sent = await Promise.all(devices.map(async (d) => {
    try {
      await sendNotification(d.sub, JSON.stringify(message), { vapidDetails: { subject: 'https://github.com/Taskiee-Data-Repository/nuspaper', ...k }, TTL: 6 * 3600, urgency: 'normal', timeout: 10000 });
      return true;
    } catch (e) {
      const status = (e as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) gone.push(d.sub.endpoint); else console.error('Notification failed', status, (e as Error).message);
      return false;
    }
  }));
  if (gone.length) await writeSetting('push', (await listDevices()).filter((d) => !gone.includes(d.sub.endpoint)));
  return sent.filter(Boolean).length;
}

/** Called after each collection. */
export async function morningNotice(now = new Date()) {
  const { notify } = await getPrefs();
  if (!notify.on || !isDue(notify.time, await readSetting<string>('notified'), now)) return 0;
  const top = (await listStories(adminDb(), { sinceHours: 24, limit: 120 })).sort((a, b) => score(b) - score(a)).slice(0, 2);
  if (!top.length) return 0;
  await writeSetting('notified', istDate(now));
  return sendPush({ title: 'Your briefing is ready', body: top.map((s) => s.headline).join('. '), url: '/briefing', tag: 'briefing' });
}
