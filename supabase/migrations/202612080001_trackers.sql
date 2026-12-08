-- Trackers: NAV history for followed funds, gold rates, IPOs and email alerts.
-- Adds to the existing schema. Nothing is dropped. Safe to run more than once.

alter table public.mutual_fund_schemes
  add column if not exists track_history boolean not null default false,
  add column if not exists history_filled_at timestamptz;
create index if not exists mutual_fund_schemes_track_idx on public.mutual_fund_schemes(track_history) where track_history;

create table if not exists public.gold_rates (
  id bigint generated always as identity primary key,
  captured_at timestamptz not null default now(),
  source_updated_at timestamptz not null unique,
  spot_inr_per_ounce numeric not null check (spot_inr_per_ounce > 0),
  duty_percent numeric not null check (duty_percent >= 0),
  price_24k numeric not null check (price_24k > 0),
  price_22k numeric not null check (price_22k > 0)
);
create index if not exists gold_rates_time_idx on public.gold_rates(captured_at desc);

create table if not exists public.ipos (
  id uuid primary key default gen_random_uuid(),
  external_id text unique,
  name text not null,
  symbol text,
  kind text not null default 'Mainboard' check (kind in ('Mainboard','SME')),
  open_date date,
  close_date date,
  allotment_date date,
  listing_date date,
  price_min numeric,
  price_max numeric,
  lot_size integer,
  min_amount numeric,
  issue_size text,
  info_url text,
  sub_total numeric,
  sub_qib numeric,
  sub_nii numeric,
  sub_retail numeric,
  sub_updated_at timestamptz,
  rumoured_premium numeric,
  rumoured_updated_at timestamptz,
  source text not null default 'manual',
  updated_at timestamptz not null default now()
);
create index if not exists ipos_close_idx on public.ipos(close_date desc);

create table if not exists public.alert_rules (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  asset text not null check (asset in ('fund','gold_24k','gold_22k')),
  scheme_id uuid references public.mutual_fund_schemes(id) on delete cascade,
  kind text not null check (kind in ('above','below','drop','periodic')),
  target numeric check (target > 0),
  percent numeric check (percent between 0.1 and 99),
  every_days integer check (every_days in (1,7,30)),
  reference_value numeric,
  is_met boolean not null default false,
  active boolean not null default true,
  last_sent_at timestamptz,
  created_at timestamptz not null default now(),
  check ((asset = 'fund') = (scheme_id is not null)),
  check (kind not in ('above','below') or target is not null),
  check (kind <> 'drop' or percent is not null),
  check (kind <> 'periodic' or every_days is not null)
);
create index if not exists alert_rules_user_idx on public.alert_rules(user_id);
create index if not exists alert_rules_active_idx on public.alert_rules(asset) where active;

create table if not exists public.alert_events (
  id uuid primary key default gen_random_uuid(),
  rule_id uuid references public.alert_rules(id) on delete set null,
  user_id uuid not null references auth.users(id) on delete cascade,
  message text not null,
  status text not null check (status in ('sent','failed')),
  error text,
  created_at timestamptz not null default now()
);
create index if not exists alert_events_user_idx on public.alert_events(user_id, created_at desc);

-- Row level security: market data is public, alerts are private to their owner.
alter table public.gold_rates enable row level security;
alter table public.ipos enable row level security;
alter table public.alert_rules enable row level security;
alter table public.alert_events enable row level security;

drop policy if exists "Gold rates are publicly readable" on public.gold_rates;
create policy "Gold rates are publicly readable" on public.gold_rates for select using (true);
drop policy if exists "IPOs are publicly readable" on public.ipos;
create policy "IPOs are publicly readable" on public.ipos for select using (true);
drop policy if exists "Users manage own alert rules" on public.alert_rules;
create policy "Users manage own alert rules" on public.alert_rules for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "Users read own alert history" on public.alert_events;
create policy "Users read own alert history" on public.alert_events for select using (auth.uid() = user_id);

-- People may choose what to be told about, and pause it. The job owns the rest.
revoke insert, update on public.alert_rules from anon, authenticated;
grant insert (asset, scheme_id, kind, target, percent, every_days) on public.alert_rules to authenticated;
grant update (active) on public.alert_rules to authenticated;

