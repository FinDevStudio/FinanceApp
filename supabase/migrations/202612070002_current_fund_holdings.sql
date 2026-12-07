-- Latest holdings only. A scheme's existing rows are replaced when a same/newer
-- report is received, so this table does not build a historical snapshot series.
create table if not exists public.current_fund_holdings (
  id uuid primary key default gen_random_uuid(),
  scheme_id uuid not null references public.mutual_fund_schemes(id) on delete cascade,
  stock_id uuid not null references public.stocks(id) on delete cascade,
  portfolio_date date not null,
  quantity numeric,
  market_value numeric,
  portfolio_weight numeric,
  source_url text not null,
  updated_at timestamptz not null default now(),
  unique (scheme_id, stock_id)
);
create index if not exists current_fund_holdings_stock_idx on public.current_fund_holdings(stock_id, scheme_id);
create index if not exists current_fund_holdings_date_idx on public.current_fund_holdings(portfolio_date desc);
alter table public.current_fund_holdings enable row level security;
drop policy if exists "Public read current fund holdings" on public.current_fund_holdings;
create policy "Public read current fund holdings" on public.current_fund_holdings for select using (true);

alter table public.data_ingestion_logs add column if not exists schemes_processed integer not null default 0;
alter table public.data_ingestion_logs add column if not exists fetch_succeeded integer not null default 0;
alter table public.data_ingestion_logs add column if not exists no_holdings integer not null default 0;
alter table public.data_ingestion_logs add column if not exists failed_requests integer not null default 0;
alter table public.data_ingestion_logs add column if not exists reporting_dates jsonb not null default '{}'::jsonb;
alter table public.data_ingestion_logs add column if not exists last_successful_update timestamptz;

-- Replace one scheme's current data atomically. Older reports are rejected.
create or replace function public.replace_current_fund_holdings(
  p_scheme_id uuid,
  p_portfolio_date date,
  p_source_url text,
  p_holdings jsonb
) returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  inserted_count integer;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_scheme_id::text, 0));

  if exists (
    select 1 from public.current_fund_holdings h
    where h.scheme_id = p_scheme_id and h.portfolio_date > p_portfolio_date
  ) then
    return -1;
  end if;

  delete from public.current_fund_holdings where scheme_id = p_scheme_id;
  insert into public.current_fund_holdings (
    scheme_id, stock_id, portfolio_date, quantity, market_value,
    portfolio_weight, source_url, updated_at
  )
  select
    p_scheme_id,
    (item->>'stock_id')::uuid,
    p_portfolio_date,
    nullif(item->>'quantity', '')::numeric,
    nullif(item->>'market_value', '')::numeric,
    nullif(item->>'portfolio_weight', '')::numeric,
    p_source_url,
    now()
  from jsonb_array_elements(p_holdings) as entries(item);

  get diagnostics inserted_count = row_count;
  return inserted_count;
end;
$$;
revoke all on function public.replace_current_fund_holdings(uuid, date, text, jsonb) from public, anon, authenticated;
grant execute on function public.replace_current_fund_holdings(uuid, date, text, jsonb) to service_role;
