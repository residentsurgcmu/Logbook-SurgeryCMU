begin;

-- Structured evidence is private to the signed sheet. A date must exist on the calendar.
create function private.rc_monthly_event(entry jsonb) returns jsonb
language plpgsql immutable set search_path='' as $$
declare d text := entry->>'date'; narrative text := btrim(entry->>'text');
begin
  if jsonb_typeof(entry) is distinct from 'object' or jsonb_typeof(entry->'text') is distinct from 'string'
    or coalesce(d,'') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or coalesce(length(narrative),0) not between 1 and 1200
    then raise exception 'INVALID'; end if;
  perform make_date(left(d,4)::int,substr(d,6,2)::int,right(d,2)::int);
  return jsonb_build_object('date',d,'text',narrative);
exception when datetime_field_overflow then raise exception 'INVALID';
end $$;
revoke all on function private.rc_monthly_event(jsonb) from public,anon,authenticated,service_role;

-- Both enrolled faculty and invited external faculty sign the same sheet.
-- Only scored incidents and the red-flag record belong in the private evidence.
create function private.rc_monthly_signed_sheet(p_data jsonb) returns jsonb
language plpgsql immutable set search_path='' as $$
declare
  scores integer[]; logs text[]; absence integer; flagged boolean; note text;
  evidence jsonb := '{}'; item integer; k text;
  source jsonb := p_data->'evidence'; flags jsonb := '{}';
begin
  if jsonb_typeof(p_data->'scores') is distinct from 'array' or jsonb_typeof(p_data->'logs') is distinct from 'array'
     or jsonb_typeof(p_data->'evidence') is distinct from 'object'
     or coalesce(p_data->>'red_flag','') not in ('true','false')
     or coalesce(p_data->>'absent_days','') !~ '^[0-9]{1,2}$' then raise exception 'INVALID'; end if;
  if jsonb_array_length(p_data->'scores')<>20 or exists(
    select from jsonb_array_elements_text(p_data->'scores') a(v) where coalesce(v,'') !~ '^[1-5]$'
  ) then raise exception 'INVALID'; end if;
  scores := array(select v::int from jsonb_array_elements_text(p_data->'scores') with ordinality a(v,i) order by i);
  logs := array(select v from jsonb_array_elements_text(p_data->'logs') with ordinality a(v,i) order by i);
  if cardinality(logs)<>2 or array_position(logs,null) is not null or not (logs <@ array['ไม่ทำ','ไม่ครบ','ครบ']) then raise exception 'INVALID'; end if;
  absence := (p_data->>'absent_days')::integer;
  if absence>31 then raise exception 'INVALID'; end if;
  flagged := (p_data->>'red_flag')::boolean;
  if source ? 'version' then
    if source->'version' is distinct from '2'::jsonb or jsonb_typeof(source->'flags') is distinct from 'object'
      then raise exception 'INVALID'; end if;
    for k in select jsonb_object_keys(source->'flags') loop
      if k not in ('6.1','6.2','6.3','6.4','6.5','6.6') then raise exception 'INVALID'; end if;
      flags := flags || jsonb_build_object(k,private.rc_monthly_event(source->'flags'->k));
    end loop;
    if flagged <> (flags <> '{}'::jsonb) then raise exception 'INVALID'; end if;
    evidence := jsonb_build_object('version',2,'flags',flags);
    foreach k in array array['strength','growth'] loop
      if source ? k and (jsonb_typeof(source->k) is distinct from 'string' or length(source->>k)>1600)
        then raise exception 'INVALID'; end if;
      evidence := evidence || jsonb_build_object(k,btrim(coalesce(source->>k,'')));
    end loop;
    for item in 1..20 loop
      if scores[item]=1 then evidence := evidence || jsonb_build_object(item::text,private.rc_monthly_event(source->item::text)); end if;
    end loop;
  else
    -- Cached internal clients may still sign the previous free-text format.
    for item in 1..20 loop
      if scores[item]=1 then
        note := btrim(p_data->'evidence'->>item::text);
        if jsonb_typeof(p_data->'evidence'->item::text) is distinct from 'string' or nullif(note,'') is null
          then raise exception 'Record event for item %',item; end if;
        evidence := evidence || jsonb_build_object(item::text,note);
      end if;
    end loop;
    if flagged then
      note := btrim(p_data->'evidence'->>'red_flag');
      if jsonb_typeof(p_data->'evidence'->'red_flag') is distinct from 'string' or nullif(note,'') is null then raise exception 'Record red flag event'; end if;
      evidence := evidence || jsonb_build_object('red_flag',note);
    end if;
  end if;
  return jsonb_build_object('scores',scores,'logs',logs,'absent_days',absence,'red_flag',flagged,'evidence',evidence);
