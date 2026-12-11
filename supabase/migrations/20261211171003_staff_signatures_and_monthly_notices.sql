begin;

create table private.rc_staff_signature_templates (
  owner uuid primary key references public.resident_user_roles(user_id),
  ink jsonb not null
);
create table private.rc_monthly_signed_documents (
  signer uuid not null references public.resident_user_roles(user_id),
  attempt uuid not null,
  round_id uuid not null references public.rc_monthly_rounds,
  revision integer not null,
  kind text not null check (kind in ('sign','accept')),
  fingerprint bytea not null,
  document jsonb not null,
  context jsonb not null,
  signed_at timestamptz not null default now(),
  primary key (signer,attempt)
);
create index on private.rc_monthly_signed_documents (signer,round_id,signed_at desc);
alter table private.rc_staff_signature_templates enable row level security;
alter table private.rc_monthly_signed_documents enable row level security;
revoke all on private.rc_staff_signature_templates, private.rc_monthly_signed_documents from public,anon,authenticated,service_role;

-- The pad records bounded integer coordinates on a 1000 by 300 surface.
create function private.rc_valid_signature(ink jsonb) returns boolean
language plpgsql immutable set search_path='' as $$
declare stroke jsonb; point jsonb; first_point jsonb; moved boolean:=false; points integer:=0;
begin
  if jsonb_typeof(ink) is distinct from 'array' then return false; end if;
  if pg_column_size(ink)>150000 or jsonb_array_length(ink) not between 1 and 96 then return false; end if;
  for stroke in select value from jsonb_array_elements(ink) loop
    if jsonb_typeof(stroke)<>'array' then return false; end if;
    if jsonb_array_length(stroke)<1 then return false; end if;
    points:=points+jsonb_array_length(stroke);
    if points>4096 then return false; end if;
    first_point:=stroke->0;
    for point in select value from jsonb_array_elements(stroke) loop
      if jsonb_typeof(point)<>'array' then return false; end if;
      if jsonb_array_length(point)<>2 or jsonb_typeof(point->0)<>'number' or jsonb_typeof(point->1)<>'number' then return false; end if;
      if (point->>0) !~ '^[0-9]{1,4}$' or (point->>1) !~ '^[0-9]{1,3}$' then return false; end if;
      if (point->>0)::integer>1000 or (point->>1)::integer>300 then return false; end if;
      moved:=moved or point<>first_point;
    end loop;
  end loop;
  return moved;
end $$;
revoke all on function private.rc_valid_signature(jsonb) from public,anon,authenticated,service_role;

create function public.rc_my_signature_template(p_remove boolean default false) returns jsonb
language plpgsql security definer set search_path='' as $$
begin
  if not coalesce(private.resident_role_is('staff'),false) then raise exception 'Staff account required'; end if;
  if p_remove then delete from private.rc_staff_signature_templates where owner=auth.uid(); end if;
  return (select ink from private.rc_staff_signature_templates where owner=auth.uid());
end $$;

create function public.rc_my_monthly_documents(p_round uuid) returns jsonb
language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id',d.attempt,'kind',d.kind,'revision',d.revision,
    'document',d.document,'context',d.context) order by d.signed_at desc,d.attempt),'[]'::jsonb)
  from private.rc_monthly_signed_documents d join public.rc_monthly_rounds r on r.id=d.round_id
  where d.signer=auth.uid() and d.round_id=p_round and auth.uid()=any(r.roster) and private.resident_role_is('staff')
$$;

-- Keep one implementation of the existing scoring, roster, quorum and publication rules.
alter function public.rc_monthly_record(uuid,text,jsonb) set schema private;
alter function private.rc_monthly_record(uuid,text,jsonb) rename to rc_monthly_record_core;
revoke all on function private.rc_monthly_record_core(uuid,text,jsonb) from public,anon,authenticated,service_role;

create function public.rc_monthly_record(p_round uuid,p_action text,p_data jsonb default '{}') returns uuid
language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=auth.uid(); r public.rc_monthly_rounds; s public.rc_monthly_sheets;
  proof jsonb:=p_data->'signature'; ink jsonb:=proof->'ink'; request_key uuid;
  digest bytea; previous private.rc_monthly_signed_documents; snapshot jsonb; ctx jsonb; result uuid;
