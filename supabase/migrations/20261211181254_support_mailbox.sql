begin;
-- Department-approved support accounts, configured independently from the Admin role.
create table private.rc_mailbox_team (
  user_id uuid primary key references public.resident_profiles(user_id) on delete cascade
);
create table private.rc_mailbox_threads (
  id uuid primary key, sender_id uuid not null references public.resident_profiles(user_id),
  category text not null check(category in ('access','assessment','schedule','other')),
  subject text not null check(length(subject) between 1 and 120),
  page_key text check(page_key in ('home','myspace','cases','conference','calendar','schedule','videos','attendance','request','pending','scan','dashboard','qr','history','exams','notifications','shortcuts','accounts')),
  state text not null default 'sent' check(state in ('sent','claimed','closed')),
  assignee uuid references public.resident_profiles(user_id),
  updated_at timestamptz not null default now(),
  check((assignee is null)=(state='sent'))
);
create index rc_mailbox_owner_order on private.rc_mailbox_threads(sender_id,updated_at desc,id);
create index rc_mailbox_queue_order on private.rc_mailbox_threads(updated_at desc,id);
create table private.rc_mailbox_messages (
  id uuid primary key, thread_id uuid not null references private.rc_mailbox_threads on delete cascade,
  author uuid not null references public.resident_profiles(user_id),
  body text not null check(length(body) between 1 and 3000), created_at timestamptz not null default now()
);
create index rc_mailbox_thread_order on private.rc_mailbox_messages(thread_id,created_at desc,id);
alter table private.rc_mailbox_team enable row level security;
alter table private.rc_mailbox_threads enable row level security;
alter table private.rc_mailbox_messages enable row level security;
revoke all on private.rc_mailbox_team, private.rc_mailbox_threads, private.rc_mailbox_messages from public,anon,authenticated;

alter table public.resident_notifications add column mailbox_thread_id uuid references private.rc_mailbox_threads on delete cascade,
  add column mailbox_message_id uuid unique references private.rc_mailbox_messages on delete cascade,
  drop constraint resident_notification_target,
  add constraint resident_notification_target check (
    (notification_type in ('assessment_requested','assessment_reminder','assessment_completed') and request_id is not null and monthly_round_id is null and monthly_revision is null and mailbox_thread_id is null and mailbox_message_id is null)
    or (notification_type='monthly_published' and request_id is null and monthly_round_id is not null and monthly_revision>0 and monthly_revision is not null and mailbox_thread_id is null and mailbox_message_id is null)
    or (notification_type='mailbox_reply' and request_id is null and monthly_round_id is null and monthly_revision is null and mailbox_thread_id is not null and mailbox_message_id is not null)
  );
create policy rc_mailbox_notice_owner on public.resident_notifications as restrictive for select to authenticated
  using(notification_type<>'mailbox_reply' or (recipient_id=(select auth.uid()) and (select private.resident_case_member())));
create index rc_mailbox_notices_by_thread on public.resident_notifications(mailbox_thread_id,recipient_id) where mailbox_thread_id is not null;

