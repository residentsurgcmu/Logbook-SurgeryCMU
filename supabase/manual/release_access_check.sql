-- Read-only. Return only check names and counts. Resolve every nonzero count.
with app as (
  select c.oid,n.nspname,c.relname,c.relrowsecurity
  from pg_class c join pg_namespace n on n.oid=c.relnamespace
  where n.nspname in ('public','private') and c.relkind in ('r','p')
), routines as (
  select p.oid,p.proconfig
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public' and p.prosecdef
), expected(signature,caller) as (values
  ('rc_mailbox(text,uuid,jsonb)','authenticated'),
  ('rc_push_open(uuid)','authenticated'),
  ('rc_monthly_push_device(text,uuid,jsonb)','authenticated'),
  ('rc_push_topics(uuid,text[])','authenticated'),
  ('rc_my_signature_template(boolean)','authenticated'),
  ('rc_my_monthly_documents(uuid)','authenticated'),
  ('rc_monthly_notice_result(uuid)','authenticated'),
  ('rc_resident_monthly_results()','authenticated'),
  ('rc_monthly_record(uuid,text,jsonb)','authenticated'),
  ('rc_elective_office(text,integer)','authenticated'),
  ('rc_friday_discussion(date,uuid,text,jsonb)','authenticated'),
  ('rc_elective_guest(uuid,text,text,text,text,jsonb)','service_role'),
  ('rc_elective_issue(uuid,uuid,text,jsonb,text)','service_role'),
  ('rc_elective_delivery(uuid,text,boolean)','service_role'),
  ('rc_monthly_push_worker(text,uuid,uuid,uuid,text)','service_role')
), rpc as (
  select to_regprocedure('public.'||signature) as oid,caller from expected
), client(role_name) as (values ('anon'),('authenticated'))
select 'tables_missing_rls' as check_name, count(*)::integer as exceptions from app where not relrowsecurity
union all select 'anonymous_table_grants',count(*) from app
  where has_table_privilege('anon',oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,TRIGGER,REFERENCES')
     or has_any_column_privilege('anon',oid,'SELECT,INSERT,UPDATE,REFERENCES')
union all select 'signed_in_maintenance_grants',count(*) from app
  where has_table_privilege('authenticated',oid,'TRUNCATE,TRIGGER,REFERENCES')
    or exists (select from pg_class c cross join lateral aclexplode(c.relacl) a where c.oid=app.oid
       and a.privilege_type='MAINTAIN' and a.grantee in (0,'authenticated'::regrole,'anon'::regrole))
union all select 'private_direct_access',count(*) from app where nspname='private'
  and has_any_column_privilege('authenticated',oid,'SELECT,INSERT,UPDATE,REFERENCES')
union all select 'web_role_bypass_rls',count(*) from pg_roles where rolname in ('anon','authenticated')
  and (rolsuper or rolbypassrls)
union all select 'anonymous_definer',count(*) from routines where has_function_privilege('anon',oid,'EXECUTE')
union all select 'signed_in_definer_missing_path',count(*) from routines
  where has_function_privilege('authenticated',oid,'EXECUTE')
  and not exists (select from unnest(proconfig) s where s like 'search_path=%')
union all select 'missing_required_rpc',count(*) from rpc
  where oid is null or not has_function_privilege(caller,oid,'EXECUTE')
union all select 'anonymous_or_worker_rpc',count(*) from rpc cross join client
  where (role_name='anon' or caller='service_role') and has_function_privilege(role_name,oid,'EXECUTE')
union all select 'storage_without_rls',case when exists (select 1 from pg_class where oid=to_regclass('storage.objects') and relrowsecurity) then 0 else 1 end
union all select 'public_storage_buckets',count(*) from storage.buckets where public
order by 1;
