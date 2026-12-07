create extension if not exists pgcrypto;

create table if not exists public.amcs (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  source_url text,
  created_at timestamptz not null default now()
);
create table if not exists public.mutual_fund_schemes (
  id uuid primary key default gen_random_uuid(),
  scheme_code bigint not null unique,
  scheme_name text not null,
  amc_id uuid references public.amcs(id),
  category text,
  plan_type text check (plan_type in ('Direct','Regular')),
  option_type text check (option_type in ('Growth','IDCW')),
  isin_growth text,
  isin_dividend_payout text,
  isin_dividend_reinvestment text,
  nav numeric(20,8),
  nav_date date,
  source_url text not null default 'https://www.amfiindia.com/net-asset-value/nav-download',
  updated_at timestamptz not null default now()
);
create index if not exists mutual_fund_schemes_name_idx on public.mutual_fund_schemes using gin (to_tsvector('simple', scheme_name));
create index if not exists mutual_fund_schemes_amc_idx on public.mutual_fund_schemes(amc_id);
create table if not exists public.scheme_nav_history (
  id uuid primary key default gen_random_uuid(),
  scheme_id uuid not null references public.mutual_fund_schemes(id) on delete cascade,
  nav_date date not null,
  nav numeric(20,8) not null check (nav >= 0),
  source_url text not null,
  created_at timestamptz not null default now(),
  unique (scheme_id, nav_date)
);
create index if not exists scheme_nav_history_date_idx on public.scheme_nav_history(scheme_id, nav_date desc);
create table if not exists public.user_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  subscription_tier text not null default 'free' check (subscription_tier in ('free','premium')),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.user_watchlists (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade,
  name text not null default 'My Watchlist', created_at timestamptz not null default now(), unique(user_id, name)
);
create table if not exists public.user_watchlist_schemes (
  watchlist_id uuid not null references public.user_watchlists(id) on delete cascade,
  scheme_id uuid not null references public.mutual_fund_schemes(id) on delete cascade,
  created_at timestamptz not null default now(), primary key(watchlist_id, scheme_id)
);
create table if not exists public.data_ingestion_logs (
  id uuid primary key default gen_random_uuid(), source text not null, job_name text not null,
  status text not null check (status in ('running','succeeded','failed')),
  records_seen integer not null default 0, records_written integer not null default 0,
  error_message text, started_at timestamptz not null default now(), completed_at timestamptz
);

alter table public.amcs enable row level security;
alter table public.mutual_fund_schemes enable row level security;
alter table public.scheme_nav_history enable row level security;
alter table public.user_profiles enable row level security;
alter table public.user_watchlists enable row level security;
alter table public.user_watchlist_schemes enable row level security;
alter table public.data_ingestion_logs enable row level security;
drop policy if exists "AMCs are publicly readable" on public.amcs;
create policy "AMCs are publicly readable" on public.amcs for select using (true);
drop policy if exists "Fund schemes are publicly readable" on public.mutual_fund_schemes;
create policy "Fund schemes are publicly readable" on public.mutual_fund_schemes for select using (true);
drop policy if exists "NAV history is publicly readable" on public.scheme_nav_history;
create policy "NAV history is publicly readable" on public.scheme_nav_history for select using (true);
drop policy if exists "Users can read own profile" on public.user_profiles;
create policy "Users can read own profile" on public.user_profiles for select using (auth.uid() = id);
drop policy if exists "Users can update own profile" on public.user_profiles;
create policy "Users can update own profile" on public.user_profiles for update using (auth.uid() = id) with check (auth.uid() = id);
drop policy if exists "Users manage own watchlists" on public.user_watchlists;
create policy "Users manage own watchlists" on public.user_watchlists for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "Users manage own watchlist schemes" on public.user_watchlist_schemes;
create policy "Users manage own watchlist schemes" on public.user_watchlist_schemes for all using (exists (select 1 from public.user_watchlists w where w.id = watchlist_id and w.user_id = auth.uid())) with check (exists (select 1 from public.user_watchlists w where w.id = watchlist_id and w.user_id = auth.uid()));
drop policy if exists "Ingestion logs are not public" on public.data_ingestion_logs;
create policy "Ingestion logs are not public" on public.data_ingestion_logs for select using (false);

create or replace function public.handle_new_user() returns trigger language plpgsql security definer set search_path = '' as $$
begin insert into public.user_profiles (id, full_name) values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name')); return new; end; $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute procedure public.handle_new_user();
create or replace function public.guard_profile_plan_changes() returns trigger language plpgsql as $$
begin
  if new.subscription_tier is distinct from old.subscription_tier then raise exception 'Subscription tier changes must be made by the billing service'; end if;
  if new.id is distinct from old.id then raise exception 'Profile owner cannot be changed'; end if;
  return new;
