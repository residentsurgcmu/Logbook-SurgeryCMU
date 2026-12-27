-- Retain all discussion rows. Only retry metadata is removed.
begin;
do $patch$
declare
  body text := pg_get_functiondef('private.rc_monthly_record_core(uuid,text,jsonb)'::regprocedure);
  old_stmt text := $old$insert into public.rc_monthly_discussion(round_id,revision,author,message) values(r.id,r.revision,actor,btrim(p_data->>'message'));$old$;
begin
  if cardinality(string_to_array(body,'-- begin discussion retry')) <> 2
    or cardinality(string_to_array(body,'-- end discussion retry')) <> 2 then
    raise exception 'Unexpected monthly discussion core';
  end if;
  execute regexp_replace(body,'-- begin discussion retry.*?-- end discussion retry',old_stmt);
end
$patch$;
alter table public.rc_monthly_discussion drop column attempt;
commit;
