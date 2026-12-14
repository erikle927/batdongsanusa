-- LIVE since 2026-12-13 (applied right after the v1.0 sign-up form went live). Accepts any well-formed version string.
--
-- Server-side enforcement: reject new sign-ups whose user_metadata lacks the disclaimer agreement.
-- Needs 2026-12-13_disclaimer.sql applied first. Deploy order: new sign-up form live first, then this file.
--
-- Notes
--  * Users created by the admin API / dashboard bypass the check when raw_app_meta_data.disclaimer_waived = 'true'
--    (NOTE: the Auth admin API creates the row BEFORE applying app_metadata, so this waiver never fires there; scripts must pass
--    user_metadata disclaimer_version + a current disclaimer_agreed_at instead)
--    (browsers can never set app_metadata, only user_metadata). Existing users are untouched (INSERT only).
--  * A rejected sign-up surfaces in supabase-js as a generic "Database error saving new user" (HTTP 500).
--    The form already blocks it client-side, so this only stops people calling the API directly.
--  * To change the required version later, edit the pattern below (or accept any well-formed version, as here).
--
-- Rollback:  drop trigger if exists disclaimer_required on auth.users;  drop function if exists public.disclaimer_required();

create or replace function public.disclaimer_required()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  app  jsonb := coalesce(new.raw_app_meta_data, '{}'::jsonb);
  v    text  := meta ->> 'disclaimer_version';
  t    text  := meta ->> 'disclaimer_agreed_at';
begin
  if app ->> 'disclaimer_waived' = 'true' then
    return new;
  end if;
  if v is null or v !~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,39}$' then
    raise exception 'disclaimer_required: you must agree to the Disclaimer and Terms of Use' using errcode = 'P0001';
  end if;
  begin
    if t is null or t::timestamptz > now() + interval '10 minutes' or t::timestamptz < now() - interval '1 day' then
      raise exception 'disclaimer_required: missing or invalid agreement time' using errcode = 'P0001';
    end if;
  exception when invalid_datetime_format or datetime_field_overflow or invalid_text_representation then
    raise exception 'disclaimer_required: missing or invalid agreement time' using errcode = 'P0001';
  end;
  return new;
end $$;

drop trigger if exists disclaimer_required on auth.users;
create trigger disclaimer_required
  before insert on auth.users
  for each row execute function public.disclaimer_required();
