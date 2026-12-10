alter table public.learn_articles add column if not exists video_search_query text;

update public.learn_articles set video_search_query = 'SEBI Investor mutual fund basics India' where slug = 'what-is-a-mutual-fund' and video_search_query is null;
update public.learn_articles set video_search_query = 'SEBI Investor ETF basics India' where slug = 'what-is-an-etf' and video_search_query is null;
update public.learn_articles set video_search_query = 'SEBI Investor IPO book building India' where slug = 'how-ipo-book-building-works' and video_search_query is null;

create table if not exists public.learn_video_cache (
  query_hash text primary key check (query_hash ~ '^[a-f0-9]{64}$'),
  search_query text not null,
  results jsonb not null default '[]'::jsonb check (jsonb_typeof(results) = 'array'),
  fetched_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index if not exists learn_video_cache_expiry_idx on public.learn_video_cache(expires_at);
alter table public.learn_video_cache enable row level security;
drop policy if exists "Unexpired educational video cache is public" on public.learn_video_cache;
create policy "Unexpired educational video cache is public" on public.learn_video_cache for select using (expires_at > now());
