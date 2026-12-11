-- The weekly agenda is optional and keyed by date. A live New Case round has its own
-- identity, whether that agenda was saved, reset, or used for two different rounds.
create table private.rc_friday_rounds (
  id uuid primary key default gen_random_uuid(),
  meeting_date date not null,
  number integer not null check (number > 0),
  created_by uuid not null references public.resident_profiles(user_id),
  moderators uuid[] not null check (cardinality(moderators) between 1 and 2),
  presenting boolean not null default false,
  case_ids uuid[] not null default '{}',
  selected uuid references public.resident_admission_cases(id) on delete set null,
  active_case uuid references public.resident_admission_cases(id) on delete set null,
  page_size smallint not null default 5 check (page_size in (3,5)),
  stage smallint not null default 0 check (stage between 0 and 3),
  paused boolean not null default false,
  guest uuid references public.resident_profiles(user_id) on delete set null,
  image_id uuid references public.resident_case_media(id) on delete set null,
  speakers jsonb not null default '{}',
  version bigint not null default 0,
  control_version bigint not null default 0,
  unique (meeting_date, number)
);
create table private.rc_friday_participation (
  round_id uuid not null references private.rc_friday_rounds(id) on delete cascade,
  case_id uuid not null references public.resident_admission_cases(id) on delete cascade,
  capacity text not null check (capacity in ('presenter','discussion','faculty')),
  person_id uuid not null references public.resident_profiles(user_id),
  recorded_by uuid not null references public.resident_profiles(user_id),
  recorded_at timestamptz not null default now(),
  primary key (round_id, case_id, capacity, person_id)
);
alter table private.rc_friday_rounds enable row level security;
alter table private.rc_friday_participation enable row level security;
revoke all on private.rc_friday_rounds, private.rc_friday_participation from public, anon, authenticated;

create function private.rc_friday_eligible(p_person uuid, p_roles text[])
returns boolean language sql stable set search_path = '' as $$
  select exists (select 1 from public.resident_profiles p join public.resident_user_roles r using(user_id)
    where p.user_id=p_person and p.active and r.active and r.role::text=any(p_roles));
$$;
revoke all on function private.rc_friday_eligible(uuid,text[]) from public, anon, authenticated;

create function private.rc_friday_agenda_has(p_day date,p_cases uuid[])
returns boolean language sql stable set search_path = '' as $$
  select cardinality(p_cases) > 0
    and cardinality(p_cases)=(select count(distinct id) from unnest(p_cases) id)
    and cardinality(p_cases)=(select count(*) from public.resident_admission_cases c
      left join public.resident_conference_sessions s on s.meeting_date=p_day
      where c.id=any(p_cases) and c.deleted_at is null
        and not c.id=any(coalesce(s.excluded_case_ids,'{}'::uuid[]))
        and (c.admit_date between coalesce(s.range_from,p_day-7) and coalesce(s.range_to,p_day-1)
          or c.id=any(coalesce(s.added_case_ids,'{}'::uuid[]))));
$$;
revoke all on function private.rc_friday_agenda_has(date,uuid[]) from public,anon,authenticated;

create function private.rc_friday_snapshot(r private.rc_friday_rounds,p_day date)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('round',case when r.id is null then null else jsonb_build_object(
    'id',r.id,'number',r.number,'moderators',r.moderators,'owner',r.created_by,'presenting',r.presenting,
    'caseIds',r.case_ids,'selected',r.selected,'active',r.active_case,'size',r.page_size,'stage',r.stage,
    'paused',r.paused,'guest',r.guest,'image',r.image_id,'speakers',coalesce(r.speakers->r.active_case::text,'{}'),
    'version',r.version,'controlVersion',r.control_version,
    'members',coalesce((select jsonb_agg(jsonb_build_object('caseId',p.case_id,'group',p.capacity,'person',p.person_id)
       order by p.case_id,p.capacity,p.person_id) from private.rc_friday_participation p where p.round_id=r.id),'[]')) end,
    'rounds',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'number',s.number) order by s.number desc)
      from private.rc_friday_rounds s where s.meeting_date=p_day),'[]'));
$$;
revoke all on function private.rc_friday_snapshot(private.rc_friday_rounds,date) from public,anon,authenticated;

