-- Apply after monthly_v3, before the new office UI. No additional clinical grants.
begin;
create function public.rc_monthly_opening(p_month date,p_batch jsonb default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 result jsonb; directory jsonb; item jsonb; clean_batch jsonb:='[]';
 can_read boolean;
begin
 result:=public.rc_monthly_office(p_month,null); -- existing administrator gate
 select exists(select from rcst.permission where actor=auth.uid() and capability='manage') into can_read;
 select coalesce(jsonb_agg(p || case p->>'role'
 when 'staff' then jsonb_build_object('account',case
   when u.id is null or u.deleted_at is not null or u.banned_until>now() then 'blocked'
   when not exists(select from rcst.permission where actor=u.id and capability='clinical') then 'noAccess'
   when u.last_sign_in_at is null or u.email_confirmed_at is null then 'new'
   when l.activated_at is null then 'check' else 'ready' end)
 when 'resident' then jsonb_build_object('report',case when can_read and g.id is not null then
   jsonb_build_object('id',g.id,'at',coalesce(g.read_at,b.exported_at),'imported',b.imported_at,'found',g.found,'missing',g.missing_fields) end)
 else '{}'::jsonb end order by ord),'[]') into directory
 from jsonb_array_elements(result->'people') with ordinality as people(p,ord)
 left join auth.users u on u.id=(p->>'id')::uuid and p->>'role'='staff'
 left join private.resident_invite_lifecycle l on l.user_id=u.id
 left join rcst.current_report c on can_read and p->>'role'='resident' and c.resident_id=(p->>'id')::uuid and c.month=p_month
 left join rcst.report g on g.id=c.report_id and g.month=c.month and g.resident_id=c.resident_id
 left join rcst.batch b on b.id=g.batch_id;
 if p_batch is not null then
  for item in select value from jsonb_array_elements(p_batch) loop
   if exists(select from jsonb_array_elements_text(item->'roster') r(id) where not exists
    (select from jsonb_array_elements(directory) d where d->>'id'=r.id and d->>'role'='staff'
       and d->>'account' in ('ready','check') and d->>'account'=item->'states'->>r.id))
    or not exists(select from jsonb_array_elements(directory) d where d->>'role'='resident'
       and d->>'id'=item->>'resident' and (d#>>'{report,id}') is not distinct from (item->>'reportId'))
    then raise exception 'refresh office'; end if;
   clean_batch:=clean_batch||jsonb_build_array(item-'states'-'reportId');
  end loop;
  result:=public.rc_monthly_office(p_month,clean_batch);
 end if;
 return result||jsonb_build_object('people',directory,'canRead',can_read);
end $$;
revoke all on function public.rc_monthly_opening(date,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.rc_monthly_opening(date,jsonb) to authenticated;
commit;
