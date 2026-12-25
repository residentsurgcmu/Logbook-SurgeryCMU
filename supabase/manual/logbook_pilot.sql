-- Pilot candidate only. Requires conference_v32. No role, invitation or roster changes.
begin;
create function public.rc_my_logbook_pilot() returns boolean
language sql stable security definer set search_path='' as $$
  select exists (
    select 1 from auth.users u
    join public.resident_profiles p on p.user_id = u.id
    join public.resident_user_roles r on r.user_id = u.id
    where u.id = auth.uid() and r.active and r.role='resident'
      and p.active and p.pgy between 1 and 4
      and u.raw_app_meta_data->'rcst_logbook_pilot' = 'true'::jsonb
      and private.rc_is_test(u.id) is false
  )
$$;
revoke all on function public.rc_my_logbook_pilot() from public,anon,authenticated,service_role;
grant execute on function public.rc_my_logbook_pilot() to authenticated;
commit;