end $$;

-- NULL means the unit must decide after discussing a 1 diluted by averaging.
-- A committee referral has no publishable outcome in the current workflow.
create function private.rc_monthly_required_outcome(means numeric[],logs text[],absent integer,red boolean,has_one boolean)
returns text language sql immutable strict set search_path='' as $$
  select case
    when red then 'committee'
    when min(v)=1 or sum(v) filter(where i<=8)<28 or sum(v) filter(where i between 9 and 12)<14
      or sum(v) filter(where i between 13 and 18)<18 or sum(v) filter(where i>=19)<6
      or absent>0 or 'ไม่ทำ'=any(logs) then 'ไม่ผ่าน'
    when has_one then null
    when count(*) filter(where v=2)>=3 then 'ผ่าน แต่ต้องติดตาม'
    else 'ผ่าน' end
  from unnest(means) with ordinality t(v,i)
$$;

revoke all on function private.rc_monthly_signed_sheet(jsonb),private.rc_monthly_required_outcome(numeric[],text[],integer,boolean,boolean) from public,anon,authenticated,service_role;

-- Keep the existing monthly RPC and its grants. Only its sheet and rubric checks are factored out.
create or replace function public.rc_monthly_record(p_round uuid, p_action text, p_data jsonb default '{}')
returns uuid language plpgsql security definer set search_path='' as $$
declare
  actor uuid := auth.uid(); role_name text; r public.rc_monthly_rounds; members uuid[];
  sheet public.rc_monthly_sheets; logs_in text[]; means numeric[]; flags boolean; absent integer;
  result_text text; reason_text text; checked boolean; item integer; required_outcome text;
