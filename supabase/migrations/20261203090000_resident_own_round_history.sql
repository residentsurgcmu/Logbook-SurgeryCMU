-- Return only the caller's check-ins and the limited conference details needed
-- for personal history. Keep direct session-table access Admin-only.
create function public.my_resident_round_history()
returns table(session_id uuid, checked_in_at timestamptz, conference_name text)
language sql stable security definer set search_path = '' as $$
  select a.session_id, a.checked_in_at, s.conference_name
  from public.resident_round_attendance a
  join public.resident_round_sessions s on s.id = a.session_id
  where a.user_id = (select auth.uid())
    and (select private.resident_account_active())
    and s.cancelled_at is null;
$$;
revoke all on function public.my_resident_round_history() from public, anon, authenticated, service_role;
grant execute on function public.my_resident_round_history() to authenticated;
