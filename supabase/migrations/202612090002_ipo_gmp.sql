-- Optional, unofficial grey-market fields. No defaults or backfill by design.
alter table public.ipos
  add column if not exists gmp_amount numeric null,
  add column if not exists gmp_percentage numeric null,
  add column if not exists gmp_updated_at timestamptz null,
  add column if not exists gmp_source text null;
