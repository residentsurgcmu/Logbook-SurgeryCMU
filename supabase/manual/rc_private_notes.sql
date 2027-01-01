-- Optional Friday notes. Run as schema owner after resident_conference_agenda.
-- No public table changes. Retain data and retry receipts across rollback/reinstall.
begin;
set local lock_timeout = '3s';
set local search_path = pg_catalog;
select 'public.add_resident_conference_note(uuid,date,text)'::regprocedure;

create table if not exists private.resident_private_notes (
  author_id uuid references public.resident_profiles(user_id) on delete cascade,
  case_id uuid references public.resident_admission_cases(id) on delete cascade,
  meeting_date date,
  body text not null check (char_length(body) <= 1000),
  revision integer not null check (revision > 0),
  updated_at timestamptz not null default clock_timestamp(),
  primary key (author_id, case_id, meeting_date)
);
create table if not exists private.resident_publish_receipts (
  author_id uuid references public.resident_profiles(user_id) on delete cascade,
  request_id uuid,
  case_id uuid not null,
  meeting_date date not null,
  body_hash bytea not null,
  note_id uuid,
  primary key (author_id, request_id)
);
alter table private.resident_private_notes enable row level security;
alter table private.resident_publish_receipts enable row level security;
revoke all on private.resident_private_notes, private.resident_publish_receipts
  from public, anon, authenticated, service_role;

create function private.resident_note_actor(p_case_id uuid, p_meeting_date date, p_expected_author uuid)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare actor uuid := auth.uid();
begin
  if actor is distinct from p_expected_author or not exists (
    select from public.resident_user_roles r join public.resident_profiles p using (user_id)
    where r.user_id = actor and r.active and p.active and r.role in ('resident', 'staff')
  ) then raise insufficient_privilege using message = 'Active Resident or Staff required'; end if;
  if p_meeting_date is null or not isfinite(p_meeting_date) or extract(isodow from p_meeting_date) <> 5 or not exists (
    select from public.resident_admission_cases where id = p_case_id and deleted_at is null
  ) then raise invalid_parameter_value using message = 'Live case and Friday meeting date required'; end if;
  return actor;
end $$;
revoke all on function private.resident_note_actor(uuid,date,uuid) from public, anon, authenticated, service_role;

create function public.get_resident_private_note(p_case_id uuid, p_meeting_date date, p_expected_author uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := private.resident_note_actor(p_case_id,p_meeting_date,p_expected_author);
  n private.resident_private_notes%rowtype;
begin
  select * into n from private.resident_private_notes
    where author_id = actor and case_id = p_case_id and meeting_date = p_meeting_date;
  return jsonb_build_object('body',coalesce(n.body,''),'revision',coalesce(n.revision,0),'updated_at',n.updated_at);
end $$;

create function public.save_resident_private_note(
  p_case_id uuid, p_meeting_date date, p_body text, p_expected_revision integer, p_expected_author uuid
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := private.resident_note_actor(p_case_id,p_meeting_date,p_expected_author);
  n private.resident_private_notes%rowtype;
begin
  if p_body is null or char_length(p_body) > 1000 or p_expected_revision is null or p_expected_revision < 0
    then raise invalid_parameter_value using message = 'Invalid note or revision'; end if;
  -- Keep empty notes as revision markers so a delayed create cannot undo a clear.
  if p_expected_revision = 0 then
    insert into private.resident_private_notes (author_id,case_id,meeting_date,body,revision)
      values (actor,p_case_id,p_meeting_date,p_body,1) on conflict do nothing returning * into n;
  else
    update private.resident_private_notes set body = p_body, revision = revision + 1, updated_at = clock_timestamp()
    where author_id = actor and case_id = p_case_id and meeting_date = p_meeting_date
      and revision = p_expected_revision returning * into n;
  end if;
  if not found then raise sqlstate 'PT409' using message = 'Reload the latest private note'; end if;
  return jsonb_build_object('body',n.body,'revision',n.revision,'updated_at',n.updated_at);
end $$;

-- Publish only the explicitly supplied text. Reserve the request before the legacy
-- insert in the same transaction. A competing retry waits for commit or rollback.
create function public.publish_resident_conference_note(
  p_case_id uuid, p_meeting_date date, p_body text, p_request_id uuid, p_expected_author uuid
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := private.resident_note_actor(p_case_id,p_meeting_date,p_expected_author);
  digest bytea := sha256(convert_to(p_body,'UTF8'));
  result_id uuid;
begin
  if p_request_id is null or p_body is null or p_body !~ '[^[:space:]]' or char_length(p_body) > 1000
    then raise invalid_parameter_value using message = 'Request ID and 1-1000 characters required'; end if;
  insert into private.resident_publish_receipts(author_id,request_id,case_id,meeting_date,body_hash)
    values (actor,p_request_id,p_case_id,p_meeting_date,digest) on conflict do nothing;
  if found then
    result_id := public.add_resident_conference_note(p_case_id,p_meeting_date,p_body);
    update private.resident_publish_receipts set note_id = result_id
      where author_id = actor and request_id = p_request_id;
  else
    select note_id into result_id from private.resident_publish_receipts
      where author_id = actor and request_id = p_request_id and case_id = p_case_id
        and meeting_date = p_meeting_date and body_hash = digest;
    if result_id is null then raise sqlstate 'PT409' using message = 'Publish request ID already used'; end if;
  end if;
  return result_id;
end $$;

revoke all on function public.get_resident_private_note(uuid,date,uuid),
  public.save_resident_private_note(uuid,date,text,integer,uuid),
  public.publish_resident_conference_note(uuid,date,text,uuid,uuid) from public, anon, authenticated, service_role;
grant execute on function public.get_resident_private_note(uuid,date,uuid),
  public.save_resident_private_note(uuid,date,text,integer,uuid),
  public.publish_resident_conference_note(uuid,date,text,uuid,uuid) to authenticated;
notify pgrst, 'reload schema';
commit;
