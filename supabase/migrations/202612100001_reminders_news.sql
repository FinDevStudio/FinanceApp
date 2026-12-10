-- IPO closing reminders and the saved news feed. Adds only; safe to run more than once.

-- IPO Guru fields from the earlier migration, repeated so this one file is enough.
alter table public.ipos
  add column if not exists ipoguru_slug text null,
  add column if not exists ipoguru_sector text null,
  add column if not exists ipoguru_industry text null,
  add column if not exists ipoguru_data jsonb null;

create table if not exists public.ipo_reminders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  ipo_id uuid not null references public.ipos(id) on delete cascade,
  last_day boolean not null default true,
  two_hours boolean not null default true,
  half_hour boolean not null default true,
  last_day_sent_at timestamptz,
  two_hours_sent_at timestamptz,
  half_hour_sent_at timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, ipo_id)
);
create index if not exists ipo_reminders_ipo_idx on public.ipo_reminders(ipo_id);

alter table public.ipo_reminders enable row level security;
drop policy if exists "Users manage own IPO reminders" on public.ipo_reminders;
create policy "Users manage own IPO reminders" on public.ipo_reminders for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- People choose which reminders they want. Only the job records what was sent.
revoke insert, update on public.ipo_reminders from anon, authenticated;
grant insert (ipo_id, last_day, two_hours, half_hour) on public.ipo_reminders to authenticated;
grant update (last_day, two_hours, half_hour) on public.ipo_reminders to authenticated;

create table if not exists public.news_articles (
  region text not null check (region in ('india','world')),
  url text not null,
  headline text not null,
  source text,
  image text,
  published_at timestamptz not null,
  fetched_at timestamptz not null default now(),
  primary key (region, url)
);
create index if not exists news_articles_time_idx on public.news_articles(region, published_at desc);
alter table public.news_articles enable row level security;
drop policy if exists "News is publicly readable" on public.news_articles;
create policy "News is publicly readable" on public.news_articles for select using (true);
