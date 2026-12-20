-- ArchBoard shares Supabase Auth with other apps, so it adds no trigger on auth.users for sign-ups. The profile is
-- made the first time someone opens the dashboard or a shared board, by this function.
create function archboard_private.ensure_profile(p_user uuid, p_email text, p_name text, p_avatar text) returns void
language sql security definer set search_path = '' as $$
  insert into archboard.profiles (id, email, full_name, avatar_url)
  values (p_user, lower(p_email), left(coalesce(nullif(trim(p_name), ''), split_part(p_email, '@', 1)), 80),
          case when p_avatar ~ '^https://' and char_length(p_avatar) <= 500 then p_avatar end)
  on conflict (id) do nothing;
$$;

-- Everyone who presses the demo button shares one account. Without this, a visitor could change its password or
-- email and lock out the next one. (The other apps in this project guard their own demo accounts the same way.)
create function archboard_private.protect_demo_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(old.raw_app_meta_data ->> 'app', '') = 'archboard' and coalesce(old.raw_app_meta_data ->> 'demo', '') = 'true' and (
       new.encrypted_password is distinct from old.encrypted_password
    or new.email              is distinct from old.email
    or coalesce(new.email_change, '') <> ''
    or coalesce(new.phone_change, '') <> '') then
    raise exception 'The demo account cannot be changed';
  end if;
  return new;
end $$;
create trigger archboard_protect_demo_user before update on auth.users
  for each row execute function archboard_private.protect_demo_user();

revoke execute on function archboard_private.ensure_profile(uuid, text, text, text), archboard_private.protect_demo_user() from public;
grant execute on function archboard_private.ensure_profile(uuid, text, text, text) to archboard_app;
grant usage on schema archboard_private to supabase_auth_admin;
grant execute on function archboard_private.protect_demo_user() to supabase_auth_admin;