create function private.rc_friday_command(p_day date,p_round uuid,p_action text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  r private.rc_friday_rounds%rowtype;
  actor uuid := auth.uid();
  ids uuid[];
  case_key uuid;
  person uuid;
  category text;
  slot integer;
  roles text[];
  picked_image uuid;
  cursor_id uuid;
  present_size integer;
begin
  if actor is null or not private.resident_case_member() then raise exception 'FRIDAY_ACCESS'; end if;
  if p_day is null or extract(isodow from p_day) <> 5 then raise exception 'FRIDAY_DATE'; end if;
  if p_action='read' then
    select * into r from private.rc_friday_rounds where meeting_date=p_day and (p_round is null or id=p_round) order by number desc limit 1;
    if p_round is not null and r.id is null then raise exception 'FRIDAY_MISSING'; end if;
    if p_round=r.id and (p_data->>'since')::bigint=r.version then return '{"unchanged":true}'; end if;
    return private.rc_friday_snapshot(r,p_day);
  end if;
  if p_action is null or p_action not in ('create','start','assign','table','open','back','stop','next','guest','speaker','pause','image','member') then raise exception 'FRIDAY_ACTION'; end if;
  if p_action in ('create','start','assign') then
    perform pg_advisory_xact_lock(71862194, p_day-date '2000-01-01');
  end if;
  select * into r from private.rc_friday_rounds where meeting_date=p_day and (p_round is null or id=p_round) order by number desc limit 1 for update;
  if p_action='create' or r.id is null then
    if not private.resident_can_manage_conference() then raise exception 'FRIDAY_ACCESS'; end if;
    if r.id is not null and p_action='create' then return private.rc_friday_snapshot(r,p_day); end if;
    if (p_round is not null and p_action<>'create') or p_action not in ('create','start','assign') then raise exception 'FRIDAY_MISSING'; end if;
    if p_action='create' and p_round is null then raise exception 'FRIDAY_MISSING'; end if;
    insert into private.rc_friday_rounds(id,meeting_date,number,created_by,moderators)
      select coalesce(p_round,gen_random_uuid()),p_day,coalesce(max(number),0)+1,actor,array[actor]
      from private.rc_friday_rounds where meeting_date=p_day returning * into r;
  end if;
  if p_action='create' then return private.rc_friday_snapshot(r,p_day); end if;
  if p_action='assign' then
    -- Use the existing organiser permission. During a live round its creator,
    -- assigned moderators and administrators can safely hand the microphones over.
    if not private.resident_can_manage_conference() or
      (r.presenting and actor<>r.created_by and not actor=any(r.moderators)
        and not private.rc_friday_eligible(actor,array['admin'])) then raise exception 'FRIDAY_MODERATOR'; end if;
    if (p_data ? 'previous') and to_jsonb(r.moderators) is distinct from p_data->'previous' then raise exception 'FRIDAY_STALE'; end if;
    select array(select jsonb_array_elements_text(p_data->'moderators')::uuid) into ids;
    if cardinality(ids) not between 1 and 2 or cardinality(ids)<>(select count(distinct id) from unnest(ids) id)
      or exists(select from unnest(ids) id where not private.rc_friday_eligible(id,array['resident','staff','admin'])) then raise exception 'FRIDAY_ROSTER'; end if;
    update private.rc_friday_rounds set moderators=ids,version=version+1 where id=r.id returning * into r;
    return private.rc_friday_snapshot(r,p_day);
  end if;
  if p_action='start' and r.presenting then return private.rc_friday_snapshot(r,p_day); end if;
  if not actor=any(r.moderators) then raise exception 'FRIDAY_MODERATOR'; end if;

  case_key := (p_data->>'caseId')::uuid;
  if p_action='member' then
    person := (p_data->>'person')::uuid;
    category := p_data->>'group';
    if category is null or category not in ('presenter','discussion','faculty') or jsonb_typeof(p_data->'checked') is distinct from 'boolean'
      or case_key is null or person is null then raise exception 'FRIDAY_ROSTER'; end if;
    if (p_data->>'checked')::boolean then
      if not (case_key=any(r.case_ids) or private.rc_friday_agenda_has(p_day,array[case_key]))
        or not exists(select from public.resident_admission_cases c where c.id=case_key and c.deleted_at is null) then raise exception 'FRIDAY_CASE'; end if;
      roles := case when category='faculty' then array['staff'] else array['resident'] end;
      if not private.rc_friday_eligible(person,roles) then raise exception 'FRIDAY_ROSTER'; end if;
      insert into private.rc_friday_participation(round_id,case_id,capacity,person_id,recorded_by)
        values(r.id,case_key,category,person,actor) on conflict do nothing;
    else
      delete from private.rc_friday_participation where round_id=r.id and case_id=case_key and capacity=category and person_id=person;
    end if;
    if found then update private.rc_friday_rounds set version=version+1 where id=r.id returning * into r; end if;
    return private.rc_friday_snapshot(r,p_day);
  end if;

  if p_action='start' then
    select array(select jsonb_array_elements_text(p_data->'caseIds')::uuid) into ids;
    if not private.rc_friday_agenda_has(p_day,ids) then raise exception 'FRIDAY_CASE'; end if;
    if case_key is not null and not case_key=any(ids) then raise exception 'FRIDAY_CASE'; end if;
    r.case_ids:=ids; r.presenting:=true;
    r.selected:=coalesce(case_key,case when r.selected=any(ids) then r.selected end,ids[1]);
    r.active_case:=case_key; r.stage:=0; r.paused:=false; r.guest:=null; r.image_id:=null;
  else
    if not r.presenting or r.control_version is distinct from (p_data->>'expected')::bigint then raise exception 'FRIDAY_STALE'; end if;
    if p_action='stop' then
      r.presenting:=false; r.active_case:=null; r.paused:=false; r.image_id:=null; r.guest:=null; r.stage:=0;
    elsif p_action in ('open','table') then
      if r.active_case is not null then raise exception 'FRIDAY_STALE'; end if;
      cursor_id:=(p_data->>'selected')::uuid;
      present_size:=(p_data->>'size')::integer;
      if present_size is not null and present_size not in (3,5) then raise exception 'FRIDAY_ACTION'; end if;
      if p_action='open' then cursor_id:=case_key; end if;
      if cursor_id is not null and (not cursor_id=any(r.case_ids)
        or not exists(select from public.resident_admission_cases c where c.id=cursor_id and c.deleted_at is null)) then raise exception 'FRIDAY_CASE'; end if;
      r.selected:=coalesce(cursor_id,r.selected); r.page_size:=coalesce(present_size,r.page_size);
      if p_action='open' then
        if case_key is null then raise exception 'FRIDAY_CASE'; end if;
        r.active_case:=case_key; r.stage:=0; r.paused:=false; r.guest:=null; r.image_id:=null;
      end if;
    else
      if r.active_case is null or r.active_case is distinct from case_key then raise exception 'FRIDAY_STALE'; end if;
      if p_action='back' then
        r.active_case:=null; r.paused:=false; r.guest:=null; r.image_id:=null; r.stage:=0;
      elsif p_action='pause' then
        if jsonb_typeof(p_data->'value') is distinct from 'boolean' then raise exception 'FRIDAY_ACTION'; end if;
        r.paused:=(p_data->>'value')::boolean;
      elsif r.paused then raise exception 'FRIDAY_STALE';
      elsif p_action='next' then
        if r.guest is not null then raise exception 'FRIDAY_STALE'; end if;
        if r.stage=3 then r.active_case:=null; r.stage:=0; r.image_id:=null;
        else r.stage:=r.stage+1; end if;
      elsif p_action in ('guest','speaker') then
        person:=(p_data->>'person')::uuid;
        if p_action='guest' then
          if person is not null and not private.rc_friday_eligible(person,array['staff']) then raise exception 'FRIDAY_ROSTER'; end if;
          r.guest:=person;
        else
          slot:=(p_data->>'slot')::integer;
          if slot is null or slot<r.stage or slot>least(r.stage+1,3) then raise exception 'FRIDAY_ACTION'; end if;
          roles:=case when slot=3 then array['staff'] else array['resident'] end;
          if person is not null and not private.rc_friday_eligible(person,roles) then raise exception 'FRIDAY_ROSTER'; end if;
          r.speakers:=jsonb_set(r.speakers,array[case_key::text],
            coalesce(r.speakers->case_key::text,'{}') || jsonb_build_object(slot::text,person));
        end if;
      elsif p_action='image' then
        if r.stage<2 then raise exception 'FRIDAY_STALE'; end if;
        slot:=(p_data->>'index')::integer;
        if slot is null then r.image_id:=null;
        else
          if slot<0 then raise exception 'FRIDAY_IMAGE'; end if;
          select m.id into picked_image from public.resident_case_media m where m.case_id=case_key and m.deleted_at is null
            order by m.created_at,m.id offset slot limit 1;
          if picked_image is null then raise exception 'FRIDAY_IMAGE'; end if;
          r.image_id:=picked_image;
        end if;
      else raise exception 'FRIDAY_ACTION';
      end if;
    end if;
  end if;
  update private.rc_friday_rounds set presenting=r.presenting,case_ids=r.case_ids,selected=r.selected,active_case=r.active_case,
    page_size=r.page_size,stage=r.stage,paused=r.paused,guest=r.guest,image_id=r.image_id,speakers=r.speakers,
    version=version+1,control_version=control_version+1 where id=r.id returning * into r;
  return private.rc_friday_snapshot(r,p_day);
end;
$$;
revoke all on function private.rc_friday_command(date,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function private.rc_friday_command(date,uuid,text,jsonb) to authenticated;
create function public.rc_friday_discussion(p_day date,p_round uuid default null,p_action text default 'read',p_data jsonb default '{}')
returns jsonb language plpgsql security invoker set search_path='' as $$
begin
  if not private.resident_case_member() then raise exception 'FRIDAY_ACCESS'; end if;
  return private.rc_friday_command(p_day,p_round,p_action,p_data);
end;
$$;
revoke all on function public.rc_friday_discussion(date,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.rc_friday_discussion(date,uuid,text,jsonb) to authenticated;
