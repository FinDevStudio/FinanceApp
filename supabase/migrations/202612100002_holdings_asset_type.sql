-- Preserve whether a disclosed position is equity, debt, cash or another asset.
-- The overlap engine only counts equity and foreign-equity rows.
alter table public.current_fund_holdings
  add column if not exists asset_type text;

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
    portfolio_weight, source_url, asset_type, updated_at
  )
  select
    p_scheme_id,
    (item->>'stock_id')::uuid,
    p_portfolio_date,
    nullif(item->>'quantity', '')::numeric,
    nullif(item->>'market_value', '')::numeric,
    nullif(item->>'portfolio_weight', '')::numeric,
    p_source_url,
    nullif(item->>'asset_type', ''),
    now()
  from jsonb_array_elements(p_holdings) as entries(item);

  get diagnostics inserted_count = row_count;
  return inserted_count;
end;
$$;

revoke all on function public.replace_current_fund_holdings(uuid, date, text, jsonb) from public, anon, authenticated;
grant execute on function public.replace_current_fund_holdings(uuid, date, text, jsonb) to service_role;
