import { AnswerView, AskBox } from '@/components/client';
import { Page } from '@/components/ui';
import { usageToday } from '@/lib/ai';
import { when } from '@/lib/format';
import { must, requireOwner } from '@/lib/supabase';
import type { Answer } from '@/lib/types';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;
export const metadata = { title: 'Ask Nuspaper' };
export default async function Ask() {
  const db = await requireOwner();
  const [usage, old] = await Promise.all([usageToday(), db.from('questions').select('id,question,answer,created_at').order('created_at', { ascending: false }).limit(12)]);
  const list = must(old) as { id: string; question: string; answer: Answer; created_at: string }[];
  return (
    <Page title="Ask Nuspaper">
      <div className="stack wide">
        <AskBox quickLeft={usage.light.left} deepLeft={usage.deep.left} />
        {list.length > 0 && <section><h2 className="section-title">Earlier questions</h2>{list.map((x) => <details key={x.id} className="block"><summary>{x.question}</summary><p className="quiet" style={{ marginBottom: 8 }}>{when(x.created_at)}</p><AnswerView a={x.answer} /></details>)}</section>}
      </div>
    </Page>
  );
}
