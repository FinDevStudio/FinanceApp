-- Server-only, short-lived challenges for email/password sign-in.
create table if not exists public.email_auth_challenges (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  email text not null,
  return_to text not null default '/start',
  otp_hash text not null,
  session_ciphertext text not null,
  session_iv text not null,
  session_tag text not null,
  expires_at timestamptz not null,
  sent_at timestamptz not null default now(),
  attempts integer not null default 0 check (attempts between 0 and 5),
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists email_auth_challenges_user_idx on public.email_auth_challenges(user_id, created_at desc);
alter table public.email_auth_challenges enable row level security;
revoke all on public.email_auth_challenges from anon, authenticated;
grant all on public.email_auth_challenges to service_role;

create table if not exists public.email_auth_send_limits (
  user_id uuid primary key references auth.users(id) on delete cascade,
  sent_at timestamptz not null
);
alter table public.email_auth_send_limits enable row level security;
revoke all on public.email_auth_send_limits from anon, authenticated;
grant all on public.email_auth_send_limits to service_role;

-- Claim the shared 60-second send window atomically, across starts and resends.
create or replace function public.claim_email_auth_send(p_user_id uuid, p_now timestamptz default now())
returns boolean language plpgsql security definer set search_path = '' as $$
declare changed integer;
begin
  insert into public.email_auth_send_limits(user_id, sent_at) values (p_user_id, p_now)
  on conflict (user_id) do update set sent_at = excluded.sent_at
    where public.email_auth_send_limits.sent_at <= p_now - interval '60 seconds';
  get diagnostics changed = row_count;
  return changed = 1;
end;
$$;
revoke all on function public.claim_email_auth_send(uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.claim_email_auth_send(uuid, timestamptz) to service_role;

-- Serialize verification attempts and consume a valid code exactly once.
create or replace function public.consume_email_auth_otp(p_id uuid, p_otp_hash text, p_now timestamptz default now())
returns table (valid boolean, locked boolean, session_ciphertext text, session_iv text, session_tag text, user_id uuid, return_to text)
language plpgsql security definer set search_path = '' as $$
declare challenge public.email_auth_challenges%rowtype;
begin
  select * into challenge from public.email_auth_challenges where id = p_id for update;
  if not found or challenge.used_at is not null or challenge.expires_at <= p_now then
    return query select false, false, null::text, null::text, null::text, null::uuid, null::text; return;
  end if;
  if challenge.attempts >= 5 then
    return query select false, true, null::text, null::text, null::text, null::uuid, null::text; return;
  end if;
  if challenge.otp_hash <> p_otp_hash then
    update public.email_auth_challenges set attempts = attempts + 1 where id = p_id;
    return query select false, challenge.attempts + 1 >= 5, null::text, null::text, null::text, null::uuid, null::text; return;
  end if;
  update public.email_auth_challenges set used_at = p_now where id = p_id;
  return query select true, false, challenge.session_ciphertext, challenge.session_iv, challenge.session_tag, challenge.user_id, challenge.return_to;
end;
$$;
revoke all on function public.consume_email_auth_otp(uuid, text, timestamptz) from public, anon, authenticated;
grant execute on function public.consume_email_auth_otp(uuid, text, timestamptz) to service_role;
