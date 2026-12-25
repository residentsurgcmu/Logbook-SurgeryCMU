begin;
set local lock_timeout='3s';
set local search_path=pg_catalog;
do $guard$
declare f record;
begin
 for f in select * from (values
    ('private.resident_seat_context(uuid,text)','51cefccb8b14224b80ea8fdae0f7a05a'),
    ('public.admin_list_seat_configs()','412454576fe8d9b989bdf390ef14ba23'),
    ('public.admin_record_missing_round_attendance(uuid,uuid,timestamp with time zone,text)','c19b4e6cc936bd11f67767e414954e68'),
    ('public.admin_seat_report(uuid)','733269525309f587a4c84df4d70e7e30'),
    ('public.get_resident_seat_map(uuid)','4fda9c7f7afeae2e2f093d8302def676'),
    ('public.list_seat_requests(uuid)','681bc1f354534a9b3b9fb729fb27a9fd'),
    ('public.rc_admin_home_v2(date)','d7aa80fc38ebce0c34f8601c6c80189d'),
    ('public.staff_set_resident_seat(uuid,uuid,text)','b4d2ef3e1f8dff23680397a459cf8ebc')
 ) baseline(signature,body_hash) loop
   if not exists(select from pg_proc where oid=f.signature::regprocedure and prosecdef and md5(prosrc)=f.body_hash)
   then raise exception 'Unexpected function definition: %',f.signature; end if;
 end loop;
end $guard$;
-- Conference Center V3.2. Only the two verified Admin Home identities seed the Test registry.
create table private.rc_test_accounts (user_id uuid primary key);
alter table private.rc_test_accounts enable row level security;
revoke all on private.rc_test_accounts from public,anon,authenticated,service_role;
insert into private.rc_test_accounts select user_id from public.resident_profiles
where md5(user_id::text) in ('3d5735ffd3aca62d303db86816575792','949ccf95fc5c2416d15f9afae8367cdc');
do $$begin
 if (select count(*) from private.rc_test_accounts) <> 2 then raise exception 'Verify the two confirmed RC test identities'; end if;
end$$;
create function private.rc_is_test(subject uuid) returns boolean language sql stable set search_path='' as $$
 select exists(select from private.rc_test_accounts where user_id=subject)
$$;
revoke all on function private.rc_is_test(uuid) from public,anon,authenticated,service_role;

create function public.admin_round_test_ids() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not coalesce(private.resident_can_view_seat_report(),false) then raise exception 'Active Admin account required' using errcode='42501'; end if;
 return jsonb_build_object('testIds',coalesce((select jsonb_agg(user_id order by user_id) from private.rc_test_accounts),'[]'::jsonb));
end $$;
revoke all on function public.admin_round_test_ids() from public,anon,authenticated,service_role;
grant execute on function public.admin_round_test_ids() to authenticated;

-- Preserve the original guarded seat report for Admin only.
do $$
declare old_sql text:=pg_get_functiondef('public.admin_seat_report(uuid)'::regprocedure);
begin
 if strpos(old_sql,'private.resident_can_view_seat_report()')=0 or strpos(old_sql,'FUNCTION public.admin_seat_report(')=0 then raise exception 'Unexpected admin report'; end if;
 execute replace(old_sql,'FUNCTION public.admin_seat_report(','FUNCTION private.v32_original_seat_report(');
end $$;
revoke all on function private.v32_original_seat_report(uuid) from public,anon,authenticated,service_role;
create or replace function public.admin_original_seat_report(p_session_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if not coalesce(private.resident_can_view_seat_report(),false) then raise exception 'Active Admin account required' using errcode='42501'; end if;
 return private.v32_original_seat_report(p_session_id);
end $$;
revoke all on function public.admin_original_seat_report(uuid) from public,anon,authenticated,service_role;
grant execute on function public.admin_original_seat_report(uuid) to authenticated;
-- Modify only exact, unique anchors. Preserve function identity, ACL and role guards.
create function private.v32_edit(fn regprocedure, anchor text, replacement text)
returns void language plpgsql set search_path=pg_catalog as $$
declare ddl text:=pg_get_functiondef(fn);
begin
 if (select not prosecdef from pg_proc where oid=fn) or length(ddl)-length(replace(ddl,anchor,'')) <> length(anchor)
 then raise exception 'Unexpected definition of % near %',fn,anchor; end if;
 execute replace(ddl,anchor,replacement);
end $$;
revoke all on function private.v32_edit(regprocedure,text,text) from public,anon,authenticated,service_role;
select private.v32_edit('public.rc_admin_home_v2(date)',
  $a$md5(p.user_id::text) in ('3d5735ffd3aca62d303db86816575792','949ccf95fc5c2416d15f9afae8367cdc')$a$,
  $a$private.rc_is_test(p.user_id)$a$);
select private.v32_edit('public.rc_admin_home_v2(date)',
  $a$where a.role_at_check_in='resident'$a$,
  $a$where a.role_at_check_in='resident' and not private.rc_is_test(a.user_id)$a$);
select private.v32_edit('public.get_resident_seat_map(uuid)',
  $a$where p.active$a$,
  $a$where p.active and not private.rc_is_test(p.user_id)$a$);
select private.v32_edit('public.get_resident_seat_map(uuid)',
  $a$and r.active and p.active)$a$,
  $a$and r.active and p.active and not private.rc_is_test(p.user_id))$a$);
select private.v32_edit('public.get_resident_seat_map(uuid)',
  $a$and t.role_at_check_in = 'resident')$a$,
  $a$and t.role_at_check_in = 'resident' and not private.rc_is_test(t.user_id))$a$);
