begin;

-- Each round records its assigned faculty and education recipient independently.
create table public.rc_monthly_rounds (
  id uuid primary key default gen_random_uuid(),
  resident_id uuid not null references public.resident_user_roles(user_id),
  unit text not null check (btrim(unit) <> ''),
  month date not null check (extract(day from month) = 1),
  roster uuid[] not null check (cardinality(roster) > 0 and array_position(roster,null) is null),
  coordinator uuid not null check (coordinator = any(roster)),
  education_id uuid not null references public.resident_user_roles(user_id),
  stage text not null default 'collect' check(stage in ('collect','review','sign','notified','published')),
  revision integer not null default 1,
  unique(resident_id,unit,month)
);
create table public.rc_monthly_sheets (
  round_id uuid references public.rc_monthly_rounds(id),
  author uuid references public.resident_user_roles(user_id),
  scores integer[] not null check (array_ndims(scores)=1 and array_lower(scores,1)=1 and cardinality(scores)=20 and array_position(scores,null) is null and 1<=all(scores) and 5>=all(scores)),
  logs text[] not null check (array_ndims(logs)=1 and cardinality(logs)=2 and array_position(logs,null) is null and logs <@ array['ครบ','ไม่ครบ','ไม่ทำ']),
  evidence jsonb not null check (jsonb_typeof(evidence)='object'),
  red_flag boolean not null,
  absent_days integer not null check(absent_days between 0 and 31),
  signed_at timestamptz not null default now(),
  primary key(round_id,author)
);
create table public.rc_monthly_reviews (
  round_id uuid references public.rc_monthly_rounds(id), revision integer not null,
  item_means numeric[] not null, logs text[] not null, outcome text not null,
  reason text not null, feedback text not null, reviewed_by uuid not null,
  primary key(round_id,revision)
);
create table public.rc_monthly_acceptances (
  round_id uuid, revision integer, member uuid not null, signed_at timestamptz not null default now(),
  primary key(round_id,revision,member), foreign key(round_id,revision) references public.rc_monthly_reviews
);
create table public.rc_monthly_discussion (
  id uuid primary key default gen_random_uuid(), round_id uuid not null references public.rc_monthly_rounds,
  revision integer not null, author uuid not null references public.resident_user_roles(user_id),
  message text not null check(length(btrim(message)) between 1 and 4000), created_at timestamptz not null default now()
);
create table public.rc_monthly_notices (
  round_id uuid, revision integer, recipient uuid not null, delivered_at timestamptz not null default now(),
  primary key(round_id,revision), foreign key(round_id,revision) references public.rc_monthly_reviews
);
create table public.rc_monthly_publications (
  round_id uuid primary key, revision integer not null, resident_id uuid not null, unit text not null, month date not null,
  published_at timestamptz not null default now(), acknowledged_at timestamptz,
  foreign key(round_id,revision) references public.rc_monthly_reviews
);

do $$
declare t text;
begin
  foreach t in array array['rounds','sheets','reviews','acceptances','discussion','notices','publications'] loop
    execute format('alter table public.%I enable row level security','rc_monthly_'||t);
    execute format('revoke all on public.%I from public,anon,authenticated,service_role','rc_monthly_'||t);
  end loop;
end $$;

create function public.rc_monthly_record(p_round uuid, p_action text, p_data jsonb default '{}')
returns uuid language plpgsql security definer set search_path='' as $$
declare
  actor uuid := auth.uid(); role_name text; r public.rc_monthly_rounds; members uuid[];
  scores_in integer[]; logs_in text[]; means numeric[]; lowest numeric; flags boolean; absent integer;
  result_text text; reason_text text; checked boolean; item integer; section_totals numeric[];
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
    scores_in:=array(select v::integer from jsonb_array_elements_text(p_data->'scores') a(v));
    logs_in:=array(select v from jsonb_array_elements_text(p_data->'logs') a(v));
    for item in 1..20 loop
      if scores_in[item]=1 and nullif(btrim(p_data->'evidence'->>item::text),'') is null then raise exception 'Record event for item %',item; end if;
    end loop;
    if (p_data->>'red_flag')::boolean and nullif(btrim(p_data->'evidence'->>'red_flag'),'') is null then raise exception 'Record red flag event'; end if;
    insert into public.rc_monthly_sheets values(r.id,actor,scores_in,logs_in,p_data->'evidence',(p_data->>'red_flag')::boolean,(p_data->>'absent_days')::int,now())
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
    if flags then raise exception 'Committee decision required'; end if;
    logs_in:=array(select v from jsonb_array_elements_text(p_data->'logs') a(v));
    if cardinality(logs_in)<>2 or array_position(logs_in,null) is not null or not(logs_in <@ array['ครบ','ไม่ครบ','ไม่ทำ']) then raise exception 'Verify both document statuses'; end if;
    for item in 1..2 loop
      if (select count(distinct logs[item])=1 and min(logs[item])<>logs_in[item] from public.rc_monthly_sheets where round_id=r.id) then raise exception 'Document status differs from signed sheets'; end if;
    end loop;
    select array[sum(v) filter(where i<=8),sum(v) filter(where i between 9 and 12),sum(v) filter(where i between 13 and 18),sum(v) filter(where i>=19)],min(v) into section_totals,lowest from unnest(means) with ordinality t(v,i);
    result_text:=p_data->>'outcome'; reason_text:=btrim(p_data->>'reason');
    if result_text is null or result_text not in ('ผ่าน','ผ่าน แต่ต้องติดตาม','ไม่ผ่าน') or coalesce(reason_text,'')='' then raise exception 'Outcome and reason required'; end if;
    if lowest=1 or section_totals[1]<28 or section_totals[2]<14 or section_totals[3]<18 or section_totals[4]<6 or absent>0 or 'ไม่ทำ'=any(logs_in) then
      if result_text<>'ไม่ผ่าน' then raise exception 'Fail criteria met'; end if;
    elsif not checked then
      if result_text<>(case when (select count(*) from unnest(means) v where v=2)>=3 then 'ผ่าน แต่ต้องติดตาม' else 'ผ่าน' end) then raise exception 'Outcome differs from rubric'; end if;
    end if;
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

