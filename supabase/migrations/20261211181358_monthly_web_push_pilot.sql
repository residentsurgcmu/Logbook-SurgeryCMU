begin;
create table private.rc_push_installations (
  id uuid primary key, resident_id uuid not null references public.resident_profiles(user_id), session_id uuid not null,
  subscription jsonb, topics text[] not null, topic_since jsonb not null default '{}', enrolled_at timestamptz not null default now(), revoked_at timestamptz,
  check ((subscription is null)=(revoked_at is not null))
);
create unique index rc_push_endpoint on private.rc_push_installations ((subscription->>'endpoint')) where revoked_at is null;
create index rc_push_owner on private.rc_push_installations(resident_id) where revoked_at is null;
create table private.rc_push_jobs (
  id uuid primary key default gen_random_uuid(), proof uuid not null default gen_random_uuid(),
  notice_id uuid references public.resident_notifications(id) on delete cascade,
  topic text not null default 'monthly', subject_id uuid, occurrence timestamptz,
  check ((topic='monthly' and notice_id is not null and subject_id is null and occurrence is null)
      or (topic in ('friday_qr','grand_7','grand_3','epa_request','epa_reminder','epa_result') and notice_id is null and subject_id is not null and occurrence is not null)),
  installation_id uuid not null references private.rc_push_installations(id), unique (notice_id,installation_id),
  state text not null default 'queued' check(state in ('queued','sending','accepted','failed','unknown','cancelled')),
  queued_at timestamptz not null default now(), attempted_at timestamptz
);
create unique index rc_push_event_once on private.rc_push_jobs(installation_id,topic,subject_id,occurrence) where subject_id is not null;
create index rc_push_pending on private.rc_push_jobs(queued_at) where state='queued';
alter table private.rc_push_installations enable row level security;
alter table private.rc_push_jobs enable row level security;
revoke all on private.rc_push_installations,private.rc_push_jobs from public,anon,authenticated;

create function private.rc_push_live(i private.rc_push_installations) returns boolean language sql stable set search_path='' as $$
 select i.id is not null and i.revoked_at is null and exists(
   select from public.resident_profiles p join public.resident_user_roles r using(user_id)
   join auth.sessions s on s.user_id=p.user_id and s.id=i.session_id
   where p.user_id=i.resident_id and p.active and r.active and r.role in ('resident','staff','admin')
   and (s.not_after is null or s.not_after>now()));
$$;
revoke all on function private.rc_push_live(private.rc_push_installations) from public,anon,authenticated;
create function private.rc_push_unbind(p_id uuid) returns void language plpgsql set search_path='' as $$
begin
  update private.rc_push_installations set subscription=null,revoked_at=now() where id=p_id and revoked_at is null;
  update private.rc_push_jobs set state='cancelled' where installation_id=p_id and state in ('queued','sending');
end $$;
revoke all on function private.rc_push_unbind(uuid) from public,anon,authenticated;
create function private.rc_push_allowed(account_role text) returns text[] language sql immutable set search_path='' as $$
 select case account_role when 'resident' then array['monthly','epa_result','friday_qr','grand_7','grand_3']
   when 'staff' then array['epa_request','epa_reminder','friday_qr','grand_7','grand_3']
   when 'admin' then array['grand_7','grand_3'] else '{}'::text[] end
$$;
revoke all on function private.rc_push_allowed(text) from public,anon,authenticated,service_role;
create function private.rc_push_device(p_action text,p_id uuid,p_sub jsonb) returns boolean
language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=auth.uid();
  sid uuid:=(auth.jwt()->>'session_id')::uuid;
  inst private.rc_push_installations%rowtype;
  account_role text;
  selected text[];
