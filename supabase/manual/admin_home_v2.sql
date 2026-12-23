-- Apply separately, after RCST 4H.1. Read-only monthly summary, never changes existing grants.
begin;
set local lock_timeout='3s';
create function public.rc_admin_home_v2(p_month date) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  next_month date := (p_month + interval '1 month')::date;
  can_log boolean;
begin
  if not exists(select from public.resident_user_roles u join public.resident_profiles p using(user_id)
                where u.user_id=auth.uid() and u.role='admin' and u.active and p.active and private.resident_account_active())
  then raise exception 'admin required' using errcode='42501'; end if;
  if p_month is null or not isfinite(p_month) or extract(day from p_month)<>1 then raise exception 'invalid month'; end if;
  can_log := rcst.manager();
  return (
    with residents as (
      select p.user_id id,p.full_name as name,p.pgy,
        -- Confirmed test accounts by stable ID, independent of display name and RCST coverage.
        md5(p.user_id::text) in ('3d5735ffd3aca62d303db86816575792','949ccf95fc5c2416d15f9afae8367cdc') as "isTest"
      from public.resident_profiles p
      join public.resident_user_roles u using(user_id)
      where u.role='resident' and p.active and u.active
    ), rounds as (
      select resident_id,jsonb_agg(jsonb_build_object('unit',unit,'stage',stage) order by unit) entries
      from public.rc_monthly_rounds where month=p_month group by resident_id
    ), pending as (
      select resident_id,count(*) submitted,count(*) filter(where status='pending') n from public.resident_assessment_requests
      where status in ('pending','completed') and submitted_at >= (p_month::timestamp at time zone 'Asia/Bangkok')
        and submitted_at < (next_month::timestamp at time zone 'Asia/Bangkok') group by resident_id
    ), sessions as (
      select id from public.resident_round_sessions where meeting_date>=p_month and meeting_date<next_month
        and cancelled_at is null and (opened_at is not null or closed_at is not null)
    ), checkins as (
      select a.user_id,count(distinct a.session_id) n from public.resident_round_attendance a
      join sessions s on s.id=a.session_id where a.role_at_check_in='resident' group by a.user_id
    ), exam_parts as (
      select participant_id resident_id,(score is null and outcome is null) missing
      from public.list_resident_exam_records() where exam_date>=p_month and exam_date<next_month
      union all
      select p.resident_id,coalesce(r.value_state in ('awaiting','unknown'),true)
      from public.resident_exam_events e
      join public.rc04_revision_participants p on p.revision_id=e.published_revision_id
      left join public.rc04_revision_parts part on part.revision_id=p.revision_id
      left join public.rc04_revision_results r on (r.revision_id,r.part_id,r.resident_id)=(p.revision_id,part.part_id,p.resident_id)
      where e.managed_by_rc04 and e.exam_date>=p_month and e.exam_date<next_month
    ), exams as (
      select resident_id,bool_or(missing) missing from exam_parts group by resident_id
    ), essential as (
      select e.resident_id,count(*) filter(where not e.needs_review and e.reported>=e.required) met,
        count(*) filter(where e.needs_review) review,count(*) total
      from rcst.current_essential c join rcst.essential e using(batch_id) where can_log group by e.resident_id
    ), results as (
      select a.*,coalesce(rounds.entries,'[]') rounds,coalesce(pending.submitted,0) submitted,coalesce(pending.n,0) pending,coalesce(checkins.n,0) attendance,
        case when exams.missing then 'pending' when exams.missing=false then 'recorded' end exam,
        case when can_log then m.resident_id is not null end mapped,r.found,
        case when a.pgy in (3,4) and es.total is not null then
          jsonb_build_object('met',es.met,'total',es.total,'review',es.review) end essential
      from residents a left join rounds on rounds.resident_id=a.id left join pending on pending.resident_id=a.id
      left join checkins on checkins.user_id=a.id left join exams on exams.resident_id=a.id
      left join rcst.identity_map m on can_log and m.resident_id=a.id
      left join rcst.current_report c on c.resident_id=m.resident_id and c.month=p_month
      left join rcst.report r on r.id=c.report_id left join essential es on es.resident_id=m.resident_id
    )
    select jsonb_build_object('month',p_month,'logAccess',can_log,'sessions',(select count(*) from sessions),
      'residents',coalesce(jsonb_agg(to_jsonb(results) order by pgy,name,id),'[]')) from results
  );
end $$;
revoke all on function public.rc_admin_home_v2(date) from public,anon,authenticated,service_role;
grant execute on function public.rc_admin_home_v2(date) to authenticated;
commit;