end; $$;
drop trigger if exists user_profile_guard on public.user_profiles;
create trigger user_profile_guard before update on public.user_profiles for each row execute procedure public.guard_profile_plan_changes();

-- Phases 2–4 tables: provisioned now so later migrations can add constraints and policies without reshaping core keys.
create table if not exists public.stocks (id uuid primary key default gen_random_uuid(), isin text unique, name text not null, created_at timestamptz not null default now());
create table if not exists public.sectors (id uuid primary key default gen_random_uuid(), name text not null unique);
alter table public.stocks add column if not exists sector_id uuid references public.sectors(id);
create index if not exists stocks_sector_idx on public.stocks(sector_id);
create table if not exists public.monthly_portfolio_disclosures (id uuid primary key default gen_random_uuid(), amc_id uuid not null references public.amcs(id), disclosure_month date not null, source_url text not null, status text not null default 'discovered', updated_at timestamptz not null default now(), unique(amc_id, disclosure_month));
create table if not exists public.monthly_fund_holdings (id uuid primary key default gen_random_uuid(), scheme_id uuid not null references public.mutual_fund_schemes(id), stock_id uuid not null references public.stocks(id), disclosure_month date not null, quantity numeric, market_value numeric, portfolio_weight numeric, source_url text not null, created_at timestamptz not null default now(), unique(scheme_id, stock_id, disclosure_month));
create index if not exists monthly_holdings_month_idx on public.monthly_fund_holdings(disclosure_month desc);
create index if not exists monthly_holdings_stock_month_idx on public.monthly_fund_holdings(stock_id, disclosure_month desc);
create table if not exists public.fund_activity_events (id uuid primary key default gen_random_uuid(), scheme_id uuid not null references public.mutual_fund_schemes(id), stock_id uuid not null references public.stocks(id), event_type text not null, previous_quantity numeric, current_quantity numeric, previous_weight numeric, current_weight numeric, change_percentage numeric, quantity_change_percentage numeric, weight_change_percentage numeric, change_basis text check (change_basis in ('quantity','portfolio_weight','both','entry','exit')), corporate_action_adjusted boolean not null default false, disclosure_month date not null, created_at timestamptz not null default now(), unique(scheme_id, stock_id, event_type, disclosure_month));
create index if not exists activity_events_month_type_idx on public.fund_activity_events(disclosure_month desc, event_type);
create index if not exists activity_events_stock_idx on public.fund_activity_events(stock_id, disclosure_month desc);
create table if not exists public.scheme_expense_ratios (id uuid primary key default gen_random_uuid(), scheme_id uuid not null references public.mutual_fund_schemes(id), effective_date date not null, expense_ratio numeric not null, source_url text not null, created_at timestamptz not null default now(), unique(scheme_id, effective_date));
create table if not exists public.benchmarks (id uuid primary key default gen_random_uuid(), name text not null unique, provider text, source_url text);
create table if not exists public.benchmark_nav_history (id uuid primary key default gen_random_uuid(), benchmark_id uuid not null references public.benchmarks(id), nav_date date not null, value numeric not null, source_url text not null, unique(benchmark_id, nav_date));
create index if not exists benchmark_nav_date_idx on public.benchmark_nav_history(benchmark_id, nav_date desc);
create table if not exists public.fund_performance_metrics (id uuid primary key default gen_random_uuid(), scheme_id uuid not null references public.mutual_fund_schemes(id), as_of date not null, metrics jsonb not null, methodology_version text not null, unique(scheme_id, as_of, methodology_version));
create table if not exists public.fund_overlap_cache (id uuid primary key default gen_random_uuid(), scheme_ids uuid[] not null, disclosure_month date not null, result jsonb not null, calculated_at timestamptz not null default now());
create table if not exists public.cas_audit_reports (id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade, created_at timestamptz not null default now(), report jsonb not null, source_file_name text);
alter table public.cas_audit_reports enable row level security;
drop policy if exists "Users access own CAS audit reports" on public.cas_audit_reports;
create policy "Users access own CAS audit reports" on public.cas_audit_reports for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Analytics tables remain server-write only. Public read access is enabled only where disclosure-backed records exist.
do $$ declare t text; begin
  foreach t in array array['stocks','sectors','monthly_portfolio_disclosures','monthly_fund_holdings','fund_activity_events','scheme_expense_ratios','benchmarks','benchmark_nav_history','fund_performance_metrics','fund_overlap_cache'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "Public read analytics %s" on public.%I', t, t);
    execute format('create policy "Public read analytics %s" on public.%I for select using (true)', t, t);
  end loop;
end $$;
