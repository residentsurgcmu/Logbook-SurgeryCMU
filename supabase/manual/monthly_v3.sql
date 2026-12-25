-- Staged only. Requires conference_v32 and RCST 4G. No clinical permission is added here.
begin;
set local lock_timeout='3s';
create table private.rc_rotation_alias (
  source_name text not null, resident_id uuid not null references public.resident_profiles(user_id),
  primary key(source_name), unique(resident_id)
);
alter table private.rc_rotation_alias enable row level security;
revoke all on private.rc_rotation_alias from public,anon,authenticated,service_role;

create function public.rc_monthly_office(p_month date, p_batch jsonb default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  item jsonb; people jsonb; existing jsonb; created integer:=0;
begin
 if not exists(select from public.resident_user_roles u join public.resident_profiles p using(user_id)
   where u.user_id=auth.uid() and u.role='admin' and u.active and p.active
   and private.resident_account_active() and not exists(select from private.rc_test_accounts t where t.user_id=u.user_id))
 then raise exception 'office denied'; end if;
 if p_month is null or not isfinite(p_month) or extract(day from p_month)<>1 then raise exception 'invalid month'; end if;
 if p_batch is not null then
   if jsonb_typeof(p_batch)<>'array' or jsonb_array_length(p_batch) not between 1 and 150 then raise exception 'invalid batch'; end if;
   -- Keep single-round writers and simultaneous previews from racing this check.
   lock table public.rc_monthly_rounds in share row exclusive mode;
 end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',u.user_id,'name',p.full_name,'role',u.role,'year',p.pgy,
   'unit',d.unit_name,'alias',a.source_name) order by p.full_name),'[]'::jsonb) into people
 from public.resident_user_roles u join public.resident_profiles p using(user_id)
 left join public.resident_staff_directory d on d.auth_user_id=u.user_id and d.active and u.role='staff'
 left join private.rc_rotation_alias a on a.resident_id=u.user_id and u.role='resident'
 where u.active and p.active and not exists(select from private.rc_test_accounts t where t.user_id=u.user_id)
 and (u.role in ('resident','admin') or (u.role='staff' and d.auth_user_id is not null));
 for item in select value from jsonb_array_elements(p_batch) loop
   if not (people @> jsonb_build_array(jsonb_build_object('id',item->>'resident','role','resident')))
    or nullif(btrim(item->>'unit'),'') is null or length(item->>'unit')>80
    or jsonb_typeof(item->'roster') is distinct from 'array'
    or not coalesce((item->'roster') ? (item->>'coordinator'),false)
    or not exists(select from jsonb_array_elements(people) p where p->>'id'=item->>'education' and p->>'role' in ('admin','staff'))
    or exists(select from jsonb_array_elements_text(item->'roster') a(id) where not
       (people @> jsonb_build_array(jsonb_build_object('id',a.id,'role','staff'))))
   then raise exception 'invalid assignment'; end if;
   if exists(select from public.rc_monthly_rounds where resident_id=(item->>'resident')::uuid and month=p_month)
   then raise exception 'round already exists'; end if;
   perform public.rc_monthly_record(null,'create',item || jsonb_build_object('month',p_month));
   created:=created+1;
 end loop;
 select coalesce(jsonb_agg(jsonb_build_object('id',r.id,'resident',r.resident_id,'unit',r.unit,'stage',r.stage,
 'roster',r.roster,'coordinator',r.coordinator,'signed',array(
    select author from public.rc_monthly_sheets s where s.round_id=r.id
    union select member from public.rc_monthly_acceptances a where a.round_id=r.id and a.revision=r.revision
 )) order by r.unit,r.id),'[]'::jsonb) into existing from public.rc_monthly_rounds r where r.month=p_month
 and exists(select from jsonb_array_elements(people) p where p->>'role'='resident' and (p->>'id')::uuid=r.resident_id);
 return jsonb_build_object('people',people,'opened',existing,'created',created);
end $$;
revoke all on function public.rc_monthly_office(date,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.rc_monthly_office(date,jsonb) to authenticated;
-- Staff still need an explicit clinical grant, active role, assignment, stage and current revision.
grant execute on function public.rcst_open_logbook(uuid,integer) to authenticated;
commit;
