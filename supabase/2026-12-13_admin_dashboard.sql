-- Private admin dashboard (PREVIEW branch: admin-dashboard-preview).
-- ADDITIVE ONLY: one new table + admin-only RPCs. Nothing on the live site references them; the existing RLS on
-- analytics_events / newsletter_subscribers / contact_messages is NOT changed (admins read through the RPC only).
--
-- Access model: public.admin_users holds the allowed auth user ids. Every RPC checks auth.uid() against it SERVER-SIDE
-- (never a client-supplied email) and raises for everyone else. EXECUTE is revoked from public and anon.
-- To add/remove an admin later: insert/delete a row in admin_users with the SQL editor or the Management API.
--
-- Rollback:  drop function public.admin_dashboard(int); drop function public.is_admin(); drop table public.admin_users;

create table if not exists public.admin_users (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  note       text,
  created_at timestamptz not null default now()
);
alter table public.admin_users enable row level security;
-- RLS on and NO policies + no grants: browsers (anon/authenticated) cannot read or write this table at all.
revoke all on public.admin_users from anon, authenticated;

-- Seed: Erik's account, looked up server-side by its confirmed email (idempotent).
insert into public.admin_users (user_id, note)
select id, 'owner (erik.le927@gmail.com)' from auth.users
where lower(email) = 'erik.le927@gmail.com' and email_confirmed_at is not null
on conflict (user_id) do nothing;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admin_users where user_id = (select auth.uid()));
$$;
revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

-- One call returns every dashboard metric as JSON. p_days: 7, 30, 90, or 0 = all time. Days are America/New_York days.
-- Members/sign-ups come from auth.users (+ user_metadata utm/referrer), traffic from analytics_events (cookieless;
-- "visitors" = distinct per-tab session ids), newsletter/contact from their tables (counts only, never emails/messages).
create or replace function public.admin_dashboard(p_days int default 30)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_tz     constant text := 'America/New_York';
  v_all    boolean := (p_days = 0);
  v_today  date := (now() at time zone 'America/New_York')::date;
  v_first  date;
  v_start  date;
  v_dstart date;
  v_from   timestamptz;
  j_members jsonb; j_news jsonb; j_traffic jsonb; j_src jsonb; j_disc jsonb;
  n_total int; n_conf int; n_new int; n_sessions int; n_direct int;
  d_cnt bigint; d_users bigint; d_ver jsonb;
