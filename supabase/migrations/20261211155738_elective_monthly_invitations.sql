begin;

create function private.rc_elective_required_outcome(sheet jsonb) returns text
language sql immutable strict set search_path='' as $$
  select private.rc_monthly_required_outcome(
    array(select v::numeric from jsonb_array_elements_text(sheet->'scores') with ordinality a(v,i) order by i),
    array(select v from jsonb_array_elements_text(sheet->'logs') with ordinality a(v,i) order by i),
    (sheet->>'absent_days')::int,(sheet->>'red_flag')::boolean,(sheet->'scores') @> '[1]'::jsonb)
$$;

revoke all on function private.rc_elective_required_outcome(jsonb) from public,anon,authenticated,service_role;

-- All credentials are digests. Submitted revisions are append-only; publication
-- points at the signed sheet and the education office's resident-visible decision.
create table private.rc_elective_invites (
  id uuid primary key,
  -- Keep the original evaluation tied to the person across changes to their role.
  resident_id uuid not null references auth.users(id),
  resident_name text not null,
  institution text not null check (length(institution) between 1 and 160),
  starts_on date not null, ends_on date not null check (ends_on >= starts_on),
  assessment_month date not null check (extract(day from assessment_month)=1 and assessment_month between date_trunc('month',starts_on)::date and ends_on),
  evaluator text not null check (length(evaluator) between 1 and 160),
  email text not null check (length(email) <= 254 and email ~ '^[^[:space:]@<>,;:]+@[^[:space:]@<>,;:]+\.[^[:space:]@<>,;:]+$'),
  form_version text not null default 'monthly-v1' check (form_version='monthly-v1'),
  stage text not null default 'invited' check (stage in ('invited','returned','submitted','accepted','published','revoked')),
  revision integer not null default 0, version integer not null default 1,
  link_hash text not null unique check (link_hash ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz not null, delivery text not null default 'pending' check (delivery in ('pending','sent','unconfirmed')),
  code_hash text, code_until timestamptz, code_sent_at timestamptz,
  code_sends integer not null default 0, code_attempts integer not null default 0,
  session_hash text, session_until timestamptz,
  return_note text, created_by uuid not null, created_at timestamptz not null default now(),
  reviewed_by uuid, published_at timestamptz, acknowledged_at timestamptz
);
create unique index rc_elective_one_assignment on private.rc_elective_invites
  (resident_id,lower(institution),starts_on,ends_on,assessment_month,email) where stage <> 'revoked';
create index rc_elective_resident_results on private.rc_elective_invites(resident_id,published_at desc) where stage='published';
create table private.rc_elective_responses (
  invite_id uuid not null references private.rc_elective_invites(id), revision integer not null,
  sheet jsonb not null check(jsonb_typeof(sheet)='object'),
  submitted_at timestamptz not null default now(), primary key(invite_id,revision)
);
create table private.rc_elective_reviews (
  invite_id uuid not null, revision integer not null,
  outcome text not null check(outcome in ('ผ่าน','ผ่าน แต่ต้องติดตาม','ไม่ผ่าน')),
  reason text not null check(length(btrim(reason)) between 1 and 3000),
  feedback text not null check(length(feedback)<=3000),
  primary key(invite_id,revision),
  foreign key(invite_id,revision) references private.rc_elective_responses
);
create table private.rc_elective_events (
  id bigint generated always as identity primary key,
  invite_id uuid not null references private.rc_elective_invites(id),
  event text not null, actor uuid, revision integer not null, note text,
  occurred_at timestamptz not null default now()
);
create index rc_elective_event_by_invite on private.rc_elective_events(invite_id,id);
alter table private.rc_elective_invites enable row level security;
alter table private.rc_elective_responses enable row level security;
alter table private.rc_elective_reviews enable row level security;
alter table private.rc_elective_events enable row level security;
revoke all on private.rc_elective_invites,private.rc_elective_responses,private.rc_elective_reviews,private.rc_elective_events from public, anon, authenticated, service_role;

-- Service-only. The Edge handler verifies the caller with Auth before passing
-- an actor id. Accepting email delivery does not mark a form as opened or sent.
create function public.rc_elective_issue(p_actor uuid,p_id uuid,p_action text,p_data jsonb,p_hash text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  r private.rc_elective_invites; target_name text;
  correction text := btrim(p_data->>'note');
begin
  if not private.resident_account_is_active_admin(p_actor) then raise exception 'ADMIN_ONLY'; end if;
  if p_hash is null or p_hash !~ '^[0-9a-f]{64}$' then raise exception 'INVALID'; end if;
  if p_action='invite' then
    select p.full_name into target_name from public.resident_profiles p
    join public.resident_user_roles u using(user_id) where p.user_id=(p_data->>'resident')::uuid
      and p.active and u.active and u.role='resident';
    if target_name is null then raise exception 'INVALID_RESIDENT'; end if;
    insert into private.rc_elective_invites(id,resident_id,resident_name,institution,starts_on,ends_on,assessment_month,evaluator,email,created_by,link_hash,expires_at)
    values(p_id,(p_data->>'resident')::uuid,target_name,btrim(p_data->>'institution'),(p_data->>'start')::date,
      (p_data->>'end')::date,coalesce((nullif(p_data->>'month','')||'-01')::date,date_trunc('month',(p_data->>'end')::date)::date),
      btrim(p_data->>'evaluator'),lower(btrim(p_data->>'email')),p_actor,p_hash,now()+interval '7 days')
    returning * into r;
  elsif p_action in ('resend','return') then
    select * into r from private.rc_elective_invites where id=p_id for update;
    if not found or r.version is distinct from (p_data->>'version')::integer then raise exception 'STALE'; end if;
    if (p_action='resend' and r.stage not in ('invited','returned')) or
       (p_action='return' and r.stage not in ('submitted','accepted')) then raise exception 'STAGE'; end if;
    if p_action='return' and coalesce(length(correction),0) not between 1 and 1200 then raise exception 'INVALID'; end if;
    update private.rc_elective_invites set stage=case when p_action='return' then 'returned' else stage end,
      return_note=case when p_action='return' then correction else return_note end,
      reviewed_by=null,link_hash=p_hash,expires_at=now()+interval '7 days',delivery='pending',
      code_hash=null,code_until=null,code_sent_at=null,code_sends=0,code_attempts=0,session_hash=null,session_until=null,
      version=version+1 where id=p_id returning * into r;
  else raise exception 'INVALID';
  end if;
  insert into private.rc_elective_events(invite_id,event,actor,revision,note) values(p_id,p_action,p_actor,r.revision,
    case when p_action='return' then correction end);
  return jsonb_build_object('email',r.email);
end $$;

create function public.rc_elective_delivery(p_id uuid,p_hash text,p_sent boolean)
returns void language sql security definer set search_path='' as $$
  update private.rc_elective_invites set delivery=case when p_sent then 'sent' else 'unconfirmed' end
  where id=p_id and link_hash=p_hash and delivery='pending'
$$;

-- Requests without a verified mailbox never receive the resident's identity.
-- Failed OTP comparisons return a value, so the attempt count commits.
create function public.rc_elective_guest(p_id uuid,p_link text,p_action text,p_code text,p_session text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  r private.rc_elective_invites; previous private.rc_elective_responses; signed_sheet jsonb;
begin
  select * into r from private.rc_elective_invites where id=p_id and link_hash=p_link for update;
  if not found or r.expires_at<=clock_timestamp() then return '{"error":"LINK"}'; end if;
  if p_action='submit' and r.stage in ('submitted','accepted','published')
    and r.session_hash=p_session and r.session_until>clock_timestamp() then
    select * into strict previous from private.rc_elective_responses where invite_id=r.id and revision=r.revision;
    return jsonb_build_object('submitted',true,'signed_at',previous.submitted_at);
  end if;
  if r.stage not in ('invited','returned') then return '{"error":"LINK"}'; end if;
  case p_action
  when 'code' then
    if p_code is null or p_code !~ '^[0-9a-f]{64}$' then return '{"error":"INVALID"}'; end if;
    if r.code_sent_at > clock_timestamp()-interval '60 seconds' then return '{"error":"WAIT"}'; end if;
    if r.code_sends>=12 then return '{"error":"LIMIT"}'; end if;
    update private.rc_elective_invites set code_hash=p_code,code_until=clock_timestamp()+interval '10 minutes',
      code_sent_at=clock_timestamp(),code_sends=code_sends+1,code_attempts=0 where id=p_id;
    return jsonb_build_object('email',r.email);
  when 'verify' then
    if r.code_hash is null or r.code_until<=clock_timestamp() or r.code_attempts>=5 then return '{"error":"CODE"}'; end if;
    if r.code_hash is distinct from p_code then
      update private.rc_elective_invites set code_attempts=code_attempts+1 where id=p_id;
      return '{"error":"CODE"}';
    end if;
    if p_session is null or p_session !~ '^[0-9a-f]{64}$' then return '{"error":"INVALID"}'; end if;
    update private.rc_elective_invites set code_hash=null,code_until=null,session_hash=p_session,
      session_until=least(expires_at,clock_timestamp()+interval '30 minutes') where id=p_id;
    select * into previous from private.rc_elective_responses where invite_id=p_id and revision=r.revision;
    return jsonb_build_object('resident',r.resident_name,'institution',r.institution,'start',r.starts_on,'end',r.ends_on,
      'evaluator',r.evaluator,'month',r.assessment_month,'note',r.return_note,'sheet',previous.sheet);
  when 'submit' then
    if r.session_hash is null or r.session_hash is distinct from p_session or r.session_until<=clock_timestamp() then return '{"error":"SESSION"}'; end if;
    if (p_data->'confirmed') is distinct from 'true'::jsonb or p_data#>'{sheet,evidence,version}' is distinct from '2'::jsonb then return '{"error":"INVALID"}'; end if;
    begin
      signed_sheet := private.rc_monthly_signed_sheet(p_data->'sheet');
    exception when raise_exception then return '{"error":"INVALID"}';
    end;
    insert into private.rc_elective_responses(invite_id,revision,sheet)
      values(p_id,r.revision+1,signed_sheet) returning * into previous;
    update private.rc_elective_invites set stage='submitted',version=version+1,revision=revision+1,code_hash=null where id=p_id;
    insert into private.rc_elective_events(invite_id,event,revision) values(p_id,'submit',r.revision+1);
    return jsonb_build_object('submitted',true,'signed_at',previous.submitted_at);
  else return '{"error":"INVALID"}';
  end case;
end $$;

create function public.rc_elective_review(p_id uuid,p_version integer,p_action text,p_review jsonb default '{}')
returns void language plpgsql security definer set search_path='' as $$
declare r private.rc_elective_invites; new_stage text; verdict text; reason_text text; advice text;
begin
  if not private.resident_role_is('admin') then raise exception 'ADMIN_ONLY'; end if;
  select * into r from private.rc_elective_invites where id=p_id for update;
  if not found or r.version is distinct from p_version then raise exception 'STALE'; end if;
  new_stage := case
    when p_action='accept' and r.stage='submitted' then 'accepted'
    when p_action='publish' and r.stage='accepted' then 'published'
    when p_action='revoke' and r.stage in ('invited','returned') then 'revoked' end;
  if new_stage is null then raise exception 'STAGE'; end if;
  if p_action='accept' then
    select private.rc_elective_required_outcome(s.sheet) into strict verdict from private.rc_elective_responses s
      where s.invite_id=r.id and s.revision=r.revision;
    if verdict='committee' then raise exception 'COMMITTEE'; end if;
    if verdict is null or verdict is distinct from p_review->>'outcome' then raise exception 'RUBRIC'; end if;
    reason_text:=btrim(p_review->>'reason'); advice:=btrim(coalesce(p_review->>'feedback',''));
    if jsonb_typeof(p_review->'reason') is distinct from 'string' or coalesce(length(reason_text),0) not between 1 and 3000
      or length(advice)>3000 then raise exception 'INVALID'; end if;
    insert into private.rc_elective_reviews(invite_id,revision,outcome,reason,feedback) values(r.id,r.revision,verdict,reason_text,advice);
  elsif p_action='publish' and not exists(select 1 from private.rc_elective_reviews where invite_id=r.id and revision=r.revision) then
    raise exception 'STAGE';
  end if;
  update private.rc_elective_invites set stage=new_stage,version=version+1,
    reviewed_by=case when p_action='accept' then auth.uid() else reviewed_by end,
    published_at=case when p_action='publish' then now() else published_at end where id=p_id;
  insert into private.rc_elective_events(invite_id,event,actor,revision) values(p_id,p_action,auth.uid(),r.revision);
end $$;

create function public.rc_elective_office(p_bucket text default 'open',p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if not private.resident_role_is('admin') then raise exception 'ADMIN_ONLY'; end if;
  if p_bucket is null or p_bucket not in ('open','closed') or p_offset is null or p_offset<0 then raise exception 'INVALID'; end if;
  return jsonb_build_object('residents',coalesce((
    select jsonb_agg(jsonb_build_object('id',u.user_id,'name',p.full_name) order by p.full_name)
    from public.resident_user_roles u join public.resident_profiles p using(user_id)
    where u.role='resident' and u.active and p.active),'[]'::jsonb),
    'invites',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'resident',r.resident_name,'institution',r.institution,
      'start',r.starts_on,'end',r.ends_on,'month',r.assessment_month,'evaluator',r.evaluator,'email',r.email,'stage',r.stage,'delivery',r.delivery,
      'expired',r.expires_at<=now(),'version',r.version,'revision',r.revision,'note',r.return_note,
      'sheet',s.sheet,'signed_at',s.submitted_at,'required_outcome',private.rc_elective_required_outcome(s.sheet),
      'outcome',v.outcome,'reason',v.reason,'feedback',v.feedback) order by r.created_at desc,r.id)
    from (select * from private.rc_elective_invites
      where (stage in ('published','revoked'))=(p_bucket='closed')
      order by created_at desc,id limit 21 offset p_offset) r
    left join private.rc_elective_responses s on s.invite_id=r.id and s.revision=r.revision
    left join private.rc_elective_reviews v on v.invite_id=r.id and v.revision=r.revision),'[]'::jsonb));
