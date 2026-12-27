-- Newsly: step 1 of 2. Run this once in Supabase > SQL Editor.
-- BEFORE RUNNING: replace YOUR_EMAIL_HERE (one place, just below) with the
-- email address you will sign in with. Do not commit your email to GitHub.

create extension if not exists pg_trgm with schema extensions;

-- ---------------------------------------------------------------- owner
create table if not exists public.app_owner (
  id int primary key default 1 check (id = 1),
  email text not null
);

do $$
declare owner_email text := lower(trim('YOUR_EMAIL_HERE'));
begin
  if position('@' in owner_email) = 0 then
    raise exception 'Replace YOUR_EMAIL_HERE near the top of this file with your sign-in email, then run it again.';
  end if;
  insert into public.app_owner (id, email) values (1, owner_email)
  on conflict (id) do update set email = excluded.email;
end $$;

create or replace function public.is_owner() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.app_owner o
    where o.email = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;

-- ---------------------------------------------------------------- publisher content
create table if not exists public.sources (
  id text primary key,
  publisher text not null,
  section text not null,
  url text not null unique,
  kind text not null check (kind in ('official', 'press')),
  category text,                         -- fixed category, or null to sort by section
  followed_only boolean not null default false, -- keep only items about names you follow
  max_items int not null default 40,
  terms text not null default '',
  active boolean not null default true,
  fail_count int not null default 0,
  last_error text,
  last_checked timestamptz,
  last_ok timestamptz,
  last_new_item timestamptz,
  etag text,
  last_modified text
);

create table if not exists public.stories (
  id uuid primary key default gen_random_uuid(),
  headline text not null,                -- always a publisher's own headline
  category text,                         -- null until sorted
  category_by text not null default 'rules' check (category_by in ('publisher', 'rules', 'ai', 'owner')),
  places text[] not null default '{}',
  first_seen timestamptz not null default now(),
  last_changed timestamptz not null default now(),
  article_count int not null default 0,
  publisher_count int not null default 0,
  has_official boolean not null default false
);
create index if not exists stories_changed_idx on public.stories (last_changed desc);
create index if not exists stories_category_idx on public.stories (category, last_changed desc);

create table if not exists public.articles (
  id uuid primary key default gen_random_uuid(),
  story_id uuid not null references public.stories (id) on delete cascade,
  source_id text not null references public.sources (id),
  item_key text not null unique,         -- stops the same item being stored twice
  url text not null,
  headline text not null,                -- exactly as received
  body text not null default '',         -- the publisher's words, HTML tags removed
  raw_html text not null default '',     -- exactly as received
  excerpt text generated always as (left(body, 420)) stored,
  author text,
  publisher_section text,
  published_at timestamptz not null,
  fetched_at timestamptz not null default now(),
  fingerprint text not null,             -- proves the copy has not changed
  search tsvector generated always as (
    setweight(to_tsvector('english', headline), 'A') ||
    setweight(to_tsvector('english', left(body, 20000)), 'B')
  ) stored
);
create index if not exists articles_story_idx on public.articles (story_id);
create index if not exists articles_time_idx on public.articles (published_at desc);
create index if not exists articles_search_idx on public.articles using gin (search);

create table if not exists public.article_versions (
  id bigint generated always as identity primary key,
  article_id uuid not null references public.articles (id) on delete cascade,
  headline text not null,
  body text not null default '',
  raw_html text not null default '',
  fingerprint text not null,
  seen_at timestamptz not null default now(),
  unique (article_id, fingerprint)
);

-- The publisher's words can never be edited, not even by Newsly's own server.
create or replace function public.protect_original() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.headline is distinct from old.headline
     or new.body is distinct from old.body
     or new.raw_html is distinct from old.raw_html
     or new.url is distinct from old.url
     or new.author is distinct from old.author
     or new.published_at is distinct from old.published_at
     or new.fingerprint is distinct from old.fingerprint
     or new.source_id is distinct from old.source_id then
    raise exception 'Publisher content is read-only';
  end if;
  return new;
end $$;
drop trigger if exists articles_read_only on public.articles;
create trigger articles_read_only before update on public.articles
  for each row execute function public.protect_original();

