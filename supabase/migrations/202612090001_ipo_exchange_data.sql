-- Additive IPO lifecycle and exchange-source data. Existing IPO rows are kept.
alter table public.ipos
  add column if not exists canonical_key text,
  add column if not exists isin text,
  add column if not exists nse_symbol text,
  add column if not exists bse_scrip_code text,
  add column if not exists issue_type text,
  add column if not exists issue_status text not null default 'active',
  add column if not exists listing_confirmed_at timestamptz,
  add column if not exists face_value numeric,
  add column if not exists fresh_issue_amount numeric,
  add column if not exists offer_for_sale_amount numeric,
  add column if not exists registrar_name text,
  add column if not exists registrar_url text,
  add column if not exists lead_managers jsonb not null default '[]'::jsonb,
  add column if not exists latest_source_at timestamptz,
  add column if not exists source_status text not null default 'unknown'
    check (source_status in ('fresh','stale','partial','failed','unknown')),
  add column if not exists listing_price numeric,
  add column if not exists listing_open numeric,
  add column if not exists listing_high numeric,
  add column if not exists listing_low numeric,
  add column if not exists listing_close numeric,
  add column if not exists latest_market_price numeric,
  add column if not exists listing_data_at timestamptz;

create unique index if not exists ipos_canonical_key_unique on public.ipos(canonical_key) where canonical_key is not null;
create index if not exists ipos_listing_confirmed_idx on public.ipos(listing_confirmed_at desc) where listing_confirmed_at is not null;

create table if not exists public.ipo_exchange_records (
  id uuid primary key default gen_random_uuid(),
  ipo_id uuid not null references public.ipos(id) on delete cascade,
  exchange text not null check (exchange in ('NSE','BSE')),
  exchange_issue_id text,
  symbol text,
  scrip_code text,
  isin text,
  source_url text not null,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  source_payload jsonb not null default '{}'::jsonb,
  unique(exchange, exchange_issue_id)
);
create index if not exists ipo_exchange_records_ipo_idx on public.ipo_exchange_records(ipo_id);

create table if not exists public.ipo_subscription_history (
  id bigint generated always as identity primary key,
  ipo_id uuid not null references public.ipos(id) on delete cascade,
  exchange text not null check (exchange in ('NSE','BSE')),
  category text not null,
  bid_quantity numeric,
  offered_quantity numeric,
  subscription_multiple numeric,
  application_count bigint,
  observed_at timestamptz not null,
  source_url text not null,
  source_payload jsonb not null default '{}'::jsonb,
  unique(ipo_id, exchange, category, observed_at)
);
create index if not exists ipo_subscription_history_time_idx on public.ipo_subscription_history(ipo_id, observed_at desc);

create table if not exists public.ipo_events (
  id bigint generated always as identity primary key,
  ipo_id uuid not null references public.ipos(id) on delete cascade,
  exchange text check (exchange in ('NSE','BSE')),
  event_type text not null,
  event_date date,
  status text not null default 'tentative' check (status in ('confirmed','tentative','postponed','cancelled')),
  published_at timestamptz,
  source_url text not null,
  source_payload jsonb not null default '{}'::jsonb,
  unique(ipo_id, exchange, event_type, event_date, source_url)
);
create index if not exists ipo_events_date_idx on public.ipo_events(event_date, event_type);

create table if not exists public.ipo_documents (
  id bigint generated always as identity primary key,
  ipo_id uuid not null references public.ipos(id) on delete cascade,
  exchange text check (exchange in ('NSE','BSE','SEBI')),
  document_type text not null,
  url text not null,
  published_at timestamptz,
  source_url text not null,
  unique(ipo_id, document_type, url)
);
create index if not exists ipo_documents_ipo_idx on public.ipo_documents(ipo_id);

-- These are public issue/listing facts; retain per-observation source and time.
create table if not exists public.ipo_listing_history (
  id bigint generated always as identity primary key,
  ipo_id uuid not null references public.ipos(id) on delete cascade,
  exchange text not null check (exchange in ('NSE','BSE')),
  trade_date date not null,
  issue_price numeric,
  open_price numeric,
  high_price numeric,
  low_price numeric,
  close_price numeric,
  market_price numeric,
  market_cap numeric,
  observed_at timestamptz not null default now(),
  source_url text not null,
  source_payload jsonb not null default '{}'::jsonb,
  unique(ipo_id, exchange, trade_date, source_url)
);
create index if not exists ipo_listing_history_date_idx on public.ipo_listing_history(ipo_id, trade_date desc);

do $$ declare t text; begin
  foreach t in array array['ipo_exchange_records','ipo_subscription_history','ipo_events','ipo_documents','ipo_listing_history'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "IPO public read %s" on public.%I', t, t);
    execute format('create policy "IPO public read %s" on public.%I for select using (true)', t, t);
  end loop;
end $$;
