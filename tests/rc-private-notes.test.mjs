import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {fridayFixture} from './support/fridayDiscussionDb.mjs';

const sql = path => readFile(new URL('../supabase/' + path, import.meta.url), 'utf8');

test('Friday notes isolate accounts, guard revisions and publish once per request', async t => {
  const {db, people, cases, day} = await fridayFixture();
  t.after(() => db.close());
  const [staff, resident, , peer, admin] = people.map(p => p.user_id);
  const [id, other] = cases.map(c => c.id);
  const next = '2026-12-18';
  const install = await sql('manual/rc_private_notes.sql');
  const legacy = await sql('migrations/20261004110000_resident_conference_agenda.sql');
  const admission = await sql('migrations/20261002090000_resident_admission_cases.sql');
  // Replay the actual shared table and writer on the synthetic Friday fixture.
  await db.exec(admission.match(/create table if not exists public\.resident_case_notes [^;]+;/)[0]);
  await db.exec('alter table public.resident_case_notes add column meeting_date date');
  await db.exec(legacy.match(/create or replace function public\.add_resident_conference_note[\s\S]*?\$\$;/)[0]);
  const run = (user, query, args=[], role='authenticated') => db.transaction(async tx => {
    await tx.exec('set local role ' + role);
    await tx.query("select set_config('request.jwt.claim.sub',$1,true)", [user]);
    return (await tx.query(query,args)).rows[0]?.value;
  });
  const read = (user,c=id,d=day,expectedUser=user||null) => run(user,'select public.get_resident_private_note($1,$2,$3) as value',[c,d,expectedUser]);
  const save = (user,text,rev,c=id,d=day,expectedUser=user||null) =>
    run(user,'select public.save_resident_private_note($1,$2,$3,$4,$5) as value',[c,d,text,rev,expectedUser]);
  const key = randomUUID();
  const publish = (user,text,c=id,d=day,expectedUser=user||null) =>
    run(user,'select public.publish_resident_conference_note($1,$2,$3,$4,$5) as value',[c,d,text,key,expectedUser]);
  const shared = async () => (await db.query('select author_id,body from public.resident_case_notes order by body')).rows;
  const empty = {body:'',revision:0,updated_at:null};
  await run(staff,'select public.add_resident_conference_note($1,$2,$3)',[id,day,'legacy']);
  await db.exec(install);
  await assert.rejects(run(resident,'select public.get_resident_private_note($1,$2,$3)',[id,day,resident],'anon'),{code:'42501'});
  for (const user of [admin, '', randomUUID()]) {
    await assert.rejects(read(user),{code:'42501'});
    await assert.rejects(save(user,'x',0),{code:'42501'});
    await assert.rejects(publish(user,'x'),{code:'42501'});
  }
  for (const user of [resident,staff,admin]) {
    await assert.rejects(run(user,'select * from private.resident_private_notes'),{code:'42501'});
    await assert.rejects(run(user,"update private.resident_private_notes set body='x'"),{code:'42501'});
    await assert.rejects(run(user,'select * from private.resident_publish_receipts'),{code:'42501'});
  }
  assert.deepEqual(await read(resident),empty);
  await assert.rejects(read(staff,id,day,resident),{code:'42501'});
  await assert.rejects(save(staff,'x',0,id,day,resident),{code:'42501'});
  await assert.rejects(publish(staff,'x',id,day,resident),{code:'42501'});
  const saturday = '2026-12-12';
  await assert.rejects(read(resident,id,saturday),{code:'22023'});
  await assert.rejects(save(resident,'x',0,id,saturday),{code:'22023'});
  await assert.rejects(publish(resident,'x',id,saturday),{code:'22023'});
  const first = await save(resident,'ส่วนตัว',0);
  assert.equal(first.revision,1);
  assert.ok(first.updated_at);
  assert.deepEqual(await read(resident),first);
  assert.deepEqual(await read(resident,other),empty);
  assert.deepEqual(await read(resident,id,next),empty);
  for (const user of [peer,staff]) {
    assert.deepEqual(await read(user),empty);
    await assert.rejects(save(user,'overwrite',1),{code:'PT409'});
    await save(user,'mine',0);
  }
  assert.deepEqual(await read(resident),first);
  await assert.rejects(save(resident,'late',0),{code:'PT409'});
  await assert.rejects(save(resident,'x'.repeat(1001),1),{code:'22023'});
  await assert.rejects(read(resident,id,null),{code:'22023'});
  await assert.rejects(save(resident,'x',1,randomUUID()),{code:'22023'});
  assert.equal((await save(resident,'',1)).revision,2);
  await assert.rejects(save(resident,'late',1),{code:'PT409'});
  await assert.rejects(save(resident,'late',0),{code:'PT409'});
  assert.equal((await read(resident)).body,'');
  const current = await save(resident,'private',2);
  assert.deepEqual(await shared(),[{author_id:staff,body:'legacy'}]);
  await assert.rejects(publish(resident,' \n '),{code:'22023'});
  const note = await publish(resident,'shared');
  assert.ok(note);
  assert.equal(await publish(resident,'shared'),note);
  await assert.rejects(publish(resident,'changed'),{code:'PT409'});
  await assert.rejects(publish(resident,'shared',other),{code:'PT409'});
  await assert.rejects(publish(resident,'shared',id,next),{code:'PT409'});
  assert.notEqual(await publish(staff,'staff'),note);
  assert.deepEqual(await read(resident),current);
  const expected = [{author_id:staff,body:'legacy'},{author_id:resident,body:'shared'},{author_id:staff,body:'staff'}];
  assert.deepEqual(await shared(),expected);
  for (const table of ['resident_user_roles','resident_profiles']) {
    await db.query('update public.'+table+' set active=false where user_id=$1',[resident]);
    await assert.rejects(read(resident),{code:'42501'});
    await assert.rejects(save(resident,'x',3),{code:'42501'});
    await assert.rejects(publish(resident,'shared'),{code:'42501'});
    await db.query('update public.'+table+' set active=true where user_id=$1',[resident]);
  }
  await db.query('update public.resident_admission_cases set deleted_at=now() where id=$1',[other]);
  await assert.rejects(read(resident,other),{code:'22023'});
  await db.exec(await sql('manual/rc_private_notes_rollback.sql'));
  await assert.rejects(read(resident),{code:'42883'});
  await assert.rejects(run(admin,'select * from private.resident_private_notes'),{code:'42501'});
  assert.deepEqual(await shared(),expected);
  await db.exec(install);
  assert.deepEqual(await read(resident),current);
  assert.equal(await publish(resident,'shared'),note);
  assert.deepEqual(await shared(),expected);
});
