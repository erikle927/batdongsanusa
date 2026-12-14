-- Disclaimer & Terms of Use agreement record. LIVE with v1.0 (2026-12-13). Version strings: letters/digits/._- (e.g. '1.0').
-- ADDITIVE ONLY: a new table, its RLS policies and one RPC. Nothing on the live site references them, so applying
-- this cannot change production behaviour. The server-side enforcement trigger is NOT here: see
-- supabase/2026-12-13_disclaimer_enforce.sql (held back until Erik approves go-live).
--
-- Rollback:  drop function public.record_disclaimer_agreement(text, timestamptz);  drop table public.disclaimer_agreements;

create table if not exists public.disclaimer_agreements (
  id          bigint generated always as identity primary key,
  user_id     uuid not null references auth.users (id) on delete cascade,
  version     text not null,
  agreed_at   timestamptz not null default now(),
  user_agent  text,
  -- (existing installs: alter table public.disclaimer_agreements drop constraint da_version, then add the constraint below)
  constraint da_version check (version ~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,39}$'),
  constraint da_user_agent check (user_agent is null or char_length(user_agent) <= 300),
  constraint da_one_per_version unique (user_id, version)
);
create index if not exists da_user_agreed_idx on public.disclaimer_agreements (user_id, agreed_at desc);

alter table public.disclaimer_agreements enable row level security;
-- Append-only record: signed-in users may INSERT and SELECT their own rows; no update/delete; anon gets nothing.
revoke all on public.disclaimer_agreements from anon, authenticated;
grant select, insert (user_id, version, agreed_at, user_agent) on public.disclaimer_agreements to authenticated;

drop policy if exists da_select_own on public.disclaimer_agreements;
create policy da_select_own on public.disclaimer_agreements
  for select to authenticated using (user_id = (select auth.uid()));

drop policy if exists da_insert_own on public.disclaimer_agreements;
create policy da_insert_own on public.disclaimer_agreements
  for insert to authenticated with check (user_id = (select auth.uid()));

-- RPC the site calls when someone agrees (or when a freshly confirmed account's sign-up metadata already carries the
-- agreement). The user id and the user agent come from the server, not from the caller. Safe to call twice.
-- p_agreed_at is only honoured when it is within the last 30 days and not in the future (sign-up -> email confirmation).
create or replace function public.record_disclaimer_agreement(p_version text, p_agreed_at timestamptz default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  ua  text := left(coalesce(current_setting('request.headers', true)::json ->> 'user-agent', ''), 300);
  ts  timestamptz := now();
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '28000';
  end if;
  if p_version is null or p_version !~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,39}$' then
    raise exception 'invalid version' using errcode = '22023';
  end if;
  if p_agreed_at is not null and p_agreed_at <= now() and p_agreed_at >= now() - interval '30 days' then
    ts := p_agreed_at;
  end if;
  insert into public.disclaimer_agreements (user_id, version, agreed_at, user_agent)
  values (uid, p_version, ts, nullif(ua, ''))
  on conflict (user_id, version) do nothing;
end $$;
revoke all on function public.record_disclaimer_agreement(text, timestamptz) from public;
grant execute on function public.record_disclaimer_agreement(text, timestamptz) to authenticated;

-- Only signed-in users may call the RPC (Supabase grants execute to anon by default on new functions).
revoke execute on function public.record_disclaimer_agreement(text, timestamptz) from anon;
