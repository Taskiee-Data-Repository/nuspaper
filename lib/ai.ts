import 'server-only';
import { adminDb } from './supabase';

export type Tier = 'deep' | 'light';
export type Limits = { deep: number; light: number; groq: number };
export const DEFAULT_LIMITS: Limits = { deep: 20, light: 500, groq: 100 };
const RESERVE = { deep: 2, light: 20, groq: 5 };

export const MODELS = {
  gemini: { deep: process.env.GEMINI_DEEP_MODEL || 'gemini-3.8-flash', light: process.env.GEMINI_LIGHT_MODEL || 'gemini-3.5-flash-lite' },
  groq: { deep: process.env.GROQ_DEEP_MODEL || 'openai/gpt-oss-120b', light: process.env.GROQ_LIGHT_MODEL || 'openai/gpt-oss-20b' },
};
const GEMINI_URL = process.env.GEMINI_BASE_URL || 'https://generativelanguage.googleapis.com';
const GROQ_URL = process.env.GROQ_BASE_URL || 'https://api.groq.com/openai';

export class AiError extends Error {}
type Failure = Error & { counted?: boolean; retryAfter?: number };

/** Google resets free daily limits at midnight Pacific time. */
export function pacificDayStart(now = new Date()): Date {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', hourCycle: 'h23', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(now);
  const v = (t: string) => Number(parts.find((p) => p.type === t)!.value);
  return new Date(Math.floor((now.getTime() - ((v('hour') * 60 + v('minute')) * 60 + v('second')) * 1000) / 1000) * 1000);
}

export async function getLimits(): Promise<Limits> {
  const { data } = await adminDb().from('settings').select('value').eq('key', 'limits').maybeSingle();
  return { ...DEFAULT_LIMITS, ...((data?.value as Partial<Limits>) ?? {}) };
}

async function used(provider: string, model: string): Promise<number> {
  const since = provider === 'gemini' ? pacificDayStart() : new Date(Date.now() - 24 * 3600e3);
  const { count, error } = await adminDb().from('ai_usage').select('id', { count: 'exact', head: true })
    .eq('provider', provider).eq('model', model).eq('counted', true).gte('at', since.toISOString());
  if (error) throw new Error(error.message);
  return count ?? 0;
}

export async function usageToday() {
  const limits = await getLimits();
  const [deep, light, g1, g2] = await Promise.all([
    used('gemini', MODELS.gemini.deep), used('gemini', MODELS.gemini.light), used('groq', MODELS.groq.deep), used('groq', MODELS.groq.light)]);
  return {
    limits,
    deep: { used: deep, left: Math.max(0, limits.deep - deep) },
    light: { used: light, left: Math.max(0, limits.light - light) },
    groq: { used: g1 + g2, deepLeft: Math.max(0, limits.groq - g1), lightLeft: Math.max(0, limits.groq - g2) },
    resetsAt: new Date(pacificDayStart(new Date(pacificDayStart().getTime() + 30 * 3600e3)).getTime()),
  };
}

type Request = { tier: Tier; purpose: string; system: string; prompt: (maxChars: number) => string; schema: object; maxTokens: number; background?: boolean; noBackup?: boolean };
type Reply = { json: unknown; tokensIn?: number; tokensOut?: number };

async function post(url: string, headers: Record<string, string>, body: unknown, ms: number) {
  let res: Response;
  try {
    res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(ms), cache: 'no-store' });
  } catch (e) {
    throw Object.assign(new Error((e as Error).name === 'TimeoutError' ? 'took too long to answer' : 'could not be reached'), { counted: (e as Error).name === 'TimeoutError' });
  }
  const text = await res.text();
  if (!res.ok) {
    let msg = text.slice(0, 200);
    try { msg = JSON.parse(text).error?.message ?? msg; } catch { /* keep text */ }
    throw Object.assign(new Error(`${res.status}: ${String(msg).slice(0, 200)}`), { status: res.status, counted: res.status >= 500 });
  }
  return JSON.parse(text);
}

const parseJson = (s: string) => {
  try { return JSON.parse(s.replace(/^```(?:json)?\s*|\s*```$/g, '')); } catch { throw Object.assign(new Error('sent an unreadable answer'), { counted: true }); }
};

