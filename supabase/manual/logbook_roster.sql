-- Apply after logbook_pilot.sql. Load the private reference separately.
begin;
create table private.rc_logbook_roster (
  singleton boolean primary key default true check (singleton),
  payload text not null check (octet_length(payload) between 1 and 250000
    and encode(sha256(convert_to(payload,'UTF8')),'hex') =
    '0e94acd0f1b40c402d84a93d8ada7aa27c0435d6abe3d4936b4696c6359a6b05')
);
alter table private.rc_logbook_roster enable row level security;
revoke all on private.rc_logbook_roster from public,anon,authenticated,service_role;

create function public.rc_my_logbook_roster() returns json
language plpgsql volatile security definer set search_path='' as $$
begin
  if public.rc_my_logbook_pilot() is distinct from true or not exists (
    select 1 from auth.users where id=auth.uid() and deleted_at is null
      and (banned_until is null or banned_until<=now())
  ) then raise exception 'pilot required' using errcode='42501'; end if;
  perform set_config('response.headers','[{"Cache-Control":"private, no-store"}]',true);
  return (select json_build_object('owner',auth.uid(),'payload',r.payload)
    from private.rc_logbook_roster r where singleton);
end $$;
revoke all on function public.rc_my_logbook_roster() from public,anon,authenticated,service_role;
grant execute on function public.rc_my_logbook_roster() to authenticated;
commit;