-- ---------------------------------------------------------------- Newsly's content
create table if not exists public.analyses (
  id uuid primary key default gen_random_uuid(),
  story_id uuid not null references public.stories (id) on delete cascade,
  source_fingerprint text not null,      -- changes when the source text changes
  status text not null default 'working' check (status in ('working', 'unreviewed', 'approved', 'removed')),
  provider text,
  model text,
  payload jsonb not null default '{}'::jsonb,
  comparison jsonb,
  started_at timestamptz not null default now(),
  reviewed_at timestamptz,
  unique (story_id, source_fingerprint)
);

create table if not exists public.questions (
  id uuid primary key default gen_random_uuid(),
  question text not null,
  mode text not null default 'quick' check (mode in ('quick', 'deep')),
  answer jsonb not null,
  provider text,
  model text,
  created_at timestamptz not null default now()
);
create index if not exists questions_time_idx on public.questions (created_at desc);

create table if not exists public.ai_usage (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  provider text not null,
  model text not null,
  purpose text not null,
  ok boolean not null,
  counted boolean not null default true,
  tokens_in int,
  tokens_out int,
  error text
);
create index if not exists ai_usage_time_idx on public.ai_usage (at desc);

-- ---------------------------------------------------------------- your library
create table if not exists public.follows (
  id uuid primary key default gen_random_uuid(),
  label text not null unique,
  kind text not null default 'company' check (kind in ('company', 'industry', 'topic')),
  terms text[] not null,
  created_at timestamptz not null default now()
);

create table if not exists public.collections (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  created_at timestamptz not null default now()
);

create table if not exists public.saved_stories (
  story_id uuid primary key references public.stories (id) on delete cascade,
  collection_id uuid references public.collections (id) on delete set null,
  saved_at timestamptz not null default now()
);

