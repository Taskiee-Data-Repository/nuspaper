-- Nuspaper: full articles, photos and English only. Run once in Supabase > SQL Editor.
-- Nothing to edit here. It is safe to run again, and it keeps your saved stories and notes.

alter table public.articles add column if not exists image_url text;
alter table public.sources add column if not exists full_text boolean not null default true;

-- waiting = not read yet, complete = whole article ready, headline = only a summary is available, hidden = not English
alter table public.stories add column if not exists state text not null default 'waiting' check (state in ('waiting', 'complete', 'headline', 'hidden'));
alter table public.stories add column if not exists lead_id uuid;
alter table public.stories add column if not exists title text;
alter table public.stories add column if not exists deck text;
alter table public.stories add column if not exists image_url text;
alter table public.stories add column if not exists words int not null default 0;
create index if not exists stories_state_idx on public.stories (state, last_changed desc);

create table if not exists public.article_pages (
  article_id uuid primary key references public.articles (id) on delete cascade,
  state text not null check (state in ('full', 'summary', 'paywall', 'refused', 'failed', 'skipped')),
  blocks jsonb not null default '[]'::jsonb,   -- the publisher's paragraphs, headings, photos and tables, in order
  image_url text,
  image_caption text,
  author text,
  words int not null default 0,
  language text not null default 'en',
  english_headline text,                       -- set only when an official release was translated
  english_from text check (english_from in ('publisher', 'ai')),
  english_url text,
  tries int not null default 1,
  fetched_at timestamptz not null default now(),
  search tsvector generated always as (jsonb_to_tsvector('english'::regconfig, blocks, '["string"]'::jsonb)) stored
);
create index if not exists article_pages_search_idx on public.article_pages using gin (search);

alter table public.article_pages enable row level security;
revoke all on public.article_pages from anon, authenticated;
grant all on public.article_pages to service_role;
grant select on public.article_pages to authenticated;
drop policy if exists owner_reads on public.article_pages;
create policy owner_reads on public.article_pages for select to authenticated using ((select public.is_owner()));

-- Search now covers the whole article, not only the summary.
create or replace function public.search_articles(q text, max_rows int default 30)
returns table (article_id uuid, story_id uuid, rank real)
language sql stable security invoker set search_path = '' as $$
  with query as (select websearch_to_tsquery('pg_catalog.english', q) as t),
  hits as (
    select a.id, a.story_id, a.published_at, ts_rank(a.search, query.t) * 2 as r from public.articles a, query where a.search @@ query.t
    union all
    select a.id, a.story_id, a.published_at, ts_rank(p.search, query.t) from public.article_pages p join public.articles a on a.id = p.article_id, query where p.search @@ query.t
  )
  select h.id, h.story_id, sum(h.r)::real from hits h
  join public.stories s on s.id = h.story_id and s.state <> 'hidden'
  group by h.id, h.story_id, h.published_at
  order by 3 desc, h.published_at desc
  limit least(greatest(max_rows, 1), 100);
$$;

-- Full articles take more room, so unsaved news is kept for 30 days to stay inside the free 500 MB.
create or replace function public.clean_up_old_news(keep_days int default 30)
returns int language plpgsql security definer set search_path = '' as $$
declare removed int;
begin
  delete from public.stories s
  where s.last_changed < now() - make_interval(days => least(greatest(keep_days, 7), 30))
    and not exists (select 1 from public.saved_stories x where x.story_id = s.id)
    and not exists (select 1 from public.notes x where x.story_id = s.id)
    and not exists (select 1 from public.analyses x where x.story_id = s.id and x.status = 'approved');
  get diagnostics removed = row_count;
  delete from public.ai_usage where at < now() - interval '180 days';
  return removed;
end $$;

create or replace function public.app_version() returns int language sql immutable set search_path = '' as $$ select 3 $$;
revoke all on function public.app_version() from public, anon;
grant execute on function public.app_version() to authenticated, service_role;

-- Mint's terms are reported to forbid automated reading of its pages, so only its feed is used.
-- SEBI and NSE items link to PDF files, which have no article page to read.
update public.sources set full_text = false where id in ('mint-news', 'mint-markets', 'sebi', 'nse-announce');

insert into public.sources (id, publisher, section, url, kind, category, followed_only, max_items, terms) values
 ('conversation-world', 'The Conversation', 'Analysis by academics', 'https://theconversation.com/articles.atom?language=en', 'press', null, false, 15, 'Creative Commons, free to republish unchanged'),
 ('mongabay-india', 'Mongabay India', 'Environment', 'https://india.mongabay.com/feed/', 'press', 'energy', false, 10, 'Creative Commons, free to republish unchanged'),
 ('yourstory', 'YourStory', 'Startups', 'https://yourstory.com/feed', 'press', 'startups', false, 15, 'Check terms before any public use')
on conflict (id) do nothing;

notify pgrst, 'reload schema';
select 'Full articles are switched on' as result, public.app_version() as version, (select count(*) from public.sources where active) as feeds;
