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
 await db.exec(await readFile(process.env.RCST_INSTALL_SQL,'utf8'));
 await db.exec(await sql('../supabase/manual/monthly_v3.sql'));
 const batch=randomUUID(),report=randomUUID();
 await db.exec(`
 insert into rcst.permission values ('${a}','clinical');
 insert into rcst.identity_map(rcst_id,resident_id,source_name,match_kind) values ('100','${res}','Example','exact');
 insert into rcst.batch(id,kind,file_sha256,imported_by,exported_at,expected,processed) values ('${batch}','baseline',repeat('a',64),'${office}',now(),1,1);
 insert into rcst.report values ('${report}','${batch}','baseline','${res}','100','2026-12-01',now(),1,1,0,0);
 insert into rcst.operation values ('${report}',1,'2026-12-01','2026-12-04','Laparoscopic cholecystectomy','Surgeon','Example','Gallstones',null,null);
 insert into rcst.current_report values ('${res}','2026-12-01','${report}');
 set role authenticated;`);
 const officeRPC=(batch=null,month='2026-12-01')=>scalar('select rc_monthly_office($1,$2)',[month,batch&&JSON.stringify(batch)]);
 const log=(id,v=1)=>scalar('select rcst_open_logbook($1,$2)',[id,v]);
 return {db,login,scalar,officeRPC,log,office,a,b,res,other,fake};
}
if(process.env.RUN_OFFICE){
 const {db,login,officeRPC,log,office,a,b,res,other,fake}=await setup();
 try{
 const row={unit:'Upper GI',resident:res,coordinator:a,education:office,roster:[a,b]};
 await login(office);
 assert.equal((await officeRPC()).people.length,5);
 await assert.rejects(officeRPC([row,{...row,resident:fake}]));
 await assert.rejects(officeRPC([row,row]));
 assert.equal((await officeRPC()).opened.length,0);
 const result=await officeRPC([row,{...row,resident:other}]);
 const round=result.opened.find(x=>x.resident===res).id;
 await assert.rejects(officeRPC([row]));
 await assert.rejects(log(round));
 await login(res);await assert.rejects(officeRPC());await assert.rejects(log(round));
 await login(b);await assert.rejects(log(round));
 await login(a);await assert.rejects(officeRPC());await assert.rejects(log(round,2));
 assert.equal((await log(round)).ops[0].diagnosis,'Gallstones');
 assert.equal((await log(result.opened.find(x=>x.resident===other).id)).available,false);
 await db.exec('reset role');
 const pool=Array.from({length:37},randomUUID);
 for(const id of pool){
  await db.query("insert into resident_user_roles values ($1,'resident',true)",[id]);
  await db.query("insert into resident_profiles(user_id,full_name) values ($1,'Example')",[id]);
 }
 await db.exec('set role authenticated');await login(office);
 const bulk=pool.slice(0,26).map(resident=>({...row,resident}));
 const first=await officeRPC(bulk,'2027-01-01');
 assert.equal(first.opened.length,26);
 assert.equal(pool.filter(id=>!first.opened.some(r=>r.resident===id)).length,11);
 await assert.rejects(officeRPC(bulk,'2027-01-01'));
 assert.equal((await officeRPC([{...row,resident:pool[26],unit:'Manual'}],'2027-01-01')).opened.length,27);
 console.log('PASS 26 + 11 manual, duplicate retry, 27th individual');
 await db.exec('reset role;'+await sql('../supabase/manual/monthly_v3_suspend.sql')+'set role authenticated;');
 await assert.rejects(log(round));await login(office);await assert.rejects(officeRPC());
 console.log('PASS office transaction, duplicate, role, test account, clinical access, revision, suspension');
 }finally{await db.close()}
}
