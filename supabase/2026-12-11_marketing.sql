-- Bất Động Sản USA: marketing tables (applied 2026-12-11 through the Management API).
-- analytics_events, newsletter_subscribers, contact_messages: browsers may INSERT only (no select/update/delete).
-- Reading is done with the service role / Management API (scripts/analytics_report.py, scripts/export_newsletter.py).

-- ---------- analytics (cookieless) ----------
create table if not exists public.analytics_events (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  event text not null,
  path text,
  referrer text,
  utm_source text, utm_medium text, utm_campaign text, utm_content text, utm_term text,
  session_id text,
  user_id uuid references auth.users(id) on delete set null,
  lang text,
  constraint ae_event check (event in ('page_view','signup_started','signup_completed','email_confirmed','property_saved','newsletter_subscribed','contact_sent')),
  constraint ae_path check (path is null or char_length(path) <= 200),
  constraint ae_referrer check (referrer is null or char_length(referrer) <= 300),
  constraint ae_utm check (coalesce(char_length(utm_source),0) <= 100 and coalesce(char_length(utm_medium),0) <= 100
    and coalesce(char_length(utm_campaign),0) <= 100 and coalesce(char_length(utm_content),0) <= 100 and coalesce(char_length(utm_term),0) <= 100),
  constraint ae_session check (session_id is null or session_id ~ '^[A-Za-z0-9_-]{8,64}$'),
  constraint ae_lang check (lang is null or lang in ('vi','en'))
);
create index if not exists analytics_events_created_at_idx on public.analytics_events (created_at);
create index if not exists analytics_events_event_idx on public.analytics_events (event, created_at);
alter table public.analytics_events enable row level security;
revoke all on public.analytics_events from anon, authenticated;
grant insert (event, path, referrer, utm_source, utm_medium, utm_campaign, utm_content, utm_term, session_id, user_id, lang)
  on public.analytics_events to anon, authenticated;
drop policy if exists ae_insert_anon on public.analytics_events;
create policy ae_insert_anon on public.analytics_events for insert to anon with check (user_id is null);
drop policy if exists ae_insert_auth on public.analytics_events;
create policy ae_insert_auth on public.analytics_events for insert to authenticated
  with check (user_id is null or user_id = (select auth.uid()));

-- ---------- newsletter ----------
create table if not exists public.newsletter_subscribers (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  email text not null,
  source text not null default 'form',
  lang text,
  user_id uuid references auth.users(id) on delete set null,
  unsubscribe_token uuid not null default gen_random_uuid(),
  unsubscribed_at timestamptz,
  constraint ns_email check (char_length(email) between 3 and 254 and email = lower(email) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  constraint ns_source check (source in ('form','footer','home','signup')),
  constraint ns_lang check (lang is null or lang in ('vi','en'))
);
create unique index if not exists newsletter_subscribers_email_key on public.newsletter_subscribers (email);
create unique index if not exists newsletter_subscribers_token_key on public.newsletter_subscribers (unsubscribe_token);
alter table public.newsletter_subscribers enable row level security;
revoke all on public.newsletter_subscribers from anon, authenticated;
grant insert (email, source, lang) on public.newsletter_subscribers to anon, authenticated;
drop policy if exists ns_insert on public.newsletter_subscribers;
create policy ns_insert on public.newsletter_subscribers for insert to anon, authenticated
  with check (source in ('form','footer','home') and unsubscribed_at is null and user_id is null);

-- One-click unsubscribe: flips only the row with this token. Returns true if a row was unsubscribed (or already was).
create or replace function public.newsletter_unsubscribe(p_token uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare n int;
begin
  if p_token is null then return false; end if;
  update public.newsletter_subscribers set unsubscribed_at = coalesce(unsubscribed_at, now())
   where unsubscribe_token = p_token;
  get diagnostics n = row_count;
  return n > 0;
end $$;
revoke all on function public.newsletter_unsubscribe(uuid) from public;
grant execute on function public.newsletter_unsubscribe(uuid) to anon, authenticated;

-- Sign-up opt-in: when an account's email is confirmed and it ticked the box, add it to the list.
create or replace function public.newsletter_from_signup()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.email_confirmed_at is not null
     and (tg_op = 'INSERT' or old.email_confirmed_at is null)
     and coalesce(new.raw_user_meta_data->>'newsletter_opt_in', 'false') = 'true'
     and new.email is not null then
    insert into public.newsletter_subscribers (email, source, lang, user_id)
    values (lower(new.email), 'signup',
            case when new.raw_user_meta_data->>'signup_lang' in ('vi','en') then new.raw_user_meta_data->>'signup_lang' end,
            new.id)
    on conflict (email) do update set user_id = excluded.user_id
      where public.newsletter_subscribers.unsubscribed_at is null;
  end if;
  return new;
end $$;
revoke all on function public.newsletter_from_signup() from public, anon, authenticated;
drop trigger if exists newsletter_from_signup on auth.users;
create trigger newsletter_from_signup after insert or update of email_confirmed_at on auth.users
  for each row execute function public.newsletter_from_signup();

-- ---------- contact form ----------
create table if not exists public.contact_messages (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  name text,
  email text not null,
  message text not null,
  lang text,
  user_id uuid references auth.users(id) on delete set null,
  handled_at timestamptz,
  constraint cm_name check (name is null or char_length(name) <= 100),
  constraint cm_email check (char_length(email) between 3 and 254 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  constraint cm_message check (char_length(message) between 1 and 5000),
  constraint cm_lang check (lang is null or lang in ('vi','en'))
);
alter table public.contact_messages enable row level security;
revoke all on public.contact_messages from anon, authenticated;
grant insert (name, email, message, lang, user_id) on public.contact_messages to anon, authenticated;
drop policy if exists cm_insert_anon on public.contact_messages;
create policy cm_insert_anon on public.contact_messages for insert to anon with check (user_id is null and handled_at is null);
drop policy if exists cm_insert_auth on public.contact_messages;
create policy cm_insert_auth on public.contact_messages for insert to authenticated
  with check ((user_id is null or user_id = (select auth.uid())) and handled_at is null);

-- ---------- reporting view (service role only) ----------
create or replace view public.analytics_daily with (security_invoker = true) as
  select date_trunc('day', created_at at time zone 'America/New_York')::date as day_et, event,
         count(*) as events, count(distinct session_id) as sessions
    from public.analytics_events group by 1, 2;
revoke all on public.analytics_daily from anon, authenticated;

-- Subscribe without a 409 for emails already on the list (and without revealing whether they were).
-- ON CONFLICT needs SELECT on the email column, which browsers must not have, so this runs as SECURITY DEFINER
-- and only ever inserts one row with a whitelisted source/lang. An unsubscribed email stays unsubscribed.
create or replace function public.newsletter_subscribe(p_email text, p_source text default 'form', p_lang text default 'vi')
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_source is null or p_source not in ('form', 'footer', 'home') then p_source := 'form'; end if;
  if p_lang is null or p_lang not in ('vi', 'en') then p_lang := 'vi'; end if;
  p_email := lower(btrim(coalesce(p_email, '')));
  if length(p_email) not between 3 and 254 or p_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception 'invalid email' using errcode = '22023';
  end if;
  insert into public.newsletter_subscribers (email, source, lang)
  values (lower(btrim(coalesce(p_email, ''))), p_source, p_lang)
  on conflict (email) do nothing;
end $$;
revoke all on function public.newsletter_subscribe(text, text, text) from public;
grant execute on function public.newsletter_subscribe(text, text, text) to anon, authenticated;
