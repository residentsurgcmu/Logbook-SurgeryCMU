import {test} from 'node:test'
import assert from 'node:assert/strict'
import {PGlite} from '@electric-sql/pglite'
import {randomUUID} from 'node:crypto'
import {readFile} from 'node:fs/promises'
import {readStaffReference} from '../src/features/residentBook/roster.js'

const sql=path=>readFile(new URL(path,import.meta.url),'utf8')
test('reject invalid, missing and oversized references',async()=>{
 for(const file of [null,new Blob(['{}']),new Blob([new Uint8Array(250001)])])
  await assert.rejects(readStaffReference(file))
})
test('only the currently eligible resident may obtain the pinned reference',async()=>{
 const db=new PGlite()
 const run=async(q,params=[])=>(await db.query(q,params)).rows[0]
 const id=randomUUID()
 try{
 await db.exec(await sql('./support/supabase-grants-bootstrap.sql'))
 await db.exec(`
 alter table auth.users add column deleted_at timestamptz;
 create table public.resident_profiles(user_id uuid,active boolean,pgy int);
 create table public.resident_user_roles(user_id uuid,active boolean,role text);
 create table private.rc_test_accounts(user_id uuid);
 create function private.rc_is_test(uuid) returns boolean language sql as $$select exists(select from private.rc_test_accounts where user_id=$1)$$;
 insert into auth.users(id,raw_app_meta_data) values ('${id}','{"rcst_logbook_pilot":true}');
 insert into public.resident_profiles values ('${id}',true,2);
 insert into public.resident_user_roles values ('${id}',true,'resident');`)
 const manual=name=>sql('../supabase/manual/logbook_'+name+'.sql').then(q=>db.exec(q))
 await manual('pilot')
 await manual('roster')
 const fetch=()=>run('select public.rc_my_logbook_roster() as roster')
 await assert.rejects(run("insert into private.rc_logbook_roster(payload) values ('invalid')"))
 await db.exec('set role anon')
 await assert.rejects(fetch(),/permission denied/)
 await db.exec('set role authenticated')
 await assert.rejects(fetch(),/pilot required/)
 await assert.rejects(run('select * from private.rc_logbook_roster'),/permission denied/)
 await run("select set_config('request.jwt.claim.sub',$1,false)",[id])
 assert.equal((await fetch()).roster,null)
 await db.exec('reset role')
 if(process.env.RC_ROSTER_FILE){
   const payload=await readFile(process.env.RC_ROSTER_FILE,'utf8')
   await run('insert into private.rc_logbook_roster(payload) values ($1)',[payload])
   await db.exec('set role authenticated')
   const {roster}=await fetch()
   assert.equal(roster.owner,id);assert.ok(roster.payload===payload)
   const {main,other}=await readStaffReference(new Blob([roster.payload]))
   assert.deepEqual([main.length,other.length],[73,68])
   await db.exec('reset role')
 }
 for(const change of ["update auth.users set raw_app_meta_data='{}'","update public.resident_profiles set active=false","update public.resident_user_roles set active=false","update public.resident_user_roles set role='staff'","update public.resident_user_roles set role='admin'","update auth.users set deleted_at=now()","update auth.users set banned_until=now()+interval '1 day'","insert into private.rc_test_accounts select id from auth.users"]){
   await db.exec('begin;'+change+';set local role authenticated')
   await assert.rejects(fetch(),/pilot required/)
   await db.exec('rollback')
 }
 await manual('roster_rollback')
 assert.equal((await run("select to_regprocedure('public.rc_my_logbook_roster()') as fn")).fn,null)
 assert.equal((await run("select public.rc_my_logbook_pilot() as ok")).ok,true)
 }finally{await db.close()}
})