begin
  select role into role_name from public.resident_user_roles where user_id=actor and active and private.resident_account_active();
  if role_name is null then raise exception 'Inactive account'; end if;
  if p_action='create' and role_name='admin' then
    members:=array(select distinct v::uuid from jsonb_array_elements_text(p_data->'roster') a(v));
    if exists(select 1 from unnest(members) m where not exists(select 1 from public.resident_user_roles u where u.user_id=m and u.role='staff' and u.active))
      or not exists(select 1 from public.resident_user_roles where user_id=(p_data->>'resident')::uuid and role='resident' and active)
      or not exists(select 1 from public.resident_user_roles where user_id=(p_data->>'education')::uuid and role in ('admin','staff') and active)
      then raise exception 'Invalid round assignments'; end if;
    insert into public.rc_monthly_rounds(resident_id,unit,month,roster,coordinator,education_id)
    values((p_data->>'resident')::uuid,btrim(p_data->>'unit'),(p_data->>'month')::date,members,(p_data->>'coordinator')::uuid,(p_data->>'education')::uuid) returning id into p_round;
    return p_round;
  end if;
  select * into strict r from public.rc_monthly_rounds where id=p_round for update;
  if role_name='resident' and r.resident_id=actor and p_action='ack' and r.stage='published' then
    update public.rc_monthly_publications set acknowledged_at=coalesce(acknowledged_at,now()) where round_id=r.id;
    return r.id;
  end if;
  if role_name<>'staff' or not(actor=any(r.roster)) then raise exception 'Outside round'; end if;
  if (p_data->>'revision')::integer is distinct from r.revision then raise exception 'Round changed. Refresh before signing'; end if;
  if p_action='discuss' and r.stage in ('review','sign') then
    insert into public.rc_monthly_discussion(round_id,revision,author,message) values(r.id,r.revision,actor,btrim(p_data->>'message'));
  elsif p_action='sign' and r.stage='collect' then
    sheet := jsonb_populate_record(null::public.rc_monthly_sheets, private.rc_monthly_signed_sheet(p_data));
    insert into public.rc_monthly_sheets(round_id,author,scores,logs,evidence,red_flag,absent_days,signed_at)
    values(r.id,actor,sheet.scores,sheet.logs,sheet.evidence,sheet.red_flag,sheet.absent_days,now())
    on conflict(round_id,author) do update set scores=excluded.scores,logs=excluded.logs,evidence=excluded.evidence,red_flag=excluded.red_flag,absent_days=excluded.absent_days,signed_at=now();
  elsif p_action='accept' and r.stage='sign' and not exists(select 1 from public.rc_monthly_sheets where round_id=r.id and author=actor) then
    insert into public.rc_monthly_acceptances values(r.id,r.revision,actor,now()) on conflict do nothing;
  elsif actor<>r.coordinator then raise exception 'Coordinator required';
  elsif p_action='reopen' and r.stage in ('review','sign','notified') then
    update public.rc_monthly_rounds set revision=revision+1,stage='collect' where id=r.id;
  elsif p_action='close' and r.stage='collect' and exists(select 1 from public.rc_monthly_sheets where round_id=r.id) then
    update public.rc_monthly_rounds set stage='review' where id=r.id;
  elsif p_action='review' and r.stage='review' then
    select array(select avg(s.scores[i]) from generate_series(1,20) i cross join public.rc_monthly_sheets s where s.round_id=r.id group by i order by i) into means;
    select bool_or(red_flag),max(absent_days),bool_or(1=any(scores)) into flags,absent,checked from public.rc_monthly_sheets where round_id=r.id;
    logs_in:=array(select v from jsonb_array_elements_text(p_data->'logs') a(v));
    if cardinality(logs_in)<>2 or array_position(logs_in,null) is not null or not(logs_in <@ array['ครบ','ไม่ครบ','ไม่ทำ']) then raise exception 'Verify both document statuses'; end if;
    for item in 1..2 loop
      if (select count(distinct logs[item])=1 and min(logs[item])<>logs_in[item] from public.rc_monthly_sheets where round_id=r.id) then raise exception 'Document status differs from signed sheets'; end if;
    end loop;
    required_outcome := private.rc_monthly_required_outcome(means,logs_in,absent,flags,checked);
    if required_outcome='committee' then raise exception 'Committee decision required'; end if;
    result_text:=p_data->>'outcome'; reason_text:=btrim(p_data->>'reason');
    if result_text is null or result_text not in ('ผ่าน','ผ่าน แต่ต้องติดตาม','ไม่ผ่าน') or coalesce(reason_text,'')='' then raise exception 'Outcome and reason required'; end if;
    if required_outcome='ไม่ผ่าน' and result_text<>required_outcome then raise exception 'Fail criteria met'; end if;
    if required_outcome is not null and result_text<>required_outcome then raise exception 'Outcome differs from rubric'; end if;
    insert into public.rc_monthly_reviews values(r.id,r.revision,means,logs_in,result_text,reason_text,coalesce(p_data->>'feedback',''),actor);
    update public.rc_monthly_rounds set stage='sign' where id=r.id;
  elsif p_action='notify' and r.stage='sign' then
    if exists(select 1 from unnest(r.roster) m where not exists(select 1 from public.rc_monthly_sheets where round_id=r.id and author=m)
      and not exists(select 1 from public.rc_monthly_acceptances where round_id=r.id and revision=r.revision and member=m)) then raise exception 'Signatures incomplete'; end if;
    if not exists(select 1 from public.resident_user_roles where user_id=r.education_id and active and role in ('admin','staff')) then raise exception 'Education recipient unavailable'; end if;
    insert into public.rc_monthly_notices values(r.id,r.revision,r.education_id,now());
    update public.rc_monthly_rounds set stage='notified' where id=r.id;
  elsif p_action='publish' and r.stage='notified' and exists(select 1 from public.rc_monthly_notices where round_id=r.id and revision=r.revision) then
    insert into public.rc_monthly_publications(round_id,revision,resident_id,unit,month) values(r.id,r.revision,r.resident_id,r.unit,r.month);
    update public.rc_monthly_rounds set stage='published' where id=r.id;
  else raise exception 'Action unavailable'; end if;
  return r.id;
end $$;

commit;