end $$;

create function public.rc_elective_history(p_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if not private.resident_role_is('admin') then raise exception 'ADMIN_ONLY'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('action',e.event,'at',e.occurred_at,'actor',p.full_name,
    'revision',e.revision,'note',e.note,'signed_at',s.submitted_at,'sheet',s.sheet,'outcome',v.outcome,'reason',v.reason,'feedback',v.feedback) order by e.id desc)
    from private.rc_elective_events e left join public.resident_profiles p on p.user_id=e.actor
    left join private.rc_elective_responses s on e.event='submit' and s.invite_id=e.invite_id and s.revision=e.revision
    left join private.rc_elective_reviews v on e.event='accept' and v.invite_id=e.invite_id and v.revision=e.revision
    where e.invite_id=p_id),'[]'::jsonb);
end $$;

-- The My Space tab reads one ordered list. External authors do not join the internal voting roster.
create function public.rc_resident_monthly_results()
returns table(source text,round_id uuid,month date,unit text,item_means numeric[],logs text[],outcome text,reason text,feedback text,acknowledged_at timestamptz)
language sql stable security definer set search_path='' as $$
  select 'unit'::text as source, m.round_id,m.month,m.unit,m.item_means,m.logs,m.outcome,m.reason,m.feedback,m.acknowledged_at
  from public.rc_monthly_results() m
  union all
  select 'elective'::text,r.id,r.assessment_month,'Elective · '||r.institution,
    array(select n::numeric from jsonb_array_elements_text(s.sheet->'scores') with ordinality a(n,i) order by i),
    array(select v from jsonb_array_elements_text(s.sheet->'logs') with ordinality a(v,i) order by i),
    v.outcome,v.reason,v.feedback,r.acknowledged_at
  from private.rc_elective_invites r join private.rc_elective_responses s on s.invite_id=r.id and s.revision=r.revision
  join private.rc_elective_reviews v on v.invite_id=r.id and v.revision=r.revision
  where r.resident_id=(select auth.uid()) and r.stage='published' and (select private.resident_role_is('resident'))
  order by month desc,unit,source,round_id
