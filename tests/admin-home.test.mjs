import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {PGlite} from '@electric-sql/pglite'
import {cohort,menuGroups,groups,summary,bangkokMonth,preferences} from '../src/features/adminHome/model.js'

test('Admin groups keep original labels and respect the allowed nav list',()=>{
  const keys=groups.flatMap(g=>g[2])
  assert.equal(new Set(keys).size,17)
  const nav=['home','notifications',...keys,'future'].filter(k=>!['mailbox','rcst'].includes(k)).map(k=>[k,'Label '+k])
  assert.deepEqual(menuGroups(nav).flatMap(g=>g[2]),nav.slice(2))
  assert.equal(bangkokMonth(new Date('2026-11-30T17:00Z')),'2026-12')
  assert.deepEqual(preferences('blocked'),{slim:false,open:['education']})
})

test('Admin V2 monthly snapshot isolates roles and retains month, mapping, exam and round boundaries',async()=>{
  const sql=path=>readFile(new URL(path,import.meta.url),'utf8')
  const db=new PGlite()
  const uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0')
  const actor=n=>db.query("select set_config('request.jwt.claim.sub',$1,false)",[uuid(n)])
  const load=async(date='2026-12-01')=>(await db.query('select public.rc_admin_home_v2($1) as snapshot',[date])).rows[0].snapshot
  try{
    await db.exec(await sql('./support/supabase-grants-bootstrap.sql'))
    await db.exec(`
      create schema rcst;
      create table public.resident_profiles(user_id uuid primary key,full_name text,pgy smallint,active bool);
      create table public.resident_user_roles(user_id uuid primary key,role text,active bool);
      create function private.resident_account_active() returns boolean language sql as $$select true$$;
      create function rcst.manager() returns boolean language sql as $$select auth.uid()='${uuid(1)}'::uuid$$;
      create table public.rc_monthly_rounds(resident_id uuid,unit text,month date,stage text);
      create table public.resident_assessment_requests(resident_id uuid,status text,submitted_at timestamptz);
      create table public.resident_round_sessions(id int,meeting_date date,opened_at timestamptz,closed_at timestamptz,cancelled_at timestamptz);
      create table public.resident_round_attendance(session_id int,user_id uuid,role_at_check_in text);
      create function public.list_resident_exam_records() returns table(participant_id uuid, score numeric,outcome text,exam_date date)
        language sql as $$select '${uuid(4)}'::uuid,0::numeric,null::text,'2026-12-11'::date$$;
      create table public.resident_exam_events(published_revision_id int,managed_by_rc04 bool,exam_date date);
      create table public.rc04_revision_participants(revision_id int,resident_id uuid);
      create table public.rc04_revision_parts(revision_id int,part_id int);
      create table public.rc04_revision_results(revision_id int,part_id int,resident_id uuid,value_state text);
      create table rcst.identity_map(resident_id uuid);
      create table rcst.current_report(resident_id uuid,month date,report_id int);
      create table rcst.report(id int,found int);
      create table rcst.current_essential(batch_id int);
      create table rcst.essential(batch_id int,resident_id uuid,needs_review boolean,reported int,required int);
      insert into public.resident_profiles select ('00000000-0000-4000-8000-'||lpad(i::text,12,'0'))::uuid,'Test '||i,3,i<>7 from generate_series(1,8) i;
      insert into public.resident_user_roles select user_id,case when full_name in ('Test 1','Test 2','Test 7') then 'admin' when full_name='Test 3' then 'staff' else 'resident' end,full_name<>'Test 8' from public.resident_profiles;
      insert into public.rc_monthly_rounds values ('${uuid(4)}','A','2026-12-01','sign'),('${uuid(4)}','B','2026-12-01','collect'),('${uuid(5)}','C','2026-11-01','review');
      insert into public.resident_assessment_requests values ('${uuid(4)}','pending','2026-11-30 17:00Z'),('${uuid(4)}','pending','2026-12-31 17:00Z'),('${uuid(5)}','completed','2026-12-05'),('${uuid(6)}','cancelled','2026-12-06'),('${uuid(4)}','pending','2026-12-01');
      insert into public.resident_round_sessions values(1,'2026-12-01',now(),null,null),(2,'2026-12-14',now(),null,now());
      insert into public.resident_round_attendance values(1,'${uuid(4)}','resident'),(2,'${uuid(4)}','resident');
      insert into public.resident_exam_events values(1,true,'2026-12-01');
      insert into public.rc04_revision_participants values(1,'${uuid(5)}'),(1,'${uuid(6)}');
      insert into public.rc04_revision_parts values(1,1);
      insert into public.rc04_revision_results values(1,1,'${uuid(5)}','awaiting'),(1,1,'${uuid(6)}','absent');
      insert into rcst.identity_map values('${uuid(4)}'),('${uuid(5)}');
      insert into rcst.current_report values('${uuid(4)}','2026-12-01',1);
      insert into rcst.report values(1,0);
      insert into rcst.current_essential values(1);
      insert into rcst.essential values(1,'${uuid(4)}',true,8,5);
    `)
    await db.exec(await sql('../supabase/manual/admin_home_v2.sql'))
    await db.exec('set role anon')
    await assert.rejects(load(),/permission denied/)
    await db.exec('reset role;set role authenticated')
    for(const i of [3,4,7,8]){await actor(i);await assert.rejects(load(),/admin required/)}
    await actor(2)
    const other=await load()
    assert.equal(other.logAccess,false)
    assert(other.residents.every(r=>r.mapped===null&&r.found===null&&r.essential===null))
    await actor(1)
    await assert.rejects(load('2026-12-04'),/invalid month/)
    const {residents,month,sessions}=await load()
    assert.equal(sessions,1)
    assert.equal(month,'2026-12-01')
    assert.equal(residents.length,3)
    assert.deepEqual(residents.map(r=>r.submitted),[2,1,0])
    assert.equal(residents[0].pending,2)
    assert.equal(summary(residents).pendingForms,2)
    assert.equal(summary(residents).counts.pending,1)
    assert.equal(cohort(residents).length,3)
    assert.equal(residents[0].attendance,1)
    const {counts,badges,mapped,reports}=summary(residents)
    assert.equal(counts.essential,1)
    assert.equal(counts.unmapped,1)
    assert.equal(counts.zero,1)
    assert.equal(counts.log,1)
    assert.equal(counts.monthly,1)
    assert.equal(badges.monthly,2)
    assert.equal(mapped,2)
    assert.equal(reports,1)
    assert.deepEqual(residents.map(r=>r.exam),['recorded','pending','recorded'])
    assert.equal((await load('2026-11-01')).residents[1].rounds[0].stage,'review')
  } finally {await db.close()}
})

test('V2.1 separates test accounts independently of mapping, and separates cases, zero and missing',()=>{
  const rows=[4,0,null,null,null].map((found,i)=>({
    found,mapped:i<3,isTest:i===4,pgy:i===3?2:1,submitted:i===4?2:0,pending:i===4?2:0,rounds:[]
  }))
  const real=cohort(rows)
  assert.equal(real.length,4)
  assert.equal(cohort(rows,false,'2').length,1)
  assert.equal(cohort(rows,true).length,1)
  const {counts:c,pendingForms,reports,mapped}=summary(real)
  assert.deepEqual([c.cases,c.zero,c.log,c.unmapped,reports,mapped],[1,1,1,1,2,3])
  assert.deepEqual([c.submitted,c.unsent,pendingForms],[0,4,0])
  assert.equal(summary(cohort(rows,true)).pendingForms,2)
})
