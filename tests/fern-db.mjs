import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";

const sql = path => readFile(new URL(path, import.meta.url), "utf8");
export async function setup() {
  const db=new PGlite();
  const scalar = async (statement,params=[]) => Object.values((await db.query(statement,params)).rows[0])[0];
  const login = id => scalar("select set_config('request.jwt.claim.sub',$1,false)",[id]);
  const [office,a,b,res,other,fake]=Array.from({length:6},randomUUID);
    await db.exec(await sql("./support/supabase-grants-bootstrap.sql"));
    await db.exec(`create table public.resident_user_roles(user_id uuid primary key, role text, active boolean default true);
      create table public.resident_profiles(user_id uuid primary key,full_name text);
      create function private.resident_account_active() returns boolean language sql as $$select exists(select from public.resident_user_roles where user_id=auth.uid() and active)$$;
      create function private.resident_role_is(text) returns boolean language sql security definer set search_path = public as $$select exists(select from public.resident_user_roles where user_id=auth.uid() and role=$1 and active)$$;
      create table public.resident_notifications(id uuid primary key default gen_random_uuid(),recipient_id uuid not null,request_id uuid not null,
        notification_type text check(notification_type in ('assessment_requested','assessment_reminder','assessment_completed')),title text,message text,created_at timestamptz default now(),read_at timestamptz);
      alter table public.resident_notifications enable row level security;
      create policy notifications_read on public.resident_notifications for select to authenticated using(recipient_id=auth.uid());
      grant select on public.resident_notifications to authenticated;`);
    for (const filename of ["20261211090000_monthly_assessment","20261211155032_monthly_shared_rubric","20261211171003_staff_signatures_and_monthly_notices"]) {
      await db.exec(await sql("../supabase/migrations/"+filename+".sql"));
    }
    for (const [id,role] of [[office,"admin"],[a,"staff"],[b,"staff"],[res,"resident"],[other,"resident"]]) {
      await db.query("insert into public.resident_user_roles values ($1,$2,true)",[id,role]);
      await db.query("insert into public.resident_profiles values ($1,$2)",[id,role]);
    }
 await db.exec(`
 alter table resident_profiles add column pgy int default 3,add column active boolean default true;
 alter table resident_profiles enable row level security;
 alter table resident_user_roles enable row level security;
 create table private.rc_test_accounts(user_id uuid primary key);
 create table resident_staff_directory(auth_user_id uuid,unit_name text,active boolean default true);
 insert into resident_staff_directory values ('${a}','Upper',true),('${b}','Upper GI',true);
 insert into resident_user_roles values ('${fake}','resident',true);
 insert into resident_profiles(user_id,full_name) values ('${fake}','Test');
 insert into private.rc_test_accounts values ('${fake}');
 update resident_profiles set full_name=case user_id when '${a}' then 'อ. หนึ่ง' when '${b}' then 'อ. สอง' when '${res}' then 'นพ.ต้น ทดสอบ' when '${other}' then 'พญ.ดาว ทดสอบ' else full_name end;
 `);
 await db.exec(`
 alter table auth.users add column deleted_at timestamptz;
 insert into auth.users(id,email_confirmed_at,last_sign_in_at) values ('${a}',now(),now()),('${b}',now(),now());
 create table private.resident_invite_lifecycle(user_id uuid primary key,activated_at timestamptz);
 insert into private.resident_invite_lifecycle values ('${a}',now());
 create schema rcst;
 create table rcst.permission(actor uuid,capability text);
 insert into rcst.permission values ('${a}','clinical'),('${b}','clinical'),('${office}','manage');
 create table rcst.current_report(resident_id uuid,month date,report_id uuid);
 create table rcst.report(id uuid,resident_id uuid,month date,batch_id uuid,read_at timestamptz,found int,missing_fields int);
 create table rcst.batch(id uuid,exported_at timestamptz,imported_at timestamptz);
 insert into rcst.report values(gen_random_uuid(),'${res}','2026-12-01',null,now(),0,0);
 insert into rcst.current_report select resident_id,month,id from rcst.report;
 create function public.rcst_open_logbook(uuid,integer) returns int language sql as $$ select 1 $$;`);
 await db.exec(await sql('../supabase/manual/monthly_v3.sql'));
 await db.exec(await sql('../supabase/manual/monthly_opening.sql'));
 const run=(batch=null)=>scalar("select rc_monthly_opening('2026-12-01',$1)",[batch&&JSON.stringify(batch)]);
 await login(a);await assert.rejects(run(),/office denied/);
 await login(office);
 const data=await run(),find=id=>data.people.find(p=>p.id===id);
 assert.equal(find(a).account,'ready');assert.equal(find(b).account,'check');
 assert.equal(find(res).report.found,0);assert.equal(find(other).report,null);assert.equal(find(fake),undefined);
 const item={resident:res,unit:'Upper GI',roster:[a],states:{[a]:'ready'},coordinator:a,education:office,reportId:find(res).report.id};
 await assert.rejects(run([{...item,reportId:null}]),/refresh office/);
 await db.exec("update auth.users set last_sign_in_at=null where id='"+a+"'");
 await assert.rejects(run([item]),/refresh office/);
 await db.exec("update auth.users set last_sign_in_at=now()");
 assert.equal((await run()).opened.length,0);
 assert.equal((await run([item])).created,1);
 await assert.rejects(run([item]),/already exists/);
 await db.exec("delete from rcst.permission where capability='manage'");
 assert.equal((await run()).people.find(p=>p.id===res).report,null);
 await db.exec(await sql('../supabase/manual/monthly_opening_rollback.sql'));
 assert.equal(await scalar("select to_regprocedure('public.rc_monthly_opening(date,jsonb)')"),null);
 await db.close();console.log('database PASS');
}
await setup();