$$;

create function public.rc_elective_ack(p_id uuid) returns void language plpgsql security definer set search_path='' as $$
begin
  update private.rc_elective_invites set acknowledged_at=coalesce(acknowledged_at,now()) where id=p_id and stage='published'
    and resident_id=(select auth.uid()) and (select private.resident_role_is('resident'));
  if not found then raise exception 'STAGE'; end if;
end $$;

revoke all on function public.rc_elective_issue(uuid,uuid,text,jsonb,text),public.rc_elective_delivery(uuid,text,boolean),
  public.rc_elective_guest(uuid,text,text,text,text,jsonb),public.rc_elective_office(text,integer),public.rc_elective_history(uuid),
  public.rc_elective_review(uuid,integer,text,jsonb),public.rc_resident_monthly_results(),public.rc_elective_ack(uuid)
  from public,anon,authenticated,service_role;
grant execute on function public.rc_elective_issue(uuid,uuid,text,jsonb,text),public.rc_elective_delivery(uuid,text,boolean),
  public.rc_elective_guest(uuid,text,text,text,text,jsonb) to service_role;
grant execute on function public.rc_elective_office(text,integer),public.rc_elective_history(uuid),public.rc_elective_review(uuid,integer,text,jsonb),
  public.rc_resident_monthly_results(),public.rc_elective_ack(uuid) to authenticated;
notify pgrst,'reload schema';
commit;
