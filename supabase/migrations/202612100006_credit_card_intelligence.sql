create table if not exists public.credit_cards (
  id uuid primary key default gen_random_uuid(),
  card_key text not null unique check (card_key ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  name text not null,
  issuer text not null,
  network text,
  tier text,
  category_tags text[] not null default '{}',
  is_featured boolean not null default false,
  is_popular boolean not null default false,
  availability text check (availability in ('OPEN','PAUSED','INVITE_ONLY','CLOSED','UNKNOWN')),
  lifetime_free boolean,
  is_published boolean not null default false,
  verification_status text not null default 'aggregated' check (verification_status in ('aggregated','issuer_verified','stale','discontinued')),
  official_url text,
  image_url text,
  description text,
  cardadvisor_url text,
  provider_changed_at date,
  provider_as_of date,
  dataset_version text,
  source_fetched_at timestamptz,
  last_verified_at date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists credit_cards_public_idx on public.credit_cards (issuer, name) where is_published;
create index if not exists credit_cards_status_idx on public.credit_cards (verification_status, availability);
create index if not exists credit_cards_featured_idx on public.credit_cards (is_featured, is_popular) where is_published;

create table if not exists public.credit_card_fees (
  id uuid primary key default gen_random_uuid(),
  card_id uuid not null references public.credit_cards(id) on delete cascade,
  fee_type text not null check (fee_type in ('joining','annual','renewal','forex_markup','monthly_apr','cash_advance','add_on','fuel_surcharge','redemption')),
  amount numeric,
  unit text not null default 'INR',
  frequency text,
  tax_inclusive boolean,
  waiver_spend numeric,
  waiver_period text,
  conditions text,
  source_id uuid,
  is_editorial boolean not null default false,
  updated_at timestamptz not null default now()
);
create index if not exists credit_card_fees_card_idx on public.credit_card_fees(card_id, fee_type);

create table if not exists public.credit_card_rewards (
  id uuid primary key default gen_random_uuid(),
  card_id uuid not null references public.credit_cards(id) on delete cascade,
  category text not null,
  reward_type text,
  effective_rate_pct numeric,
  point_value_paisa numeric,
  cap_amount_rs numeric,
  cap_period text,
  cap_basis text,
  merchant_scope text,
  minimum_transaction_rs numeric,
  conditions text,
  source_id uuid,
  is_editorial boolean not null default false,
  updated_at timestamptz not null default now()
);
create index if not exists credit_card_rewards_card_idx on public.credit_card_rewards(card_id, category);

create table if not exists public.credit_card_benefits (
  id uuid primary key default gen_random_uuid(),
  card_id uuid not null references public.credit_cards(id) on delete cascade,
  benefit_type text not null,
  title text,
  details text,
  quantifiable_value numeric,
  value_unit text,
  period text,
  conditions text,
  source_id uuid,
  is_editorial boolean not null default false,
  updated_at timestamptz not null default now()
);
create index if not exists credit_card_benefits_card_idx on public.credit_card_benefits(card_id, benefit_type);

create table if not exists public.credit_card_exclusions (
  id uuid primary key default gen_random_uuid(),
  card_id uuid not null references public.credit_cards(id) on delete cascade,
  category text not null,
  details text,
  source_id uuid,
  is_editorial boolean not null default false,
  updated_at timestamptz not null default now()
);
create index if not exists credit_card_exclusions_card_idx on public.credit_card_exclusions(card_id, category);

create table if not exists public.credit_card_eligibility (
  card_id uuid primary key references public.credit_cards(id) on delete cascade,
  min_income_monthly numeric,
  min_age_years numeric,
  max_age_years numeric,
  employment_types text[],
  requirements text,
  source_id uuid,
  is_editorial boolean not null default false,
  updated_at timestamptz not null default now()
);

create table if not exists public.credit_card_sources (
  id uuid primary key default gen_random_uuid(),
  card_id uuid references public.credit_cards(id) on delete cascade,
  source_name text not null,
  source_type text not null check (source_type in ('dataset','issuer_page','terms_pdf','fee_schedule','other')),
  title text not null,
  source_url text not null,
  fetched_at timestamptz,
  effective_date date,
  verified_at date,
  verification_status text not null default 'aggregated' check (verification_status in ('aggregated','issuer_verified','stale','unverified')),
  content_hash text,
  created_at timestamptz not null default now(),
  unique(card_id, source_url)
);
create index if not exists credit_card_sources_card_idx on public.credit_card_sources(card_id);

create table if not exists public.credit_card_lounge_access (
  card_id uuid primary key references public.credit_cards(id) on delete cascade,
  domestic_present boolean,
  domestic_visits_year numeric,
  domestic_per_quarter numeric,
  domestic_unlimited boolean,
  international_present boolean,
  international_visits_year numeric,
  international_per_quarter numeric,
  international_unlimited boolean,
  railway_present boolean,
  railway_visits_year numeric,
  railway_per_quarter numeric,
  spend_gate text,
  spend_gate_amount_rs numeric,
  spend_gate_window text,
  spend_gate_scope text,
  spend_gate_tiered boolean,
  membership_only boolean,
  guest_visits_year numeric,
  guests_chargeable boolean,
  extra_visit_charge numeric,
  cardholders text,
  guest_rules text,
  programmes text,
  upcoming_change_from date,
  source_id uuid,
  is_editorial boolean not null default false,
  updated_at timestamptz not null default now()
);

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'credit_card_fees_source_id_fkey') then alter table public.credit_card_fees add constraint credit_card_fees_source_id_fkey foreign key (source_id) references public.credit_card_sources(id) on delete set null; end if;
  if not exists (select 1 from pg_constraint where conname = 'credit_card_rewards_source_id_fkey') then alter table public.credit_card_rewards add constraint credit_card_rewards_source_id_fkey foreign key (source_id) references public.credit_card_sources(id) on delete set null; end if;
  if not exists (select 1 from pg_constraint where conname = 'credit_card_benefits_source_id_fkey') then alter table public.credit_card_benefits add constraint credit_card_benefits_source_id_fkey foreign key (source_id) references public.credit_card_sources(id) on delete set null; end if;
  if not exists (select 1 from pg_constraint where conname = 'credit_card_exclusions_source_id_fkey') then alter table public.credit_card_exclusions add constraint credit_card_exclusions_source_id_fkey foreign key (source_id) references public.credit_card_sources(id) on delete set null; end if;
  if not exists (select 1 from pg_constraint where conname = 'credit_card_eligibility_source_id_fkey') then alter table public.credit_card_eligibility add constraint credit_card_eligibility_source_id_fkey foreign key (source_id) references public.credit_card_sources(id) on delete set null; end if;
  if not exists (select 1 from pg_constraint where conname = 'credit_card_lounge_source_id_fkey') then alter table public.credit_card_lounge_access add constraint credit_card_lounge_source_id_fkey foreign key (source_id) references public.credit_card_sources(id) on delete set null; end if;
end $$;

create table if not exists public.credit_card_change_history (
  id uuid primary key default gen_random_uuid(),
  card_id uuid not null references public.credit_cards(id) on delete cascade,
  provider_event_id text,
  effective_date text,
  announced_date date,
  change_type text,
  direction text,
  title text not null,
  before_value jsonb,
  after_value jsonb,
  verification_tier text,
  verification_url text,
  source_name text not null,
  detected_at timestamptz not null default now(),
  unique(card_id, provider_event_id)
);
create index if not exists credit_card_changes_card_date_idx on public.credit_card_change_history(card_id, effective_date desc);

create table if not exists public.credit_card_external_snapshots (
  id uuid primary key default gen_random_uuid(),
  source_name text not null,
  card_id uuid references public.credit_cards(id) on delete cascade,
  card_key text,
  dataset_version text not null,
  as_of date,
  fetched_at timestamptz not null default now(),
  content_hash text not null,
  payload jsonb not null,
  unique(source_name, card_key, content_hash)
);
create index if not exists credit_card_external_snapshots_asof_idx on public.credit_card_external_snapshots(source_name, as_of desc);

alter table public.credit_cards enable row level security;
alter table public.credit_card_fees enable row level security;
alter table public.credit_card_rewards enable row level security;
alter table public.credit_card_benefits enable row level security;
alter table public.credit_card_exclusions enable row level security;
alter table public.credit_card_eligibility enable row level security;
alter table public.credit_card_sources enable row level security;
alter table public.credit_card_lounge_access enable row level security;
alter table public.credit_card_change_history enable row level security;
alter table public.credit_card_external_snapshots enable row level security;

drop policy if exists "Published credit cards are public" on public.credit_cards;
create policy "Published credit cards are public" on public.credit_cards for select using (is_published or (auth.jwt()->'app_metadata'->>'role') = 'admin');
drop policy if exists "Admins manage credit cards" on public.credit_cards;
create policy "Admins manage credit cards" on public.credit_cards for all using ((auth.jwt()->'app_metadata'->>'role') = 'admin') with check ((auth.jwt()->'app_metadata'->>'role') = 'admin');

do $$
declare t text;
begin
  foreach t in array array['credit_card_fees','credit_card_rewards','credit_card_benefits','credit_card_exclusions','credit_card_eligibility','credit_card_sources','credit_card_lounge_access','credit_card_change_history','credit_card_external_snapshots'] loop
    execute format('drop policy if exists "Published card children are public: %s" on public.%I', t, t);
    execute format('create policy "Published card children are public: %s" on public.%I for select using (exists (select 1 from public.credit_cards c where c.id = card_id and c.is_published) or (auth.jwt()->''app_metadata''->>''role'') = ''admin'')', t, t);
    execute format('drop policy if exists "Admins manage card children: %s" on public.%I', t, t);
    execute format('create policy "Admins manage card children: %s" on public.%I for all using ((auth.jwt()->''app_metadata''->>''role'') = ''admin'') with check ((auth.jwt()->''app_metadata''->>''role'') = ''admin'')', t, t);
  end loop;
end $$;

grant select on public.credit_cards, public.credit_card_fees, public.credit_card_rewards, public.credit_card_benefits, public.credit_card_exclusions, public.credit_card_eligibility, public.credit_card_sources, public.credit_card_lounge_access, public.credit_card_change_history, public.credit_card_external_snapshots to anon, authenticated;
grant insert, update, delete on public.credit_cards, public.credit_card_fees, public.credit_card_rewards, public.credit_card_benefits, public.credit_card_exclusions, public.credit_card_eligibility, public.credit_card_sources, public.credit_card_lounge_access, public.credit_card_change_history, public.credit_card_external_snapshots to authenticated;
grant all on public.credit_cards, public.credit_card_fees, public.credit_card_rewards, public.credit_card_benefits, public.credit_card_exclusions, public.credit_card_eligibility, public.credit_card_sources, public.credit_card_lounge_access, public.credit_card_change_history, public.credit_card_external_snapshots to service_role;
