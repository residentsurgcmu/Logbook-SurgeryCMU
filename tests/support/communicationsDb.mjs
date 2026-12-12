import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

export async function communicationsDb(db=new PGlite()) {
  const read=name=>readFile(new URL(name,import.meta.url),"utf8");
  await db.exec(await read("./supabase-grants-bootstrap.sql"));
  await db.exec(`create table public.resident_user_roles(user_id uuid primary key,role text,active boolean default true);
    create table public.resident_profiles(user_id uuid primary key,full_name text,active boolean default true,pgy smallint default 2);
    create function private.resident_case_member() returns boolean language sql security definer set search_path='' as $$
      select exists(select from public.resident_profiles p join public.resident_user_roles r using(user_id) where p.user_id=auth.uid() and p.active and r.active)$$;
    create function private.resident_account_active() returns boolean language sql security definer set search_path='' as $$select private.resident_case_member()$$;
    create function private.resident_role_is(text) returns boolean language sql security definer set search_path='' as $$
      select exists(select from public.resident_user_roles where user_id=auth.uid() and role=$1 and active) and private.resident_case_member()$$;
    grant usage on schema private to authenticated;
    create table public.resident_notifications(id uuid primary key default gen_random_uuid(),recipient_id uuid not null,request_id uuid not null,
      notification_type text check(notification_type in ('assessment_requested','assessment_reminder','assessment_completed')),title text,message text,created_at timestamptz default now(),read_at timestamptz);
    alter table public.resident_notifications enable row level security;
    create policy notifications_read on public.resident_notifications for select to authenticated using(recipient_id=auth.uid() or private.resident_role_is('admin'));
    create policy notifications_update on public.resident_notifications for update to authenticated using(recipient_id=auth.uid()) with check(recipient_id=auth.uid());
    grant select,update(read_at) on public.resident_notifications to authenticated;`);
  await db.exec(`create table public.resident_exam_events(id uuid primary key,managed_by_rc04 boolean, published_revision_id uuid,status text);
    create table public.resident_round_sessions(id uuid primary key, conference_name text, meeting_date date,starts_at timestamptz,ends_at timestamptz,closed_at timestamptz,cancelled_at timestamptz);
    create table public.resident_round_attendance(session_id uuid,user_id uuid);
    create table public.resident_assessment_requests(id uuid primary key,status text,staff_id uuid,resident_id uuid,submitted_at timestamptz default now(),assessment_id uuid);`);
  for (const f of ["20261028084904_activity_calendar","20261028092332_calendar_roster_snapshot_fix","20261211090000_monthly_assessment","20261211155032_monthly_shared_rubric","20261211171003_staff_signatures_and_monthly_notices","20261211181254_support_mailbox","20261211181358_monthly_web_push_pilot","20261211181600_grand_round_calendar_type","20261211181700_push_topics_and_schedules"])
    await db.exec(await read("../../supabase/migrations/"+f+".sql"));
  const people={};
  for(const [key,role,name] of [["a","resident","พญ. นลิน ตัวอย่าง"],["b","resident","นพ. วิน ตัวอย่าง"],["staff","staff","อ. อรุณ ตัวอย่าง"],["support","admin","ผู้ดูแลมะลิ"],["second","admin","ผู้ดูแลต้น"],["office","admin","ฝ่ายการศึกษา"]]){
    const id=randomUUID(),session=randomUUID();
    people[key]={id,role,name,session};
    await db.query("insert into auth.users(id,email) values ($1,$2)",[id,key+"@example.test"]);
    await db.query("insert into auth.sessions(id,user_id) values ($1,$2)",[session,id]);
    await db.query("insert into public.resident_user_roles values ($1,$2,true)",[id,role]);
    await db.query("insert into public.resident_profiles values ($1,$2,true)",[id,name]);
  }
  for(const account of [people.support,people.second])await db.query("insert into private.rc_mailbox_team values ($1)",[account.id]);
  async function call(user,statement,params=[],role="authenticated"){
    return db.transaction(async tx=>{
      if(role==="authenticated")await tx.exec("set local role authenticated");
      else if(role==="service_role")await tx.exec("set local role service_role");
      else throw Error("Unsupported test role");
      await tx.query("select set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claims',$2,true)",[user?.id || "",JSON.stringify({session_id:user?.session})]);
      return (await tx.query(statement,params)).rows;
    });
  }
  const scalar=async(...args)=>Object.values((await call(...args))[0])[0];
  const mailbox=(user,action,id=null,data={})=>scalar(user,"select public.rc_mailbox($1,$2,$3)",[action,id,JSON.stringify(data)]);
  const device=(user,action,id,sub=null)=>scalar(user,"select public.rc_monthly_push_device($1,$2,$3)",[action,id,sub && JSON.stringify(sub)]);
  const worker=(action,p={})=>scalar(null,"select public.rc_monthly_push_worker($1,$2,$3,$4,$5)",[action,p.p_job||null,p.p_proof||null,p.p_install||null,p.p_result||null],"service_role");
  const monthly=(user,id,action,data={})=>scalar(user,"select public.rc_monthly_record($1,$2,$3)",[id,action,JSON.stringify({revision:1,...data})]);
  async function prepareRound(resident,unit){
    const round=await monthly(people.office,null,"create",{resident:resident.id,unit,month:"2026-11-01",roster:[people.staff.id],coordinator:people.staff.id,education:people.office.id});
    const sheet={scores:Array(20).fill(4),logs:["ครบ","ครบ"],evidence:{},red_flag:false,absent_days:0,
      signature:{method:"drawn",ink:[[[20,30],[55,60],[210,115]]],remember:false,attempt:randomUUID()}};
    await monthly(people.staff,round,"sign",sheet);await monthly(people.staff,round,"close");
    await monthly(people.staff,round,"review",{logs:sheet.logs,outcome:"ผ่าน",reason:"ข้อสรุปสมมติสำหรับการทดสอบ"});
    await monthly(people.staff,round,"notify");
    return round;
  }
  return {db,people,mailbox,device,worker,monthly,prepareRound,call,scalar};
}