begin
  if not public.is_admin() then
    raise exception 'not found' using errcode = '42501';
  end if;
  if p_days is null or p_days not in (0, 7, 30, 90) then
    raise exception 'invalid range' using errcode = '22023';
  end if;

  select least(
           coalesce((select min(created_at at time zone 'America/New_York')::date from auth.users), v_today),
           coalesce((select min(created_at at time zone 'America/New_York')::date from public.analytics_events), v_today))
    into v_first;
  v_start  := case when v_all then v_first else v_today - (p_days - 1) end;
  v_dstart := greatest(v_start, v_today - 119);      -- daily charts show at most the last 120 days
  v_from   := case when v_all then '-infinity'::timestamptz else (v_start::timestamp at time zone 'America/New_York') end;

  -- ---------- members ----------
  select count(*), count(email_confirmed_at), count(*) filter (where created_at >= v_from)
    into n_total, n_conf, n_new from auth.users;
  j_members := jsonb_build_object(
    'total', n_total, 'confirmed', n_conf, 'new_in_range', n_new,
    'daily', (select coalesce(jsonb_agg(jsonb_build_object('d', g.d::date, 'n', coalesce(c.n, 0)) order by g.d), '[]'::jsonb)
              from generate_series(v_dstart::timestamp, v_today::timestamp, interval '1 day') g(d)
              left join (select (created_at at time zone 'America/New_York')::date d, count(*) n from auth.users
                         where created_at >= v_from group by 1) c on c.d = g.d::date),
    'weekly', (select coalesce(jsonb_agg(jsonb_build_object('d', g.d::date, 'n', coalesce(c.n, 0)) order by g.d), '[]'::jsonb)
               from generate_series(date_trunc('week', v_start::timestamp), date_trunc('week', v_today::timestamp), interval '1 week') g(d)
               left join (select date_trunc('week', created_at at time zone 'America/New_York') d, count(*) n from auth.users
                          where created_at >= v_from group by 1) c on c.d = g.d),
    'monthly', (select coalesce(jsonb_agg(jsonb_build_object('d', g.d::date, 'n', coalesce(c.n, 0)) order by g.d), '[]'::jsonb)
                from generate_series(date_trunc('month', v_start::timestamp), date_trunc('month', v_today::timestamp), interval '1 month') g(d)
                left join (select date_trunc('month', created_at at time zone 'America/New_York') d, count(*) n from auth.users
                           where created_at >= v_from group by 1) c on c.d = g.d));

  -- ---------- newsletter ----------
  j_news := (select jsonb_build_object(
      'active', count(*) filter (where unsubscribed_at is null),
      'total', count(*),
      'new_in_range', count(*) filter (where created_at >= v_from),
      'unsubscribed_in_range', count(*) filter (where unsubscribed_at >= v_from),
      'by_source', coalesce((select jsonb_agg(jsonb_build_object('source', s.source, 'n', s.n) order by s.n desc)
                             from (select source, count(*) n from public.newsletter_subscribers
                                   where created_at >= v_from group by 1) s), '[]'::jsonb))
    from public.newsletter_subscribers);

  -- ---------- traffic (analytics_events) ----------
  select count(distinct session_id) into n_sessions from public.analytics_events where event = 'page_view' and created_at >= v_from;
  select count(distinct session_id) into n_direct from public.analytics_events e
   where e.event = 'page_view' and e.created_at >= v_from
     and not exists (select 1 from public.analytics_events r where r.session_id = e.session_id and r.referrer is not null and r.created_at >= v_from);
  j_traffic := jsonb_build_object(
    'views', (select count(*) from public.analytics_events where event = 'page_view' and created_at >= v_from),
    'visitors', n_sessions,
    'direct_sessions', n_direct,
    'daily', (select coalesce(jsonb_agg(jsonb_build_object('d', g.d::date, 'views', coalesce(c.v, 0), 'visitors', coalesce(c.u, 0)) order by g.d), '[]'::jsonb)
              from generate_series(v_dstart::timestamp, v_today::timestamp, interval '1 day') g(d)
              left join (select (created_at at time zone 'America/New_York')::date d, count(*) v, count(distinct session_id) u
                         from public.analytics_events where event = 'page_view' and created_at >= v_from group by 1) c on c.d = g.d::date),
    'top_pages', (select coalesce(jsonb_agg(t order by t.views desc, t.path), '[]'::jsonb) from (
                    select path, count(*) views, count(distinct session_id) visitors from public.analytics_events
                    where event = 'page_view' and created_at >= v_from group by path order by 2 desc, 1 limit 15) t),
    'top_counties', (select coalesce(jsonb_agg(t order by t.views desc, t.path), '[]'::jsonb) from (
                    select path, count(*) views, count(distinct session_id) visitors from public.analytics_events
                    where event = 'page_view' and created_at >= v_from and path like '/khu-vuc/%' and path <> '/khu-vuc/' group by path
                    order by 2 desc, 1 limit 15) t),
    'referrers', (select coalesce(jsonb_agg(t order by t.sessions desc, t.host), '[]'::jsonb) from (
                    select split_part(split_part(referrer, '://', 2), '/', 1) host, count(distinct session_id) sessions
                    from public.analytics_events where event = 'page_view' and created_at >= v_from and referrer is not null
                    group by 1 order by 2 desc, 1 limit 15) t),
    'utm', (select coalesce(jsonb_agg(t order by t.sessions desc), '[]'::jsonb) from (
                    select coalesce(utm_source, '') source, coalesce(utm_medium, '') medium, coalesce(utm_campaign, '') campaign,
                           count(distinct session_id) sessions,
                           count(*) filter (where event = 'signup_completed') signups
                    from public.analytics_events where created_at >= v_from and utm_source is not null
                    group by 1, 2, 3 order by 4 desc limit 15) t),
    'events', (select coalesce(jsonb_object_agg(event, n), '{}'::jsonb) from (
                    select event, count(*) n from public.analytics_events where created_at >= v_from group by 1) t));

  -- ---------- sign-ups by source (from user_metadata saved at sign-up) ----------
  j_src := (select coalesce(jsonb_agg(t order by t.signups desc, t.source), '[]'::jsonb) from (
              select case when nullif(raw_user_meta_data ->> 'utm_source', '') is not null then 'utm'
                          when nullif(raw_user_meta_data ->> 'referrer', '') is not null then 'referrer'
                          else 'direct' end kind,
                     coalesce(nullif(raw_user_meta_data ->> 'utm_source', ''),
                              nullif(split_part(split_part(raw_user_meta_data ->> 'referrer', '://', 2), '/', 1), ''), '') source,
                     count(*) signups, count(email_confirmed_at) confirmed
              from auth.users where created_at >= v_from group by 1, 2 order by 3 desc limit 20) t);

  -- ---------- disclaimer agreements (table exists in production but the feature is NOT live yet) ----------
  if to_regclass('public.disclaimer_agreements') is not null then
    execute format('select count(*) filter (where agreed_at >= %L), count(distinct user_id) from public.disclaimer_agreements', v_from) into d_cnt, d_users;
    execute 'select coalesce(jsonb_agg(jsonb_build_object(''version'', version, ''n'', n)), ''[]''::jsonb) from (select version, count(*) n from public.disclaimer_agreements group by 1 order by 2 desc limit 10) t' into d_ver;
    j_disc := jsonb_build_object('exists', true, 'agreements_in_range', d_cnt, 'members_agreed', d_users, 'versions', d_ver);
  else
    j_disc := jsonb_build_object('exists', false, 'agreements_in_range', 0, 'members_agreed', 0, 'versions', '[]'::jsonb);
  end if;

  return jsonb_build_object(
    'range', jsonb_build_object('days', p_days, 'from', case when v_all then null else v_start end, 'to', v_today, 'tz', v_tz,
                                'daily_from', v_dstart, 'generated_at', now()),
    'members', j_members, 'newsletter', j_news, 'traffic', j_traffic, 'signup_sources', j_src, 'disclaimer', j_disc,
    'contact', jsonb_build_object('new_in_range', (select count(*) from public.contact_messages where created_at >= v_from)));
end $$;
revoke all on function public.admin_dashboard(int) from public, anon;
grant execute on function public.admin_dashboard(int) to authenticated;