select private.v32_edit('public.get_resident_seat_map(uuid)',
  $a$and a.released_at is null)$a$,
  $a$and a.released_at is null and not private.rc_is_test(a.user_id))$a$);
select private.v32_edit('public.get_resident_seat_map(uuid)',
  $a$case when a.user_id is null then null else$a$,
  $a$case when a.user_id is null or private.rc_is_test(a.user_id) then null else$a$);
select private.v32_edit('public.get_resident_seat_map(uuid)',
  $a$(h.seat_code is not null)$a$,
  $a$(h.seat_code is not null or (c.now_ts <= c.effective_end and private.rc_is_test(a.user_id)))$a$);
select private.v32_edit('public.get_resident_seat_map(uuid)',
  $a$'in_room', v_att is not null$a$,
  $a$'is_test', private.rc_is_test(c.user_id), 'in_room', v_att is not null and not private.rc_is_test(c.user_id)$a$);
select private.v32_edit('public.admin_seat_report(uuid)',
  $a$where p.active;$a$,
  $a$where p.active and not private.rc_is_test(p.user_id);$a$);
select private.v32_edit('public.admin_seat_report(uuid)',
  $a$where t.session_id = p_session_id)$a$,
  $a$where t.session_id = p_session_id and not private.rc_is_test(t.user_id))$a$);
select private.v32_edit('public.admin_seat_report(uuid)',
  $a$where q.session_id = p_session_id)$a$,
  $a$where q.session_id = p_session_id and not private.rc_is_test(q.user_id))$a$);
select private.v32_edit('public.admin_seat_report(uuid)',
  $a$where q.session_id = p_session_id;$a$,
  $a$where q.session_id = p_session_id and not private.rc_is_test(q.user_id);$a$);
select private.v32_edit('public.admin_seat_report(uuid)',
  $a$where s.session_id = p_session_id)$a$,
  $a$where s.session_id = p_session_id and not private.rc_is_test(s.user_id))$a$);
select private.v32_edit('public.admin_seat_report(uuid)',
  $a$and a.released_at is null)$a$,
  $a$and a.released_at is null and not private.rc_is_test(a.user_id))$a$);
select private.v32_edit('public.admin_seat_report(uuid)',
  $a$where e.session_id = p_session_id;$a$,
  $a$where e.session_id = p_session_id and not private.rc_is_test(e.actor_id) and not private.rc_is_test(e.subject_id);$a$);
select private.v32_edit('public.admin_seat_report(uuid)',
  $a$and e.kind = 'certify'$a$,
  $a$and e.kind = 'certify' and not private.rc_is_test(e.actor_id)$a$);
select private.v32_edit('public.admin_list_seat_configs()',
  $a$and a.released_at is null)$a$,
  $a$and a.released_at is null and not private.rc_is_test(a.user_id))$a$);
select private.v32_edit('public.admin_list_seat_configs()',
  $a$and q.state = 'pending')$a$,
  $a$and q.state = 'pending' and not private.rc_is_test(q.user_id))$a$);
select private.v32_edit('public.list_seat_requests(uuid)',
  $a$where q.session_id = p_session_id$a$,
  $a$where q.session_id = p_session_id and not private.rc_is_test(q.user_id)$a$);
select private.v32_edit('public.admin_record_missing_round_attendance(uuid,uuid,timestamp with time zone,text)',
  $a$where r.user_id=p_user_id and r.active$a$,
  $a$where r.user_id=p_user_id and r.active and not private.rc_is_test(r.user_id)$a$);
select private.v32_edit('private.resident_seat_context(uuid,text)',
  $a$select * into v_s from private.resident_seat_session(p_session_id);$a$,
  $a$if p_phase in ('live','report') and private.rc_is_test(v_a.user_id) then raise exception 'Test account: read-only seating'; end if;
  select * into v_s from private.resident_seat_session(p_session_id);$a$);
select private.v32_edit('public.staff_set_resident_seat(uuid,uuid,text)',
  $a$where r.user_id = p_resident_id and r.role$a$,
  $a$where r.user_id = p_resident_id and not private.rc_is_test(r.user_id) and r.role$a$);
drop function private.v32_edit(regprocedure,text,text);
do $guard$
declare f record;
begin
 for f in select * from (values
    ('private.resident_seat_context(uuid,text)','fe70c3fa3af27c9c242b7731ab405c2f'),
    ('public.admin_list_seat_configs()','b95795d10e68b35fb0fc745022331010'),
    ('public.admin_record_missing_round_attendance(uuid,uuid,timestamp with time zone,text)','f397ea9071f1db2e05cb8b8f567ab438'),
    ('public.admin_seat_report(uuid)','1f176eb0e9349b9f08996f8e352f386d'),
    ('public.get_resident_seat_map(uuid)','657178ad3627fa24a0163eaedf564c40'),
    ('public.list_seat_requests(uuid)','c855af0bcbf0f8fb5afd37cb55959b9a'),
    ('public.rc_admin_home_v2(date)','5009c2f6c4cebb2cbf67db4c2cf11b16'),
    ('public.staff_set_resident_seat(uuid,uuid,text)','3be2c3d9a12a31ea00b2fc621a0537f0')
 ) baseline(signature,body_hash) loop
   if not exists(select from pg_proc where oid=f.signature::regprocedure and prosecdef and md5(prosrc)=f.body_hash)
   then raise exception 'Unexpected function definition: %',f.signature; end if;
 end loop;
end $guard$;
notify pgrst,'reload schema';
commit;