begin
  if actor is null or not private.resident_case_member() then raise exception 'PUSH_UNAVAILABLE'; end if;
  if p_id is null then return false; end if;
  select * into inst from private.rc_push_installations where id=p_id and resident_id=actor for update;
  if p_action='remove' then
    if inst.id is not null then perform private.rc_push_unbind(inst.id); end if;
    return false;
  elsif p_action='status' then return coalesce(inst.session_id=sid and private.rc_push_live(inst),false);
  elsif p_action is distinct from 'add' then raise exception 'PUSH_UNAVAILABLE'; end if;
  if sid is null or not exists(select from auth.sessions where id=sid and user_id=actor and (not_after is null or not_after>now())) then raise exception 'PUSH_UNAVAILABLE'; end if;
  if not coalesce((p_sub->>'endpoint') ~ '^https://(fcm\.googleapis\.com|([a-z0-9-]+\.)*push\.apple\.com|updates\.push\.services\.mozilla\.com)/[^[:space:]#]+$'
    and length(p_sub->>'endpoint')<=2048 and (p_sub#>>'{keys,p256dh}') ~ '^[A-Za-z0-9_-]{87}=?$'
    and (p_sub#>>'{keys,auth}') ~ '^[A-Za-z0-9_-]{22}={0,2}$',false) then raise exception 'PUSH_SUBSCRIPTION'; end if;
  select role into account_role from public.resident_user_roles where user_id=actor and active;
  select coalesce(array_agg(value order by value),'{}') into selected
    from (select distinct value from jsonb_array_elements_text(coalesce(p_sub->'topics', case account_role when 'resident' then '["monthly"]'::jsonb else '[]'::jsonb end))) t;
  if not (selected <@ private.rc_push_allowed(account_role)) or cardinality(selected)=0 or array_position(selected,null) is not null then raise exception 'PUSH_TOPICS'; end if;
  p_sub:=jsonb_build_object('endpoint',p_sub->>'endpoint','keys',jsonb_build_object('auth',p_sub#>>'{keys,auth}','p256dh',p_sub#>>'{keys,p256dh}'));
  if inst.id is not null then
    if inst.session_id=sid and inst.subscription=p_sub and inst.revoked_at is null then return true; end if;
    raise exception 'PUSH_SUBSCRIPTION';
  end if;
  insert into private.rc_push_installations(id,resident_id,session_id,subscription,topics) values(p_id,actor,sid,p_sub,selected);
  return true;
end $$;
revoke all on function private.rc_push_device(text,uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function private.rc_push_device(text,uuid,jsonb) to authenticated;
create function public.rc_monthly_push_device(p_action text,p_id uuid,p_sub jsonb default null) returns boolean
language plpgsql security invoker set search_path='' as $$
begin
  if not private.resident_case_member() then raise exception 'PUSH_UNAVAILABLE'; end if;
  return private.rc_push_device(p_action,p_id,p_sub);
end $$;
revoke all on function public.rc_monthly_push_device(text,uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.rc_monthly_push_device(text,uuid,jsonb) to authenticated;

create function private.rc_queue_monthly_push() returns trigger language plpgsql security definer set search_path='' as $$
begin
  insert into private.rc_push_jobs(notice_id,installation_id)
    select new.id,i.id from private.rc_push_installations i where i.resident_id=new.recipient_id and 'monthly'=any(i.topics) and private.rc_push_live(i)
    on conflict(notice_id,installation_id) do nothing;
  return new;
end $$;
revoke all on function private.rc_queue_monthly_push() from public,anon,authenticated,service_role;
create trigger rc_queue_monthly_push after insert on public.resident_notifications for each row
  when (new.notification_type='monthly_published') execute function private.rc_queue_monthly_push();

-- The worker claims a delivery once. A timeout/crash may conceal provider acceptance;
-- leave it unknown for inspection instead of returning it to the send queue.
create function private.rc_push_delivery(p_action text,p_job uuid,p_proof uuid,p_install uuid,p_result text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  j private.rc_push_jobs%rowtype;
  i private.rc_push_installations%rowtype;
  jobs jsonb;
begin
  if p_action='claim' then
    perform private.rc_schedule_push(now());
    update private.rc_push_jobs set state='unknown' where state='sending' and attempted_at<now()-interval '10 minutes';
    update private.rc_push_jobs j0 set state='cancelled' where j0.state='queued'
      and (j0.queued_at<now()-interval '24 hours' or not exists(select from private.rc_push_installations i0
        where i0.id=j0.installation_id and private.rc_push_live(i0)));
    with pending as (select id from private.rc_push_jobs where state='queued' order by queued_at,id limit 12 for update skip locked),
    claimed as (update private.rc_push_jobs j0 set state='sending',attempted_at=now() from pending where j0.id=pending.id returning j0.id)
      select coalesce(jsonb_agg(id),'[]') into jobs from claimed;
    return jobs;
  end if;
  select * into j from private.rc_push_jobs where id=p_job;
  if j.id is null then return null; end if;
  select * into i from private.rc_push_installations where id=j.installation_id;
  if p_action='verify' then
    if j.proof=p_proof and i.id=p_install and j.state in ('sending','accepted','unknown') and j.attempted_at>now()-interval '24 hours'
      and private.rc_push_live(i) and j.topic=any(i.topics)
      and j.queued_at>=coalesce((i.topic_since->>j.topic)::timestamptz,i.enrolled_at) then
      if j.topic='monthly' and private.rc_push_has_monthly(i.resident_id) then return jsonb_build_object('notice',j.notice_id); end if;
      if j.topic<>'monthly' and private.rc_push_target(i.resident_id,j.topic,j.subject_id,j.occurrence,true) is not null then
        return jsonb_build_object('notice',j.id,'kind',j.topic);
      end if;
    end if;
    return null;
  end if;
  if j.state<>'sending' then return null; end if;
  if p_action='prepare' then
    if not private.rc_push_live(i) or not j.topic=any(i.topics)
      or j.queued_at<coalesce((i.topic_since->>j.topic)::timestamptz,i.enrolled_at)
      or (j.topic='monthly' and not private.rc_push_has_monthly(i.resident_id))
      or (j.topic<>'monthly' and private.rc_push_target(i.resident_id,j.topic,j.subject_id,j.occurrence,true) is null) then
      update private.rc_push_jobs set state='cancelled' where id=j.id and state='sending';
      return null;
    end if;
    return jsonb_build_object('subscription',i.subscription,'binding',i.id,'job',j.id,'proof',j.proof);
  elsif p_action='finish' and p_result in ('accepted','failed','unknown','expired') then
    update private.rc_push_jobs set state=case when p_result='expired' then 'failed' else p_result end where id=j.id and state='sending';
    if p_result='expired' then perform private.rc_push_unbind(i.id); end if;
    return null;
  end if;
  raise exception 'PUSH_UNAVAILABLE';
end $$;
revoke all on function private.rc_push_delivery(text,uuid,uuid,uuid,text) from public,anon,authenticated,service_role;
grant usage on schema private to service_role;
grant execute on function private.rc_push_delivery(text,uuid,uuid,uuid,text) to service_role;
create function public.rc_monthly_push_worker(p_action text,p_job uuid default null,p_proof uuid default null,p_install uuid default null,p_result text default null)
returns jsonb language sql security invoker set search_path='' as $$
  select private.rc_push_delivery(p_action,p_job,p_proof,p_install,p_result)
$$;
revoke all on function public.rc_monthly_push_worker(text,uuid,uuid,uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.rc_monthly_push_worker(text,uuid,uuid,uuid,text) to service_role;
commit;
