begin;
-- Topic choices belong to this sign-in and installation. Turning one off retires any undelivered work for it.
create function private.rc_push_choices(p_id uuid,p_topics text[]) returns text[]
language plpgsql security definer set search_path='' as $$
declare
  inst private.rc_push_installations; account_role text; choices text[];
begin
  if not private.resident_case_member() then raise exception 'PUSH_UNAVAILABLE'; end if;
  select * into inst from private.rc_push_installations
    where id=p_id and resident_id=auth.uid() and session_id=(auth.jwt()->>'session_id')::uuid for update;
  if not private.rc_push_live(inst) then raise exception 'PUSH_UNAVAILABLE'; end if;
  select role into account_role from public.resident_user_roles where user_id=auth.uid() and active;
  if p_topics is null then return inst.topics; end if;
  select coalesce(array_agg(distinct t order by t),'{}') into choices from unnest(p_topics) t;
  if array_position(choices,null) is not null or not choices <@ private.rc_push_allowed(account_role) then raise exception 'PUSH_TOPICS'; end if;
  update private.rc_push_installations set topics=choices, topic_since=(
    select coalesce(jsonb_object_agg(k,case when k=any(inst.topics) then coalesce((inst.topic_since->>k)::timestamptz,inst.enrolled_at) else now() end),'{}')
    from unnest(choices) k
  ) where id=p_id;
  update private.rc_push_jobs set state='cancelled' where installation_id=p_id
    and state in ('queued','sending') and not topic=any(choices);
  return choices;
end $$;
revoke all on function private.rc_push_choices(uuid,text[]) from public,anon,authenticated,service_role;
grant execute on function private.rc_push_choices(uuid,text[]) to authenticated;
create function public.rc_push_topics(p_id uuid,p_topics text[] default null) returns text[]
  language sql security invoker set search_path='' as $$ select case when private.resident_case_member() then private.rc_push_choices(p_id,p_topics) end $$;
revoke all on function public.rc_push_topics(uuid,text[]) from public,anon,authenticated,service_role;
grant execute on function public.rc_push_topics(uuid,text[]) to authenticated;

create function private.rc_push_has_monthly(p_user uuid) returns boolean language sql stable set search_path='' as $$
  select exists(select from public.resident_user_roles where user_id=p_user and active and role='resident')
$$;
revoke all on function private.rc_push_has_monthly(uuid) from public,anon,authenticated,service_role;

-- Re-check the live source rather than trusting an earlier notification or a destination supplied by a client.
create function private.rc_push_target(p_user uuid,p_topic text,p_subject uuid,p_occurrence timestamptz,p_delivery boolean)
returns jsonb language plpgsql stable set search_path='' as $$
declare account_role text; target jsonb;
begin
  select r.role into account_role from public.resident_user_roles r join public.resident_profiles p using(user_id)
    where r.user_id=p_user and r.active and p.active;
  if account_role is null or not p_topic=any(private.rc_push_allowed(account_role)) then return null; end if;
  if p_topic='friday_qr' then
    select jsonb_build_object('kind',p_topic) into target from public.resident_round_sessions s
      where s.id=p_subject and s.conference_name is null and extract(isodow from s.meeting_date)=5
      and s.starts_at=p_occurrence and s.starts_at<=now() and now()<s.ends_at and s.closed_at is null and s.cancelled_at is null
      and not exists(select from public.resident_round_attendance a where a.session_id=s.id and a.user_id=p_user);
  elsif p_topic in ('grand_7','grand_3') then
    select jsonb_build_object('kind',p_topic,'event',e.id,'day',to_char(e.starts_at at time zone 'Asia/Bangkok','YYYY-MM-DD')) into target
    from public.resident_calendar_events e where e.id=p_subject and e.kind='grand_round' and e.status='published'
      and e.starts_at=p_occurrence and e.starts_at>now()
      and (not p_delivery or ((e.starts_at - make_interval(days=>case when p_topic='grand_7' then 7 else 3 end))
        at time zone 'Asia/Bangkok')::date=(now() at time zone 'Asia/Bangkok')::date)
      and ((account_role in ('staff','admin') and e.audience_mode='all') or
        (account_role='resident' and exists(select from public.resident_calendar_participants cp where cp.event_id=e.id and cp.user_id=p_user)));
  elsif p_topic in ('epa_request','epa_reminder','epa_result') then
    select jsonb_build_object('kind',p_topic,'request',q.id,'assessment',q.assessment_id) into target
    from public.resident_assessment_requests q where q.id=p_subject and
      ((p_topic='epa_result' and q.resident_id=p_user and q.status='completed' and q.assessment_id is not null)
      or (p_topic in ('epa_request','epa_reminder') and q.staff_id=p_user and q.status='pending'
        and (p_topic<>'epa_reminder' or q.submitted_at<=now()-interval '24 hours')
        and (not p_delivery or p_topic<>'epa_request' or q.submitted_at>now()-interval '24 hours')));
  end if;
  return target;
