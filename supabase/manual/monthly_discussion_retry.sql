-- Apply only after reviewing the installed core. Leave existing rows and legacy callers unchanged.
begin;
alter table public.rc_monthly_discussion add column attempt uuid;
create unique index rc_monthly_discussion_attempt on public.rc_monthly_discussion(round_id,revision,author,attempt)
  where attempt is not null;
-- Preserve the existing role, roster, revision and stage checks and all unrelated branches.
do $patch$
declare
  body text := pg_get_functiondef('private.rc_monthly_record_core(uuid,text,jsonb)'::regprocedure);
  old_stmt text := $old$insert into public.rc_monthly_discussion(round_id,revision,author,message) values(r.id,r.revision,actor,btrim(p_data->>'message'));$old$;
  new_stmt text := $new$-- begin discussion retry
    insert into public.rc_monthly_discussion(round_id,revision,author,message,attempt)
      values(r.id,r.revision,actor,btrim(p_data->>'message'),(p_data->>'attempt')::uuid)
      on conflict (round_id,revision,author,attempt) where attempt is not null do nothing;
    if not found and not exists (
      select 1 from public.rc_monthly_discussion d
      where d.round_id=r.id and d.revision=r.revision and d.author=actor
        and d.attempt=(p_data->>'attempt')::uuid and d.message=btrim(p_data->>'message')
    ) then
      raise exception 'ข้อความไม่ตรงกับรายการที่ส่งไปแล้ว';
    end if;
    -- end discussion retry$new$;
begin
  if cardinality(string_to_array(body,old_stmt)) <> 2 then raise exception 'Unexpected monthly discussion core'; end if;
  execute replace(body,old_stmt,new_stmt);
end
$patch$;
commit;
