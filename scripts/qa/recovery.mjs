// A real physical PGlite round trip with synthetic app records and separate
// object bytes. This process does not accept a URL, a dump path or credentials.
import assert from 'node:assert/strict';
import {createHash, randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
import {communicationsDb} from '../../tests/support/communicationsDb.mjs';
import {mkdir,writeFile} from 'node:fs/promises';

const digest = value => createHash('sha256').update(value).digest('hex');
const source = await communicationsDb();
const {people:p,db} = source;
const started = performance.now();
const thread = randomUUID();
const bucket = 'qa-attachments';
const key = 'qa/example.txt';
const bytes = Buffer.from('Resident Corner synthetic file for recovery');
const manifest = {key, bucket, size:bytes.length, sha256:digest(bytes)};
const stored = new Map([[bucket+'/'+key,Buffer.from(bytes)]]);
function restoreFile(snapshot) {
  const content = snapshot.get(manifest.bucket+'/'+manifest.key);
  assert.ok(content,'missing object');
  assert.equal(digest(content),manifest.sha256,'object digest');
  return Buffer.from(content);
}
let restored;
try {
  const published=await source.prepareRound(p.a,'QA');
  await source.monthly(p.staff,published,'publish');
  await source.prepareRound(p.a,'Unpublished');
  await source.mailbox(p.a,'create',thread,{subject:'QA',body:'Test message',category:'other',page:'home'});
  await source.mailbox(p.support,'claim',thread);
  await source.mailbox(p.support,'reply',thread,{body:'Test reply',messageId:randomUUID()});
  await db.query('insert into storage.buckets(id,name) values ($1,$1)',[bucket]);
  await db.query('insert into storage.objects(bucket_id,name,metadata) values ($1,$2,$3)',[bucket,key,JSON.stringify({size:bytes.length})]);
  const signed = await source.scalar(p.staff,'select public.rc_my_monthly_documents($1)',[published]);
  assert.equal(signed.length,1);
  const snapshot = await db.dumpDataDir('gzip');
  const snapshotBytes = Buffer.from(await snapshot.arrayBuffer());
  const checksum = digest(snapshotBytes);
  await db.close();
  const restoreStart=performance.now();
  const copy = Buffer.from(snapshotBytes);
  assert.equal(digest(copy),checksum);
  restored = new PGlite({loadDataDir:new Blob([copy],{type:snapshot.type})});
  await restored.waitReady;
  const read = async (actor,query,args=[])=>restored.transaction(async tx=>{
    await tx.exec('set local role authenticated');
    await tx.query("select set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claims',$2,true)",
      [actor.id,JSON.stringify({session_id:actor.session})]);
    return (await tx.query(query,args)).rows;
  });
  const results = 'select round_id,acknowledged_at from public.rc_monthly_results()';
  assert.deepEqual(await read(p.a,results),[{round_id:published,acknowledged_at:null}]);
  assert.deepEqual(await read(p.b,results),[]);
  const docs = 'select public.rc_my_monthly_documents($1) as signed';
  assert.deepEqual(await read(p.staff,docs,[published]),[{signed}]);
  assert.deepEqual(await read(p.b,docs,[published]),[{signed:[]}]);
  const messages = actor=>read(actor,"select public.rc_mailbox('open',$1,'{}') as thread",[thread]);
  await assert.rejects(messages(p.b),/MAILBOX_UNAVAILABLE/);
  await assert.rejects(messages(p.office),/MAILBOX_UNAVAILABLE/);
  for(const actor of [p.a,p.support]) {
    const [{thread:opened}]=await messages(actor);
    assert.equal(opened.assignee,p.support.id);
    assert.deepEqual(opened.messages.map(m=>m.body),['Test message','Test reply']);
  }
  const meta = await restored.query("select bucket_id,name,metadata from storage.objects");
  assert.deepEqual(meta.rows,[{bucket_id:bucket,name:key,metadata:{size:bytes.length}}]);
  assert.throws(()=>restoreFile(new Map()),/missing object/);
  const corrupt = Buffer.from(bytes);
  corrupt[0] ^= 1;
  assert.throws(()=>restoreFile(new Map([[bucket+'/'+key,corrupt]])),/object digest/);
  assert.deepEqual(restoreFile(stored),bytes);
  assert.equal((await restored.query('select count(*)::int as jobs from private.rc_push_jobs')).rows[0].jobs,0);
  const end = performance.now();
  const report = {fixture:'offline only',snapshotBytes:snapshot.size,restoreAndCheckMs:Math.round(end-restoreStart),
    totalMs:Math.round(end-started),checks:['published only','owner only','no auto-ack','signed document',
      'support assignment and history','denied unrelated admin and resident','object integrity','missing/corrupt detection','empty push queue']};
  await mkdir('qa-results',{recursive:true});
  await writeFile('qa-results/recovery.json',JSON.stringify(report,null,2)+'\n');
  console.log('PASS offline recovery',report);
} finally {
  if(!db.closed)await db.close();
  await restored?.close();
}
