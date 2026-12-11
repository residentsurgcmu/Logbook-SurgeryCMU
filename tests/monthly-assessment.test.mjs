import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {monthlyGraph} from '../src/monthlyAssessment.js';
test('document scale distinguishes missing records, incomplete records and a recorded zero',()=>{
 for(const [status,value] of [['ครบ',100],['ไม่ครบ',50],['ไม่ทำ',0],[null,null]]){
  const rows=monthlyGraph({item_means:Array(20).fill(4),logs:[status,'ครบ']});
  assert.deepEqual(rows.slice(0,7).map(p=>p.value),Array(7).fill(80));
  assert.equal(rows[7].value,value);assert.equal(rows[8].value,100);
 }
});
test('a signed monthly review reaches only its resident after everyone signs and education receives the notice',async()=>{
 const db=new PGlite();
 try{
 await db.exec(await readFile(new URL('./support/supabase-grants-bootstrap.sql',import.meta.url),'utf8'));
 await db.exec(`create table public.resident_user_roles(user_id uuid primary key,role text,active boolean default true);
 create table public.resident_profiles(user_id uuid primary key,full_name text);
 create function private.resident_account_active() returns boolean language sql as $$select exists(select from public.resident_user_roles where user_id=auth.uid() and active)$$;`);
 await db.exec(await readFile(new URL('../supabase/migrations/20261211090000_monthly_assessment.sql',import.meta.url),'utf8'));
 await db.exec(await readFile(new URL('../supabase/migrations/20261211155032_monthly_shared_rubric.sql',import.meta.url),'utf8'));
 const ids=['admin','staff','staff','resident','resident'].map((_,i)=>'00000000-0000-4000-8000-00000000000'+i);
 const [office,a,b,res,other]=ids;
 for(const [i,role] of ['admin','staff','staff','resident','resident'].entries()){
 await db.query('insert into resident_user_roles values ($1,$2,true)',[ids[i],role]);await db.query('insert into resident_profiles values ($1,$2)',[ids[i],role]);}
 await db.exec('set role authenticated');
 const login=id=>db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);
 let round=null;
 const act=async(action,data={})=>(await db.query('select public.rc_monthly_record($1,$2,$3) as id',[round,action,JSON.stringify({revision:1,...data})])).rows[0].id;
 await login(office);round=await act('create',{resident:res,unit:'UGI',month:'2026-11-01',roster:[a,b],coordinator:a,education:office});
 await login(a);await act('sign',{scores:Array(20).fill(4),logs:['ครบ','ไม่ครบ'],evidence:{},red_flag:false,absent_days:0});
 await act('close');await act('review',{logs:['ครบ','ไม่ครบ'],outcome:'ผ่าน',reason:'ถึงเกณฑ์',feedback:'ส่งเอกสาร'});
 await assert.rejects(act('notify'));await assert.rejects(act('publish'));
 await login(b);const staff=(await db.query('select public.rc_monthly_workspace() as w')).rows[0].w.rounds[0];assert.equal(staff.mine,null);assert.equal(staff.means.length,20);await assert.rejects(act('accept',{revision:0}));await act('accept');
 await login(a);await act('notify');await login(office);const notice=(await db.query('select public.rc_monthly_workspace() as w')).rows[0].w.rounds[0];assert.equal(notice.means,null);assert.equal(notice.stage,'notified');
 await login(res);assert.equal((await db.query('select * from public.rc_monthly_results()')).rows.length,0);
 await login(a);await act('publish');await login(res);assert.deepEqual((await db.query('select logs from public.rc_monthly_results()')).rows[0].logs,['ครบ','ไม่ครบ']);await act('ack');
 await login(other);assert.equal((await db.query('select * from public.rc_monthly_results()')).rows.length,0);
 }finally{await db.close()}
});