create table if not exists public.notes (
  id uuid primary key default gen_random_uuid(),
  story_id uuid not null references public.stories (id) on delete cascade,
  quote text,
  note text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.reading (
  story_id uuid primary key references public.stories (id) on delete cascade,
  progress int not null default 0 check (progress between 0 and 100),
  updated_at timestamptz not null default now()
);

create table if not exists public.settings (
  key text primary key,
  value jsonb not null
);

-- ---------------------------------------------------------------- access rules
-- Signed-in owner: read only. Every write goes through the app's own server.
do $$
declare t text;
begin
  foreach t in array array['app_owner','sources','stories','articles','article_versions','analyses',
    'questions','ai_usage','follows','collections','saved_stories','notes','reading','settings'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    if t <> 'app_owner' then
      execute format('grant select on public.%I to authenticated', t);
      execute format('drop policy if exists owner_reads on public.%I', t);
      execute format('create policy owner_reads on public.%I for select to authenticated using ((select public.is_owner()))', t);
    end if;
  end loop;
end $$;
grant usage, select on all sequences in schema public to service_role;
revoke all on function public.is_owner() from public, anon;
grant execute on function public.is_owner() to authenticated, service_role;

-- ---------------------------------------------------------------- search and clean-up
create or replace function public.search_articles(q text, max_rows int default 30)
returns table (article_id uuid, story_id uuid, rank real)
language sql stable security invoker set search_path = '' as $$
  select a.id, a.story_id,
         ts_rank(a.search, websearch_to_tsquery('pg_catalog.english', q)) as rank
  from public.articles a
  where a.search @@ websearch_to_tsquery('pg_catalog.english', q)
  order by rank desc, a.published_at desc
  limit least(greatest(max_rows, 1), 100);
$$;
revoke all on function public.search_articles(text, int) from public, anon;
grant execute on function public.search_articles(text, int) to authenticated, service_role;

create or replace function public.clean_up_old_news(keep_days int default 90)
returns int language plpgsql security definer set search_path = '' as $$
declare removed int;
begin
  delete from public.stories s
  where s.last_changed < now() - make_interval(days => greatest(keep_days, 7))
    and not exists (select 1 from public.saved_stories x where x.story_id = s.id)
    and not exists (select 1 from public.notes x where x.story_id = s.id)
    and not exists (select 1 from public.analyses x where x.story_id = s.id and x.status = 'approved');
  get diagnostics removed = row_count;
  delete from public.ai_usage where at < now() - interval '180 days';
  return removed;
end $$;
revoke all on function public.clean_up_old_news(int) from public, anon, authenticated;
grant execute on function public.clean_up_old_news(int) to service_role;

-- ---------------------------------------------------------------- starting data
insert into public.sources (id, publisher, section, url, kind, category, followed_only, max_items, terms) values
 ('rbi-press', 'Reserve Bank of India', 'Press releases', 'https://rbi.org.in/pressreleases_rss.xml', 'official', 'economy', false, 15, 'Official release'),
 ('rbi-notify', 'Reserve Bank of India', 'Notifications', 'https://rbi.org.in/notifications_rss.xml', 'official', 'economy', false, 10, 'Official release'),
 ('sebi', 'SEBI', 'Press releases, circulars and orders', 'https://www.sebi.gov.in/sebirss.xml', 'official', 'public', false, 10, 'Official release'),
 ('pib', 'Press Information Bureau', 'Press releases', 'https://pib.gov.in/RssMain.aspx?ModId=6&Lang=1&Regid=3', 'official', null, false, 20, 'Official release'),
 ('fed', 'US Federal Reserve', 'Press releases', 'https://www.federalreserve.gov/feeds/press_all.xml', 'official', 'global', false, 10, 'Official release'),
 ('nse-announce', 'NSE company filings', 'Announcements', 'https://nsearchives.nseindia.com/content/RSS/Online_announcements.xml', 'official', 'business', true, 400, 'Company statement, not verified by the exchange'),
 ('et-top', 'The Economic Times', 'Top stories', 'https://economictimes.indiatimes.com/rssfeedstopstories.cms', 'press', null, false, 40, 'Personal, non-commercial use only (check terms)'),
 ('et-markets', 'The Economic Times', 'Markets', 'https://economictimes.indiatimes.com/markets/rssfeeds/1977021501.cms', 'press', 'markets', false, 40, 'Personal, non-commercial use only (check terms)'),
 ('mint-news', 'Mint', 'News', 'https://www.livemint.com/rss/news', 'press', null, false, 40, 'Personal, non-commercial use only (check terms)'),
 ('mint-markets', 'Mint', 'Markets', 'https://www.livemint.com/rss/markets', 'press', 'markets', false, 40, 'Personal, non-commercial use only (check terms)'),
 ('bs-top', 'Business Standard', 'Top stories', 'https://www.business-standard.com/rss/home_page_top_stories.rss', 'press', null, false, 40, 'Check terms before any public use'),
 ('bs-markets', 'Business Standard', 'Markets', 'https://www.business-standard.com/rss/markets-106.rss', 'press', 'markets', false, 40, 'Check terms before any public use'),
 ('bl-home', 'The Hindu BusinessLine', 'Home page', 'https://www.thehindubusinessline.com/feeder/default.rss', 'press', null, false, 40, 'Check terms before any public use'),
 ('hindu-economy', 'The Hindu', 'Economy', 'https://www.thehindu.com/business/Economy/feeder/default.rss', 'press', 'economy', false, 30, 'Check terms before any public use'),
 ('hindu-industry', 'The Hindu', 'Industry', 'https://www.thehindu.com/business/Industry/feeder/default.rss', 'press', 'industry', false, 30, 'Check terms before any public use'),
 ('bbc-business', 'BBC News', 'Business', 'https://feeds.bbci.co.uk/news/business/rss.xml', 'press', 'global', false, 25, 'Check terms before any public use'),
 ('bbc-world', 'BBC News', 'World', 'https://feeds.bbci.co.uk/news/world/rss.xml', 'press', 'global', false, 25, 'Check terms before any public use'),
 ('bbc-tech', 'BBC News', 'Technology', 'https://feeds.bbci.co.uk/news/technology/rss.xml', 'press', 'technology', false, 20, 'Check terms before any public use'),
 ('inc42', 'Inc42', 'Startups', 'https://inc42.com/feed/', 'press', 'startups', false, 20, 'Check terms before any public use')
on conflict (id) do nothing;

insert into public.collections (name) values
 ('CFA preparation'), ('Corporate finance'), ('Indian economy'), ('Global markets')
on conflict (name) do nothing;

select 'Newsly database is ready' as result,
       (select count(*) from public.sources) as feeds,
       (select email from public.app_owner) as owner;