create function public.rc_monthly_results() returns table(round_id uuid,month date,unit text,item_means numeric[],logs text[],outcome text,reason text,feedback text,acknowledged_at timestamptz)
language sql stable security definer set search_path='' as $$
 select p.round_id,p.month,p.unit,v.item_means,v.logs,v.outcome,v.reason,v.feedback,p.acknowledged_at
 from public.rc_monthly_publications p join public.rc_monthly_reviews v using(round_id,revision)
 join public.resident_user_roles u on u.user_id=p.resident_id and u.role='resident' and u.active
 where p.resident_id=auth.uid() and private.resident_account_active() order by p.month desc,p.unit
$$;
revoke all on function public.rc_monthly_record(uuid,text,jsonb), public.rc_monthly_results() from public,anon,service_role;
grant execute on function public.rc_monthly_record(uuid,text,jsonb), public.rc_monthly_results() to authenticated;

create function public.rc_monthly_workspace() returns jsonb
language sql stable security definer set search_path='' as $$
 with me as (select user_id,role from public.resident_user_roles where user_id=auth.uid() and active and private.resident_account_active()),
 visible as (select r.*,case when me.role='staff' and me.user_id=any(r.roster) then 'staff' else 'education' end as viewer from public.rc_monthly_rounds r cross join me
 where me.role in ('admin','staff') and me.user_id=r.education_id and exists(select 1 from public.rc_monthly_notices n where n.round_id=r.id and n.revision=r.revision)
 or me.role='staff' and me.user_id=any(r.roster))
 select jsonb_build_object('people',coalesce((select jsonb_agg(jsonb_build_object('id',u.user_id,'name',p.full_name,'role',u.role) order by p.full_name)
 from public.resident_user_roles u join public.resident_profiles p using(user_id) where u.active and exists(select 1 from me where role='admin')),'[]'),
 'rounds',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'name',p.full_name,'unit',r.unit,'month',r.month,'stage',r.stage,'rev',r.revision,
 'coordinator',r.coordinator=auth.uid(),'signed',(select count(*) from public.rc_monthly_sheets where round_id=r.id),
 'required',cardinality(r.roster),'accepted',(select count(*) from public.rc_monthly_acceptances where round_id=r.id and revision=r.revision),
 'mine',(select to_jsonb(s) from public.rc_monthly_sheets s where s.round_id=r.id and s.author=auth.uid() and r.viewer='staff'),
 'messages',case when r.viewer='staff' and r.stage<>'collect' then (select coalesce(jsonb_agg(jsonb_build_object('id',d.id,'name',p2.full_name,'message',d.message) order by d.created_at),'[]') from public.rc_monthly_discussion d join public.resident_profiles p2 on p2.user_id=d.author where d.round_id=r.id and d.revision=r.revision) end,
 'my_accept',exists(select 1 from public.rc_monthly_acceptances where round_id=r.id and member=auth.uid() and revision=r.revision),
 'means',case when r.viewer='staff' and r.stage<>'collect' then array(select avg(s.scores[i]) from generate_series(1,20) i cross join public.rc_monthly_sheets s where s.round_id=r.id group by i order by i) end,
 'facts',case when r.viewer='staff' and r.stage<>'collect' then (select jsonb_build_object('red',bool_or(red_flag),'one',bool_or(1=any(scores)),'absent',max(absent_days),'logs',array[case when count(distinct logs[1])=1 then min(logs[1]) end,case when count(distinct logs[2])=1 then min(logs[2]) end]) from public.rc_monthly_sheets where round_id=r.id) end,
 'review',case when r.viewer='staff' then (select jsonb_build_object('outcome',v.outcome,'reason',v.reason,'logs',v.logs,'feedback',v.feedback) from public.rc_monthly_reviews v where v.round_id=r.id and v.revision=r.revision) end) order by r.month desc,p.full_name)
 from visible r join public.resident_profiles p on p.user_id=r.resident_id),'[]'))
$$;
revoke all on function public.rc_monthly_workspace() from public,anon,service_role;
grant execute on function public.rc_monthly_workspace() to authenticated;
commit;