begin
  if p_action not in ('sign','accept') then return private.rc_monthly_record_core(p_round,p_action,p_data); end if;
  if not coalesce(private.resident_role_is('staff'),false) then raise exception 'Staff account required'; end if;
  select * into strict r from public.rc_monthly_rounds where id=p_round and actor=any(roster) for update;
  if proof->>'attempt' is null or (proof->>'method') is null or proof->>'method' not in ('drawn','saved') or not private.rc_valid_signature(ink) then
    raise exception 'กรุณาเปิดใบประเมินรุ่นล่าสุดและยืนยันลายเซ็นของคุณ';
  end if;
  request_key:=(proof->>'attempt')::uuid;
  digest:=sha256(convert_to(p_data::text,'UTF8'));
  select * into previous from private.rc_monthly_signed_documents where signer=actor and attempt=request_key;
  if found then
    if previous.round_id=p_round and previous.kind=p_action and previous.fingerprint=digest then return p_round; end if;
    raise exception 'การยืนยันครั้งนี้เป็นของเอกสารอื่น กรุณาตรวจใบอีกครั้ง';
  end if;
  if p_action='sign' then
    select * into s from public.rc_monthly_sheets where round_id=p_round and author=actor;
    if s.signed_at is distinct from (proof->>'previousSignedAt')::timestamptz then
      raise exception 'ใบนี้มีการลงนามฉบับอื่นแล้ว กรุณาโหลดอีกครั้ง';
    end if;
  elsif exists(select 1 from public.rc_monthly_acceptances where round_id=p_round and revision=r.revision and member=actor) then
    raise exception 'คุณได้ลงนามรับรองฉบับนี้แล้ว';
  end if;
  if proof->>'method'='saved' and ink is distinct from (select t.ink from private.rc_staff_signature_templates t where t.owner=actor for share) then
    raise exception 'ลายเซ็นที่บันทึกไว้เปลี่ยนแล้ว กรุณาเลือกใหม่';
  end if;
  result:=private.rc_monthly_record_core(p_round,p_action,p_data-'signature');
  if p_action='sign' then
    select to_jsonb(x)-'author'-'round_id' into strict snapshot from public.rc_monthly_sheets x where round_id=p_round and author=actor;
  else
    select to_jsonb(v)-'reviewed_by'-'round_id' into strict snapshot from public.rc_monthly_reviews v where round_id=p_round and revision=r.revision;
  end if;
  select jsonb_build_object('resident',res.full_name,'evaluator',staff.full_name,'institution',r.unit,'month',r.month,
    'stage',r.stage,'signedAt',now(),'ink',ink,'revision',r.revision) into strict ctx
    from public.resident_profiles res,public.resident_profiles staff where res.user_id=r.resident_id and staff.user_id=actor;
  insert into private.rc_monthly_signed_documents(signer,attempt,round_id,revision,kind,fingerprint,document,context)
    values(actor,request_key,p_round,r.revision,p_action,digest,snapshot,ctx);
  if proof->>'method'='drawn' and proof->'remember'='true'::jsonb then
    insert into private.rc_staff_signature_templates(owner,ink) values(actor,ink)
    on conflict(owner) do update set ink=excluded.ink;
  end if;
  return result;
end $$;

-- A unit publication creates a personal inbox item atomically. No historical notices are replayed.
alter table public.resident_notifications alter column request_id drop not null,
  drop constraint resident_notifications_notification_type_check,
  add column monthly_round_id uuid references public.rc_monthly_publications(round_id) on delete cascade,
  add column monthly_revision integer,
  add constraint resident_notification_target check (
    (notification_type in ('assessment_requested','assessment_reminder','assessment_completed') and request_id is not null and monthly_round_id is null and monthly_revision is null)
    or (notification_type='monthly_published' and request_id is null and monthly_round_id is not null and monthly_revision is not null and monthly_revision>0)
  );
create unique index resident_notice_unit_publication on public.resident_notifications(monthly_round_id,monthly_revision,recipient_id) where notification_type='monthly_published';
create policy rc_monthly_notice_owner on public.resident_notifications as restrictive for select to authenticated
  using(notification_type<>'monthly_published' or (recipient_id=(select auth.uid()) and (select private.resident_role_is('resident'))));

create function private.rc_notify_unit_publication() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  insert into public.resident_notifications(recipient_id,notification_type,title,message,monthly_round_id,monthly_revision)
  values(new.resident_id,'monthly_published','ประกาศผลประเมินรายเดือน',left(new.unit,460) || ' · ' || to_char(new.month,'MM/YYYY'),new.round_id,new.revision);
  return new;
end $$;
revoke all on function private.rc_notify_unit_publication() from public,anon,authenticated,service_role;
create trigger rc_notify_unit_publication after insert on public.rc_monthly_publications for each row execute function private.rc_notify_unit_publication();

create function public.rc_monthly_notice_result(p_notice uuid) returns jsonb
language sql stable security definer set search_path='' as $$
  select to_jsonb(m) || jsonb_build_object('source','unit','revision',p.revision)
  from public.resident_notifications n join public.rc_monthly_publications p
    on p.round_id=n.monthly_round_id and p.revision=n.monthly_revision and p.resident_id=n.recipient_id
  join public.rc_monthly_results() m on m.round_id=p.round_id
  where n.id=p_notice and n.notification_type='monthly_published' and n.recipient_id=auth.uid() and private.resident_role_is('resident')
$$;
revoke all on function public.rc_my_signature_template(boolean),public.rc_my_monthly_documents(uuid),public.rc_monthly_record(uuid,text,jsonb),public.rc_monthly_notice_result(uuid) from public,anon,service_role;
grant execute on function public.rc_my_signature_template(boolean),public.rc_my_monthly_documents(uuid),public.rc_monthly_record(uuid,text,jsonb),public.rc_monthly_notice_result(uuid) to authenticated;
commit;
