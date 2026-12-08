-- Private CAS metadata and normalized portfolio snapshots. Original statement
-- PDFs and passwords are intentionally never stored by this schema.
create table if not exists public.user_cas_uploads (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  provider text check (provider in ('CAMS','KFintech','other','unknown')),
  statement_date date,
  period_start date,
  period_end date,
  original_filename text,
  document_sha256 text not null,
  processing_status text not null default 'uploaded' check (processing_status in ('uploaded','validating','password_required','decrypting','identifying_provider','extracting_text','ocr_processing','parsing_transactions','matching_schemes','reconciling','saving_portfolio','completed','completed_with_warnings','failed')),
  reconciliation_status text check (reconciliation_status in ('reconciled','warnings','unavailable')),
  report jsonb not null default '{}'::jsonb,
  constraint user_cas_uploads_sha256_format check (document_sha256 ~ '^[0-9a-f]{64}$'),
  unique(user_id, document_sha256)
);
create index if not exists user_cas_uploads_user_date_idx on public.user_cas_uploads(user_id, statement_date desc nulls last, created_at desc);

create table if not exists public.user_portfolio_holdings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  cas_upload_id uuid not null references public.user_cas_uploads(id) on delete cascade,
  folio_masked text,
  amc_name text,
  extracted_scheme_name text not null,
  scheme_id uuid references public.mutual_fund_schemes(id) on delete set null,
  scheme_code bigint,
  match_status text not null default 'unmatched' check (match_status in ('matched','ambiguous','unmatched','user_confirmed')),
  match_candidates jsonb not null default '[]'::jsonb,
  units numeric(24,8), nav numeric(20,8), nav_date date,
  market_value numeric(24,4), invested_amount numeric(24,4), cost_value numeric(24,4),
  statement_date date,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique(cas_upload_id, folio_masked, extracted_scheme_name)
);
create index if not exists user_portfolio_holdings_user_upload_idx on public.user_portfolio_holdings(user_id, cas_upload_id);
create index if not exists user_portfolio_holdings_scheme_idx on public.user_portfolio_holdings(scheme_id);

create table if not exists public.user_portfolio_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  cas_upload_id uuid not null references public.user_cas_uploads(id) on delete cascade,
  holding_id uuid references public.user_portfolio_holdings(id) on delete cascade,
  scheme_code bigint,
  transaction_date date not null,
  transaction_type text not null check (transaction_type in ('purchase','redemption','switch_in','switch_out','dividend_payout','dividend_reinvestment','bonus','reversal','other')),
  amount numeric(24,4), units numeric(24,8), nav numeric(20,8),
  original_description text not null,
  transaction_reference text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists user_portfolio_transactions_user_upload_date_idx on public.user_portfolio_transactions(user_id, cas_upload_id, transaction_date);
create index if not exists user_portfolio_transactions_holding_date_idx on public.user_portfolio_transactions(holding_id, transaction_date);

alter table public.user_cas_uploads enable row level security;
alter table public.user_portfolio_holdings enable row level security;
alter table public.user_portfolio_transactions enable row level security;
drop policy if exists "Users manage own CAS uploads" on public.user_cas_uploads;
create policy "Users manage own CAS uploads" on public.user_cas_uploads for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "Users manage own portfolio holdings" on public.user_portfolio_holdings;
create policy "Users manage own portfolio holdings" on public.user_portfolio_holdings for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "Users manage own portfolio transactions" on public.user_portfolio_transactions;
create policy "Users manage own portfolio transactions" on public.user_portfolio_transactions for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- A user's foreign keys cannot be used to attach another user's snapshot row.
create or replace function public.guard_cas_child_owner() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'user_portfolio_holdings' then
    if not exists (select 1 from public.user_cas_uploads u where u.id = new.cas_upload_id and u.user_id = new.user_id) then raise exception 'CAS upload ownership mismatch'; end if;
  elsif tg_table_name = 'user_portfolio_transactions' then
    if not exists (select 1 from public.user_cas_uploads u where u.id = new.cas_upload_id and u.user_id = new.user_id) then raise exception 'CAS upload ownership mismatch'; end if;
    if new.holding_id is not null and not exists (select 1 from public.user_portfolio_holdings h where h.id = new.holding_id and h.user_id = new.user_id and h.cas_upload_id = new.cas_upload_id) then raise exception 'CAS holding ownership mismatch'; end if;
  end if;
  return new;
end; $$;
drop trigger if exists user_portfolio_holdings_owner_guard on public.user_portfolio_holdings;
create trigger user_portfolio_holdings_owner_guard before insert or update on public.user_portfolio_holdings for each row execute procedure public.guard_cas_child_owner();
drop trigger if exists user_portfolio_transactions_owner_guard on public.user_portfolio_transactions;
create trigger user_portfolio_transactions_owner_guard before insert or update on public.user_portfolio_transactions for each row execute procedure public.guard_cas_child_owner();