create function private.rc_mailbox_command(p_action text,p_thread uuid,p_data jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  actor uuid := auth.uid();
  support boolean := private.resident_role_is('admin') and exists(select from private.rc_mailbox_team where user_id=actor);
  sender boolean := private.resident_role_is('resident') or private.resident_role_is('staff');
  t private.rc_mailbox_threads%rowtype;
  body_text text := btrim(p_data->>'body');
  message_key uuid;
  picked jsonb;
  page_offset integer := greatest(coalesce((p_data->>'offset')::integer,0),0);
begin
  if actor is null or not private.resident_case_member() then raise exception 'MAILBOX_UNAVAILABLE'; end if;
  if p_action='access' then return jsonb_build_object('support',support,'send',sender); end if;
  if not (support or sender) then raise exception 'MAILBOX_UNAVAILABLE'; end if;
  if p_action='list' then
    select coalesce(jsonb_agg(to_jsonb(q) order by q.updated_at desc,q.id desc),'[]') into picked from (
      select s.id,s.subject,s.state,s.category,s.updated_at,a.full_name as assignee_name,u.full_name as sender_name
      from private.rc_mailbox_threads s join public.resident_profiles u on u.user_id=s.sender_id
      left join public.resident_profiles a on a.user_id=s.assignee
      where (support or s.sender_id=actor) and (nullif(p_data->>'state','') is null or s.state=p_data->>'state')
      order by s.updated_at desc,s.id desc offset page_offset limit 16
    ) q;
    return picked;
  end if;
  if p_action='create' then
    if not sender or p_thread is null then raise exception 'MAILBOX_UNAVAILABLE'; end if;
    insert into private.rc_mailbox_threads(id,sender_id,subject,category,page_key)
      values(p_thread,actor,btrim(p_data->>'subject'),p_data->>'category',nullif(p_data->>'page',''))
      on conflict(id) do nothing;
    if found then
      insert into private.rc_mailbox_messages(id,thread_id,author,body) values(p_thread,p_thread,actor,body_text);
    end if;
  end if;
  -- Serialize all changes to a thread, including retries and concurrent claims.
  if p_action in ('claim','close','reply') then
    select * into t from private.rc_mailbox_threads where id=p_thread and (support or sender_id=actor) for update;
  else
    select * into t from private.rc_mailbox_threads where id=p_thread and (support or sender_id=actor);
  end if;
  if t.id is null then raise exception 'MAILBOX_UNAVAILABLE'; end if;
  if p_action='create' and t.sender_id<>actor then raise exception 'MAILBOX_UNAVAILABLE'; end if;
  if p_action='claim' then
    if not support then raise exception 'MAILBOX_UNAVAILABLE'; end if;
    if t.state='sent' then update private.rc_mailbox_threads set assignee=actor,state='claimed',updated_at=now() where id=t.id returning * into t; end if;
  elsif p_action='close' then
    if not support or t.assignee is distinct from actor then raise exception 'MAILBOX_ASSIGNEE'; end if;
    if t.state<>'closed' then update private.rc_mailbox_threads set state='closed',updated_at=now() where id=t.id returning * into t; end if;
  elsif p_action='reply' then
    message_key:=(p_data->>'messageId')::uuid;
    if message_key is null then raise exception 'MAILBOX_INVALID'; end if;
    if not exists(select from private.rc_mailbox_messages where id=message_key and thread_id=t.id and author=actor) then
      if t.state='closed' then raise exception 'MAILBOX_CLOSED'; end if;
      if support and t.assignee is distinct from actor then raise exception 'MAILBOX_ASSIGNEE'; end if;
      insert into private.rc_mailbox_messages(id,thread_id,author,body) values(message_key,t.id,actor,body_text);
      update private.rc_mailbox_threads set updated_at=now() where id=t.id returning * into t;
      if support then
        insert into public.resident_notifications(recipient_id,notification_type,title,message,mailbox_thread_id,mailbox_message_id)
          values(t.sender_id,'mailbox_reply','ทีมดูแลตอบเรื่องของคุณ','เปิดเรื่องเพื่ออ่านคำตอบ',t.id,message_key);
      end if;
    end if;
  elsif p_action not in ('open','create') or p_action is null then raise exception 'MAILBOX_INVALID'; end if;
  select jsonb_build_object('id',t.id,'subject',t.subject,'category',t.category,'page',t.page_key,'state',t.state,
    'assignee',t.assignee,'assigneeName',(select full_name from public.resident_profiles where user_id=t.assignee),
    'senderName',(select full_name from public.resident_profiles where user_id=t.sender_id),
    'messages',coalesce((select jsonb_agg(to_jsonb(q) order by q.created_at,q.id) from
      (select m.id,m.body,m.created_at,m.author=t.sender_id as from_sender,p.full_name as author_name
       from private.rc_mailbox_messages m join public.resident_profiles p on p.user_id=m.author
       where m.thread_id=t.id order by m.created_at desc,m.id desc offset page_offset limit 30) q),'[]'::jsonb),
    'total',(select count(*) from private.rc_mailbox_messages where thread_id=t.id),
    'unread',coalesce((select jsonb_agg(n.id) from public.resident_notifications n where n.mailbox_thread_id=t.id and n.recipient_id=actor and n.read_at is null),'[]'::jsonb)) into picked;
  return picked;
end $$;
revoke all on function private.rc_mailbox_command(text,uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function private.rc_mailbox_command(text,uuid,jsonb) to authenticated;
create function public.rc_mailbox(p_action text,p_thread uuid default null,p_data jsonb default '{}') returns jsonb
language plpgsql security invoker set search_path='' as $$
begin
  if not private.resident_case_member() then raise exception 'MAILBOX_UNAVAILABLE'; end if;
  return private.rc_mailbox_command(p_action,p_thread,p_data);
end $$;
revoke all on function public.rc_mailbox(text,uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.rc_mailbox(text,uuid,jsonb) to authenticated;
commit;
