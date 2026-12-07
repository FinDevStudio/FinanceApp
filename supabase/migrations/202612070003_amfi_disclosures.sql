-- Official AMFI scheme classification and latest-only holdings metadata.
alter table public.mutual_fund_schemes
  add column if not exists scheme_type text,
  add column if not exists benchmark text,
  add column if not exists launch_date date;

alter table public.current_fund_holdings
  add column if not exists asset_class text;

alter table public.data_ingestion_logs
  add column if not exists coverage_report jsonb not null default '{}'::jsonb;

create index if not exists mutual_fund_schemes_type_category_idx
  on public.mutual_fund_schemes(scheme_type, category);

-- Keep scheme snapshots atomic and reject older data while retaining the
-- official security asset classification supplied with the AMFI disclosure.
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
    portfolio_weight, asset_class, source_url, updated_at
  )
  select
    p_scheme_id,
    (item->>'stock_id')::uuid,
    p_portfolio_date,
    nullif(item->>'quantity', '')::numeric,
    nullif(item->>'market_value', '')::numeric,
    nullif(item->>'portfolio_weight', '')::numeric,
    nullif(item->>'asset_class', ''),
    p_source_url,
    now()
  from jsonb_array_elements(p_holdings) as entries(item);
  get diagnostics inserted_count = row_count;
  return inserted_count;
end;
$$;
revoke all on function public.replace_current_fund_holdings(uuid, date, text, jsonb) from public, anon, authenticated;
grant execute on function public.replace_current_fund_holdings(uuid, date, text, jsonb) to service_role;