create or replace function public.prepare_alert_rule() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- A cap per person protects the free email allowance.
  if (select count(*) from public.alert_rules r where r.user_id = new.user_id) >= 20 then
    raise exception 'You can have up to 20 alerts. Delete one to add another.';
  end if;
  if new.asset = 'fund' then
    select s.nav into new.reference_value from public.mutual_fund_schemes s where s.id = new.scheme_id;
    update public.mutual_fund_schemes set track_history = true where id = new.scheme_id;
  else
    select case new.asset when 'gold_24k' then g.price_24k else g.price_22k end into new.reference_value
      from public.gold_rates g order by g.captured_at desc limit 1;
  end if;
  return new;
end; $$;
drop trigger if exists alert_rule_prepare on public.alert_rules;
create trigger alert_rule_prepare before insert on public.alert_rules for each row execute procedure public.prepare_alert_rule();

-- Saves one batch of the AMFI file in a single call.
create or replace function public.apply_nav_rows(p_rows jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  source constant text := 'https://portal.amfiindia.com/spages/NAVAll.txt';
  schemes integer;
  history integer;
begin
  insert into public.amcs (name, source_url)
  select distinct r.amc_name, source from jsonb_to_recordset(p_rows) as r(amc_name text) where r.amc_name is not null
  on conflict (name) do nothing;

  insert into public.mutual_fund_schemes as t
    (scheme_code, scheme_name, amc_id, scheme_type, category, plan_type, option_type,
     isin_growth, isin_dividend_payout, isin_dividend_reinvestment, nav, nav_date, track_history, source_url, updated_at)
  select r.scheme_code, r.scheme_name, a.id, r.scheme_type, r.category, r.plan_type, r.option_type,
         r.isin_growth, r.isin_dividend_payout, r.isin_dividend_reinvestment, r.nav, r.nav_date, coalesce(r.track_history, false), source, now()
  from jsonb_to_recordset(p_rows) as r(
    scheme_code bigint, scheme_name text, amc_name text, scheme_type text, category text, plan_type text, option_type text,
    isin_growth text, isin_dividend_payout text, isin_dividend_reinvestment text, nav numeric, nav_date date, track_history boolean)
  left join public.amcs a on a.name = r.amc_name
  on conflict (scheme_code) do update set
    scheme_name = excluded.scheme_name,
    amc_id = coalesce(excluded.amc_id, t.amc_id),
    scheme_type = coalesce(excluded.scheme_type, t.scheme_type),
    category = coalesce(excluded.category, t.category),
    plan_type = coalesce(excluded.plan_type, t.plan_type),
    option_type = coalesce(excluded.option_type, t.option_type),
    isin_growth = coalesce(excluded.isin_growth, t.isin_growth),
    isin_dividend_payout = coalesce(excluded.isin_dividend_payout, t.isin_dividend_payout),
    isin_dividend_reinvestment = coalesce(excluded.isin_dividend_reinvestment, t.isin_dividend_reinvestment),
    -- Never replace a newer price with an older one.
    nav = case when t.nav_date is null or excluded.nav_date >= t.nav_date then excluded.nav else t.nav end,
    nav_date = greatest(excluded.nav_date, t.nav_date),
    track_history = t.track_history or excluded.track_history,
    updated_at = now();
  get diagnostics schemes = row_count;

  insert into public.scheme_nav_history (scheme_id, nav_date, nav, source_url)
  select s.id, r.nav_date, r.nav, source
  from jsonb_to_recordset(p_rows) as r(scheme_code bigint, nav numeric, nav_date date)
  join public.mutual_fund_schemes s on s.scheme_code = r.scheme_code and s.track_history
  on conflict (scheme_id, nav_date) do update set nav = excluded.nav;
  get diagnostics history = row_count;

  return jsonb_build_object('schemes', schemes, 'history', history);
end; $$;
revoke all on function public.apply_nav_rows(jsonb) from public, anon, authenticated;
grant execute on function public.apply_nav_rows(jsonb) to service_role;
