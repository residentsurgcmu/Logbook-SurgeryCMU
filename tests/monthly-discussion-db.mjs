// Run with RCST_INSTALL_SQL pointing to the same local schema as monthly-v3-db.mjs.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {setup} from './monthly-v3-db.mjs';

const {db,login,scalar,officeRPC,office,a,b,res}=await setup();
const sql=suffix=>readFile(new URL('../supabase/manual/monthly_discussion_retry'+suffix+'.sql',import.meta.url),'utf8');
try {
  await login(office);
  const {opened}=await officeRPC([{unit:'Upper GI',resident:res,coordinator:a,education:office,roster:[a,b]}]);
  const round=opened[0].id;
  const post=(attempt,message='QA',revision=1)=>scalar("select public.rc_monthly_record($1,'discuss',$2)",[round,JSON.stringify({message,revision,attempt})]);
  await db.exec("reset role; update public.rc_monthly_rounds set stage='review'; set role authenticated;");
  await login(a);
  await post();
  const core=()=>scalar("select pg_get_functiondef('private.rc_monthly_record_core(uuid,text,jsonb)'::regprocedure)");
  await db.exec('reset role');
  const before=await core();
  await db.exec(await sql(''));
  await db.exec('set role authenticated');
  const attempt=randomUUID();
  assert.equal(await post(attempt),round);
  assert.equal(await post(attempt),round);
  await assert.rejects(post(attempt,'changed'));
  await assert.rejects(post(attempt,'QA',2));
  await login(res);
  await assert.rejects(post(attempt));
  await login(b);
  await post(attempt);
  await post();
  await db.exec('reset role');
  const count=()=>scalar('select count(*)::int from public.rc_monthly_discussion');
  assert.equal(await count(),4);
  await db.exec(await sql('_rollback'));
  assert.equal(await count(),4);
  assert.equal(await core(),before);
  console.log('PASS discussion retry, conflict, revision, role, legacy, independent authors and rollback');
} finally {await db.close();}
