-- A single explicitly enrolled practice account. No interaction with official releases.
create table private.rc04_practice (
  singleton boolean primary key default true check (singleton),
  revision_id uuid not null references public.rc04_exam_revisions(id) on delete cascade,
  resident_id uuid not null references public.resident_profiles(user_id) on delete cascade,
  pinned_version integer not null check (pinned_version > 0),
  enabled boolean not null default false
);
alter table private.rc04_practice enable row level security;
revoke all on private.rc04_practice from public, anon, authenticated, service_role;

create function private.rc04_block_practice_publication() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists(select from private.rc04_practice where revision_id=old.id) then
    raise exception 'RC04_PRACTICE_ONLY: Practice results cannot be published';
  end if;
  return new;
end;
$$;
revoke all on function private.rc04_block_practice_publication() from public, anon, authenticated, service_role;
create trigger rc04_practice_only before update of state on public.rc04_exam_revisions
for each row when (new.state='published') execute function private.rc04_block_practice_publication();

-- Return no account identifiers or reference names. Never accept an arbitrary resident or exam.
create function public.rc04_exam_practice() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  a boolean := private.resident_role_is('admin') and private.resident_exam_score_viewer();
  t private.rc04_practice%rowtype;
  d public.rc04_exam_revisions%rowtype;
  base jsonb;
begin
  select * into t from private.rc04_practice;
  if not found or not (coalesce(a,false) or (t.enabled and t.resident_id=auth.uid()
      and private.resident_role_is('resident')) is true) then return '{}'::jsonb; end if;
  select * into d from public.rc04_exam_revisions where id=t.revision_id
    and state='working' and version=t.pinned_version and checked_version=version
    and exam_type='xray_anatomy' and base_published_revision_id is null;
  if not found or (select count(*) from public.rc04_revision_participants where revision_id=t.revision_id) <> 1 then
    return '{}'::jsonb;
  end if;
  select jsonb_agg(jsonb_build_array(pa.name, c.value_state, c.score, pa.max_score, m.mpl) order by pa.sort_order)
    into base from public.rc04_revision_participants p
    join public.rc04_revision_results c using (revision_id,resident_id)
    join public.rc04_revision_parts pa using (revision_id,part_id)
    join public.rc04_revision_mpl m on m.revision_id=p.revision_id and m.part_id=pa.part_id and m.pgy=p.pgy_at_exam
    where p.revision_id=t.revision_id and p.resident_id=t.resident_id;
  if jsonb_array_length(base) is distinct from 2 or base#>>'{0,1}' <> 'scored'
     or base#>>'{1,1}' <> 'awaiting' then return '{}'::jsonb; end if;
  return jsonb_build_object('enabled',t.enabled,'year',d.academic_year,'date',d.exam_date,
    'pgy',(select pgy_at_exam from public.rc04_revision_participants where revision_id=t.revision_id),
    'parts',base || '[["X-ray II","scored",60,100,60],["Anatomy II","absent",null,100,60]]'::jsonb)
    || case when a then jsonb_build_object('practice_revision',d.id) else '{}'::jsonb end;
end;
$$;
create function public.rc04_set_practice_enabled(p_enabled boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform private.rc04_require_admin();
  update private.rc04_practice set enabled=p_enabled where singleton;
  if not found then raise exception 'RC04_NOT_READY'; end if;
  return public.rc04_exam_practice();
end;
$$;
revoke all on function public.rc04_exam_practice(), public.rc04_set_practice_enabled(boolean) from public, anon, authenticated, service_role;
grant execute on function public.rc04_exam_practice(), public.rc04_set_practice_enabled(boolean) to authenticated;
