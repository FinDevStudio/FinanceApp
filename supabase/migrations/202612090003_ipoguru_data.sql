-- Store the free IPO calendar fields returned with IPO Guru's current GMP feed.
alter table public.ipos
  add column if not exists ipoguru_slug text null,
  add column if not exists ipoguru_sector text null,
  add column if not exists ipoguru_industry text null,
  add column if not exists ipoguru_data jsonb null;
