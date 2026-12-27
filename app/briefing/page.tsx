import { Briefing, CollectButton } from '@/components/client';
import { Page } from '@/components/ui';
import { CATEGORIES } from '@/lib/categories';
import { listStories, type StoryCard } from '@/lib/data';
import { longDate, plural } from '@/lib/format';
import { requireOwner } from '@/lib/supabase';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Briefing' };
export default async function BriefingPage() {
  const db = await requireOwner();
  const recent = await listStories(db, { sinceHours: 24, limit: 300 });
  // A published rule, not a hidden ranking: most publishers first, then official sources, then latest. At most two per category.
  const weight = (s: StoryCard) => s.publisher_count * 10 + (s.has_official ? 5 : 0);
  recent.sort((a, b) => weight(b) - weight(a) || (a.last_changed < b.last_changed ? 1 : -1));
  const picked: StoryCard[] = [];
  for (let round = 1; round <= 2; round++) for (const c of CATEGORIES) {
    const next = recent.find((s) => s.category === c.slug && !picked.includes(s));
    if (next && picked.filter((s) => s.category === c.slug).length < round && picked.length < 12) picked.push(next);
  }
  picked.sort((a, b) => weight(b) - weight(a));
  const name = (slug: string | null) => CATEGORIES.find((c) => c.slug === slug)?.short ?? 'News';
  return (
    <div data-theme="dark" className="dark-page">
      <Page title="Daily briefing" sub={`${longDate()}. ${plural(picked.length, 'story', 'stories')}`}>
        {picked.length ? <Briefing items={picked.map((s) => ({ id: s.id, headline: s.headline, excerpt: s.excerpt.length >= 420 ? s.excerpt.replace(/\s+\S*$/, '') : s.excerpt, publisher: s.publisher, category: name(s.category), image: s.image_url }))} /> : <div className="empty"><p>There is no news from the last 24 hours yet.</p><CollectButton solid /></div>}
        <p className="quiet" style={{ marginTop: 20 }}>Chosen by a fixed rule: stories with the most publishers first, then official sources, at most two per category. Only stories with a complete article are used, in the publishers’ own words.</p>
      </Page>
    </div>
  );
}
