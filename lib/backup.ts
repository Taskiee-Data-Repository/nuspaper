import 'server-only';
import { istDate } from './due';
import { adminDb, must } from './supabase';

const BUCKET = 'backups';
export const BACKUP_NAME = /^nuspaper-20\d\d-\d\d-\d\d\.json$/;

/** Everything that is yours: notes, saved stories, collections, follows and settings. */
export async function makeBackup(): Promise<string> {
  const db = adminDb();
  const [saved, notes, collections, follows, analyses, questions, settings] = await Promise.all([
    db.from('saved_stories').select('saved_at,collections(name),stories(headline,category,articles(headline,url,body,published_at,sources(publisher)))'),
    db.from('notes').select('quote,note,created_at,stories(headline)'),
    db.from('collections').select('name'), db.from('follows').select('label,kind,terms'),
    db.from('analyses').select('payload,model,stories!inner(headline,saved_stories!inner(story_id))').neq('status', 'working'),
    db.from('questions').select('question,mode,answer,created_at'),
    // Device addresses for notifications work like keys, so they stay out of the file.
    db.from('settings').select('*').not('key', 'in', '(push,preparing,collecting)'),
  ]);
  return JSON.stringify({ made_at: new Date().toISOString(), saved: must<unknown>(saved), notes: must<unknown>(notes), collections: must<unknown>(collections), follows: must<unknown>(follows), analyses: must<unknown>(analyses), questions: must<unknown>(questions), settings: must<unknown>(settings) }, null, 2);
}

export async function listBackups(): Promise<string[]> {
  const { data } = await adminDb().storage.from(BUCKET).list('', { limit: 50 });
  return (data ?? []).map((f) => f.name).filter((n) => BACKUP_NAME.test(n)).sort().reverse();
}
export const openBackup = async (name: string) => (BACKUP_NAME.test(name) ? (await adminDb().storage.from(BUCKET).download(name)).data : null);

/** Once a week, keeping the latest five. */
export async function weeklyBackup(): Promise<boolean> {
  const store = adminDb().storage;
  const have = await listBackups();
  if (have[0] && Date.now() - Date.parse(have[0].slice(9, 19)) < 6.5 * 86400e3) return false;
  const body = Buffer.from(await makeBackup());
  const put = () => store.from(BUCKET).upload(`nuspaper-${istDate()}.json`, body, { contentType: 'application/json', upsert: true });
  let { error } = await put();
  if (error && /bucket/i.test(error.message)) { await store.createBucket(BUCKET, { public: false }); ({ error } = await put()); }
  if (error) throw new Error(error.message);
  const old = have.slice(4);
  if (old.length) await store.from(BUCKET).remove(old);
  return true;
}
