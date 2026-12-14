-- Private Members list for the admin dashboard (PREVIEW branch: members-preview).
-- ADDITIVE ONLY: one new admin-gated function. NO new tables, NO new grants, NO RLS changes.
--
-- public.admin_members() returns one JSON document: {members: [...], newsletter_only: [...], counts: {...}}.
--   * SECURITY DEFINER, search_path = '' ; checks public.is_admin() (auth.uid() in admin_users) SERVER-SIDE and raises
--     'not found' (42501) for everyone else, including signed-in non-admins. EXECUTE is revoked from public/anon, granted to
--     authenticated only (the admin check inside is what actually gates the data).
--   * members: every auth.users row with email, sign-up date, email confirmed, last sign-in, sign-up source (UTM / referrer /
--     landing page saved in user_metadata at sign-up; null when the sign-up did not record it), latest disclaimer agreement
--     (version + date from disclaimer_agreements), and newsletter status (matched by user_id or by email).
--   * newsletter_only: newsletter_subscribers rows with no matching account (no user_id and no auth user with that email).
--   * Never returns passwords, tokens, unsubscribe tokens, user agents, or raw metadata.
--
-- Rollback:  drop function public.admin_members();

create or replace function public.admin_members()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare j_members jsonb; j_news jsonb; n_m int; n_c int; n_n int; n_s int; n_d int;
begin
  if not public.is_admin() then
    raise exception 'not found' using errcode = '42501';
  end if;

  with m as (
    select u.id, u.email, u.created_at, u.email_confirmed_at, u.last_sign_in_at,
           nullif(u.raw_user_meta_data ->> 'utm_source', '')   as utm_source,
           nullif(u.raw_user_meta_data ->> 'utm_medium', '')   as utm_medium,
           nullif(u.raw_user_meta_data ->> 'utm_campaign', '') as utm_campaign,
           nullif(u.raw_user_meta_data ->> 'referrer', '')     as referrer,
           nullif(u.raw_user_meta_data ->> 'landing_page', '') as landing_page,
           nullif(u.raw_user_meta_data ->> 'signup_lang', '')  as signup_lang,
           (select d.version from public.disclaimer_agreements d where d.user_id = u.id order by d.agreed_at desc, d.id desc limit 1) as d_version,
           (select d.agreed_at from public.disclaimer_agreements d where d.user_id = u.id order by d.agreed_at desc, d.id desc limit 1) as d_at,
           (select s.unsubscribed_at is null from public.newsletter_subscribers s
             where s.user_id = u.id or lower(s.email) = lower(u.email) order by (s.user_id = u.id) desc, s.created_at desc limit 1) as news_active,
           (select s.created_at from public.newsletter_subscribers s
             where s.user_id = u.id or lower(s.email) = lower(u.email) order by (s.user_id = u.id) desc, s.created_at desc limit 1) as news_since
      from auth.users u
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'email', email, 'created_at', created_at, 'email_confirmed_at', email_confirmed_at, 'last_sign_in_at', last_sign_in_at,
           'source', case when utm_source is null and referrer is null and landing_page is null then null
                          else jsonb_build_object('utm_source', utm_source, 'utm_medium', utm_medium, 'utm_campaign', utm_campaign,
                                                  'referrer', referrer, 'landing_page', landing_page) end,
           'lang', signup_lang,
           'disclaimer', case when d_version is null then null else jsonb_build_object('version', d_version, 'agreed_at', d_at) end,
           'newsletter', case when news_active is null then 'none' when news_active then 'subscribed' else 'unsubscribed' end,
           'newsletter_since', news_since
         ) order by created_at desc), '[]'::jsonb),
         count(*), count(email_confirmed_at), count(*) filter (where news_active), count(d_version)
    into j_members, n_m, n_c, n_s, n_d
    from m;

  select coalesce(jsonb_agg(jsonb_build_object(
           'email', s.email, 'created_at', s.created_at, 'source', s.source, 'lang', s.lang,
           'status', case when s.unsubscribed_at is null then 'subscribed' else 'unsubscribed' end,
           'unsubscribed_at', s.unsubscribed_at) order by s.created_at desc), '[]'::jsonb), count(*)
    into j_news, n_n
    from public.newsletter_subscribers s
   where s.user_id is null
     and not exists (select 1 from auth.users u where lower(u.email) = lower(s.email));

  return jsonb_build_object(
    'members', j_members, 'newsletter_only', j_news,
    'counts', jsonb_build_object('members', n_m, 'confirmed', n_c, 'members_newsletter', n_s, 'members_agreed', n_d,
                                 'newsletter_only', n_n,
                                 'newsletter_only_active', (select count(*) from jsonb_array_elements(j_news) e where e ->> 'status' = 'subscribed')),
    'generated_at', now());
end $$;
revoke all on function public.admin_members() from public, anon;
grant execute on function public.admin_members() to authenticated;