async function gemini(r: Request, model: string): Promise<Reply> {
  const base = { temperature: 0.2, maxOutputTokens: r.maxTokens + 2000, thinkingConfig: { thinkingLevel: 'low' } };
  // Current format first, then the older field names if the model rejects it.
  const variants = [
    { ...base, responseFormat: { text: { mimeType: 'APPLICATION_JSON', schema: r.schema } } },
    { ...base, responseMimeType: 'application/json', responseJsonSchema: r.schema },
    { temperature: 0.2, maxOutputTokens: base.maxOutputTokens, responseMimeType: 'application/json' },
  ];
  for (let i = 0; ; i++) {
    try {
      const data = await post(`${GEMINI_URL}/v1beta/models/${model}:generateContent`, { 'x-goog-api-key': process.env.GEMINI_API_KEY! }, {
        systemInstruction: { parts: [{ text: r.system }] },
        contents: [{ role: 'user', parts: [{ text: r.prompt(24000) + (i === 2 ? `\n\nReply with JSON only, matching this schema:\n${JSON.stringify(r.schema)}` : '') }] }],
        generationConfig: variants[i],
      }, 70000);
      const c = data.candidates?.[0];
      const out = (c?.content?.parts ?? []).filter((p: { thought?: boolean }) => !p.thought).map((p: { text?: string }) => p.text ?? '').join('');
      if (!out) throw Object.assign(new Error(`gave no answer (${c?.finishReason ?? data.promptFeedback?.blockReason ?? 'empty'})`), { counted: true });
      return { json: parseJson(out), tokensIn: data.usageMetadata?.promptTokenCount, tokensOut: data.usageMetadata?.candidatesTokenCount };
    } catch (e) {
      if ((e as { status?: number }).status === 400 && i < variants.length - 1 && !/api key/i.test((e as Error).message)) continue;
      throw e;
    }
  }
}

async function groq(r: Request, model: string): Promise<Reply> {
  // Groq's free plan allows about 8,000 tokens a minute, counting the prompt and the reserved answer.
  const max = Math.min(r.maxTokens, 3600);
  const data = await post(`${GROQ_URL}/v1/chat/completions`, { Authorization: `Bearer ${process.env.GROQ_API_KEY}` }, {
    model, temperature: 0.2, max_completion_tokens: max, reasoning_effort: 'low',
    messages: [{ role: 'system', content: r.system }, { role: 'user', content: r.prompt(6000) }],
    response_format: { type: 'json_schema', json_schema: { name: 'newsly', strict: true, schema: r.schema } },
  }, 60000);
  const out = data.choices?.[0]?.message?.content;
  if (!out) throw Object.assign(new Error('gave no answer'), { counted: true });
  return { json: parseJson(out), tokensIn: data.usage?.prompt_tokens, tokensOut: data.usage?.completion_tokens };
}

/** Gemini first. Groq takes over when Gemini is out of allowance, slow or down. */
export async function askAi<T>(r: Request, validate: (json: unknown) => T): Promise<{ value: T; provider: string; model: string }> {
  const limits = await getLimits();
  const db = adminDb();
  const problems: string[] = [];
  const options = [
    { provider: 'gemini', key: process.env.GEMINI_API_KEY, model: MODELS.gemini[r.tier], cap: limits[r.tier] - Math.min(RESERVE[r.tier], Math.floor(limits[r.tier] / 5)), run: gemini },
    { provider: 'groq', key: process.env.GROQ_API_KEY, model: MODELS.groq[r.tier], cap: limits.groq - RESERVE.groq, run: groq },
  ];
  for (const o of options) {
    // Work done ahead of time leaves room for what you open and ask, and never uses the backup.
    if ((r.background || r.noBackup) && o.provider === 'groq') continue;
    const name = o.provider === 'gemini' ? 'Gemini' : 'Groq';
    if (!o.key) { problems.push(`${name} has no key in Vercel`); continue; }
    if ((await used(o.provider, o.model)) >= (r.background ? Math.floor(o.cap * (r.tier === 'deep' ? 0.5 : 0.65)) : o.cap)) { problems.push(`${name}'s daily allowance is used up`); continue; }
    const row = { provider: o.provider, model: o.model, purpose: r.purpose };
    try {
      const reply = await o.run(r, o.model);
      let value: T;
      try { value = validate(reply.json); } catch { throw Object.assign(new Error('sent an incomplete answer'), { counted: true }); }
      await db.from('ai_usage').insert({ ...row, ok: true, tokens_in: reply.tokensIn, tokens_out: reply.tokensOut });
      return { value, provider: o.provider, model: o.model };
    } catch (e) {
      const f = e as Failure;
      await db.from('ai_usage').insert({ ...row, ok: false, counted: !!f.counted, error: f.message.slice(0, 300) });
      problems.push(/^429/.test(f.message) ? `${name} is at its limit` : `${name} ${/^\d/.test(f.message) ? `refused the request (${f.message.slice(0, 3)})` : f.message}`);
    }
  }
  throw new AiError(problems.join('. ') + '.');
}
export const aiReady = () => !!(process.env.GEMINI_API_KEY || process.env.GROQ_API_KEY);