end $$;
revoke all on function private.rc_push_target(uuid,text,uuid,timestamptz,boolean) from public,anon,authenticated,service_role;

-- EPA/PBA mobile choices are independent of in-app and email preferences.
create function private.rc_push_assessment_event() returns trigger language plpgsql security definer set search_path='' as $$
declare topic_name text; recipient uuid; event_time timestamptz;
begin
  if tg_op='INSERT' and new.status='pending' then
    topic_name:='epa_request'; recipient:=new.staff_id; event_time:=new.submitted_at;
  elsif tg_op='UPDATE' and new.status='completed' and old.status is distinct from new.status then
    topic_name:='epa_result'; recipient:=new.resident_id; event_time:=new.submitted_at;
  else return new; end if;
  insert into private.rc_push_jobs(installation_id,topic,subject_id,occurrence)
    select i.id,topic_name,new.id,event_time from private.rc_push_installations i
    where i.resident_id=recipient and topic_name=any(i.topics) and private.rc_push_live(i)
    on conflict do nothing;
  return new;
end $$;
revoke all on function private.rc_push_assessment_event() from public,anon,authenticated,service_role;
create trigger rc_push_assessment_event after insert or update of status on public.resident_assessment_requests
  for each row execute function private.rc_push_assessment_event();

create function private.rc_schedule_push(p_now timestamptz) returns void language plpgsql set search_path='' as $$
begin
  -- One delivery per actual scan window. Generating another short-lived QR does not create another job.
  insert into private.rc_push_jobs(installation_id,topic,subject_id,occurrence)
    select i.id,'friday_qr',s.id,s.starts_at from public.resident_round_sessions s
    join private.rc_push_installations i on 'friday_qr'=any(i.topics) and private.rc_push_live(i)
    where s.conference_name is null and extract(isodow from s.meeting_date)=5 and s.starts_at<=p_now and s.ends_at>p_now
      and s.closed_at is null and s.cancelled_at is null
      and not exists(select from public.resident_round_attendance a where a.session_id=s.id and a.user_id=i.resident_id)
    on conflict do nothing;
  -- Catch up within the scheduled Thai calendar day. Do not send historical reminders on a new enrolment.
  insert into private.rc_push_jobs(installation_id,topic,subject_id,occurrence)
    select i.id,lead.topic,e.id,e.starts_at from (values ('grand_7',7),('grand_3',3)) as lead(topic,days)
    join public.resident_calendar_events e on e.kind='grand_round' and e.status='published'
      and e.starts_at<=p_now+make_interval(days=>lead.days) and e.starts_at>p_now+make_interval(days=>lead.days-1)
    join private.rc_push_installations i on lead.topic=any(i.topics) and private.rc_push_live(i)
    where ((e.starts_at-make_interval(days=>lead.days)) at time zone 'Asia/Bangkok')::date=(p_now at time zone 'Asia/Bangkok')::date
      and coalesce((i.topic_since->>lead.topic)::timestamptz,i.enrolled_at)<=e.starts_at-make_interval(days=>lead.days)
      and private.rc_push_target(i.resident_id,lead.topic,e.id,e.starts_at,false) is not null
    on conflict do nothing;
  insert into private.rc_push_jobs(installation_id,topic,subject_id,occurrence)
    select i.id,'epa_reminder',q.id,q.submitted_at from public.resident_assessment_requests q
    join private.rc_push_installations i on i.resident_id=q.staff_id and 'epa_reminder'=any(i.topics) and private.rc_push_live(i)
    where q.status='pending' and q.submitted_at<=p_now-interval '24 hours' and q.submitted_at>p_now-interval '48 hours'
      and coalesce((i.topic_since->>'epa_reminder')::timestamptz,i.enrolled_at)<=q.submitted_at+interval '24 hours'
    on conflict do nothing;
end $$;
revoke all on function private.rc_schedule_push(timestamptz) from public,anon,authenticated,service_role;

-- The opaque notification-click ID is resolved after login; it cannot be used to look up someone else's data.
create function private.rc_push_open(p_job uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare j private.rc_push_jobs;
begin
  if not private.resident_case_member() then return null; end if;
  select job.* into j from private.rc_push_jobs job join private.rc_push_installations i on i.id=job.installation_id
    where job.id=p_job and i.resident_id=auth.uid() and job.topic<>'monthly'
      and job.state in ('accepted','sending','unknown');
  if j.id is null then return null; end if;
  return private.rc_push_target(auth.uid(),j.topic,j.subject_id,j.occurrence,false);
end $$;
revoke all on function private.rc_push_open(uuid) from public,anon,authenticated,service_role;
grant execute on function private.rc_push_open(uuid) to authenticated;
create function public.rc_push_open(p_job uuid) returns jsonb language sql stable security invoker set search_path='' as $$
  select case when private.resident_case_member() then private.rc_push_open(p_job) end
$$;
revoke all on function public.rc_push_open(uuid) from public,anon,authenticated,service_role;
grant execute on function public.rc_push_open(uuid) to authenticated;
commit;
