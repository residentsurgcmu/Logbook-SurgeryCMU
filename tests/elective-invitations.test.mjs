import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { accountHelpers, electiveRehearsal, fixtureIds as ids, samplePlacement } from "./support/elective-rehearsal.mjs";
import { electiveDates, invitationFromHash } from "../src/electiveFeedback.js";

const read = file => readFile(new URL(file,import.meta.url),"utf8");
let env, admin, resident;
before(async () => {
  const [bootstrap,migration,accountSql] = await Promise.all([
    read("./support/supabase-grants-bootstrap.sql"), read("../supabase/migrations/20261211151634_elective_invitations.sql"),
    read("../supabase/migrations/20261018090000_accounts_piece1_edit_deactivate.sql"),
  ]);
  env = await electiveRehearsal(new PGlite(),bootstrap,migration,accountHelpers(accountSql));
  admin = env.api(ids.admin); resident = env.api(ids.resident);
});
after(async () => { await env?.db.close(); });
function latestLink() { return invitationFromHash(new URL(env.inbox[0].text.split("\n\n").at(-1)).hash); }
const latestCode = () => env.inbox[0].text.match(/\b[0-9]{6}\b/)[0];
const record = async id => (await admin.office()).invites.find(r => r.id === id);
async function invite(name) {
  const id = crypto.randomUUID();
  await admin.issue("invite",id,{...samplePlacement,institution:name});
  return latestLink();
}
async function verify(link) {
  const result = await env.edge({...link,action:"code"});
  assert.deepEqual(result,{requested:true});
  return env.edge({...link,action:"verify",code:latestCode()});
}
const submit = (link,session,feedback="สื่อสารกับทีมได้ดี") => env.edge({
  ...link,action:"submit",session,feedback,next_steps:"ฝึกสรุปประเด็น",confirmed:true,
});

test("Admin invites one external evaluator; verification, review and publication give only the intended resident their feedback", async () => {
  const link = await invite("นำร่อง");
  const {session,form} = await verify(link);
  assert.equal(form.resident,"นพ. อรุณ ตัวอย่าง");
  assert.equal(form.evaluator,samplePlacement.evaluator);
  await assert.rejects(env.edge({...link,action:"verify",code:latestCode()}),/CODE/);
  await assert.rejects(submit(link,session," "),/INVALID/);
  await Promise.all([submit(link,session),submit(link,session)]);
  assert.equal((await record(link.id)).revision,1);
  assert.equal((await resident.results()).length,0);
  await assert.rejects(admin.review(link.id,2,"publish"),/STAGE/);
  await admin.review(link.id,2,"accept");
  assert.equal((await resident.results()).length,0);
  await assert.rejects(admin.review(link.id,2,"publish"),/STALE/);
  await admin.review(link.id,3,"publish");
  const [row] = await resident.results();
  assert.equal(row.feedback,"สื่อสารกับทีมได้ดี");
  assert.equal(electiveDates(row.starts_on,row.ends_on),electiveDates(samplePlacement.start,samplePlacement.end));
  assert.ok(!("email" in row));
  assert.deepEqual(await env.api(ids.other).results(),[]);
  assert.equal((await admin.office("closed")).invites[0].stage,"published");
});
test("only active Admin can issue, inspect and review; the public and signed-in roles cannot call transport RPCs", async () => {
  for (const key of ["resident","staff","inactive"]) {
    const api = env.api(ids[key]);
    await assert.rejects(api.office(),/ADMIN_ONLY/);
    await assert.rejects(api.history(crypto.randomUUID()),/ADMIN_ONLY/);
    await assert.rejects(api.issue("invite",crypto.randomUUID(),samplePlacement),/ADMIN_ONLY/);
    await assert.rejects(api.review(crypto.randomUUID(),1,"accept"),/ADMIN_ONLY/);
  }
  for (const role of ["anon","authenticated"]) {
    await assert.rejects(env.call(role,ids.staff,"rc_elective_guest",{}),/permission denied/);
    await assert.rejects(env.call(role,ids.staff,"rc_elective_delivery",{}),/permission denied/);
    await assert.rejects(env.call(role,ids.staff,"rc_elective_issue",{}),/permission denied/);
  }
  await assert.rejects(env.call("anon",null,"rc_elective_results"),/permission denied/);
  await assert.rejects(admin.issue("invite",crypto.randomUUID(),{...samplePlacement,resident:ids.staff}),/INVALID_RESIDENT/);
});
test("link renewal and revocation invalidate the old link, code and verified session, including use on another assignment", async () => {
  const first = await invite("ต่ออายุ"), other = await invite("แยกใบ");
  const {session} = await verify(first);
  const savedCode = latestCode();
  await assert.rejects(submit(other,session),/SESSION/);
  await assert.rejects(env.edge({...first,id:other.id,action:"code"}),/LINK/);
  await admin.issue("resend",first.id,{version:1});
  const next = latestLink();
  await assert.rejects(submit(first,session),/LINK/);
  await assert.rejects(env.edge({...next,action:"verify",code:savedCode}),/CODE/);
  await admin.review(first.id,2,"revoke");
  await assert.rejects(env.edge({...next,action:"code"}),/LINK/);
});
test("only a verified evaluator can revise a returned original and the complete revision history is kept", async () => {
  const first = await invite("ทบทวน");
  const v1 = await verify(first);
  await submit(first,v1.session,"ฉบับแรก");
  await admin.issue("return",first.id,{version:2,note:"ขอตัวอย่างเรื่องการสื่อสาร"});
  const next = latestLink();
  assert.equal((await resident.results()).some(r => r.id === first.id),false);
  await assert.rejects(submit(first,v1.session),/LINK/);
  const v2 = await verify(next);
  assert.equal(v2.form.feedback,"ฉบับแรก");
  assert.equal(v2.form.note,"ขอตัวอย่างเรื่องการสื่อสาร");
  await submit(next,v2.session,"ฉบับทบทวน");
  await admin.review(first.id,4,"accept");
  await admin.review(first.id,5,"publish");
  const history = await admin.history(first.id);
  assert.deepEqual(history.filter(e => e.action === "submit").map(e => e.feedback),["ฉบับทบทวน","ฉบับแรก"]);
  assert.equal((await resident.results()).find(r => r.id === first.id).feedback,"ฉบับทบทวน");
});
test("OTP rate/attempt/expiry limits and expired invitation/session are enforced by the database", async () => {
  const link = await invite("เวลา");
  await env.edge({...link,action:"code"});
  const code = latestCode(), wrong = code === "111111" ? "222222" : "111111";
  await assert.rejects(env.edge({...link,action:"code"}),/WAIT/);
  for (let i=0;i<5;i++) await assert.rejects(env.edge({...link,action:"verify",code:wrong}),/CODE/);
  await assert.rejects(env.edge({...link,action:"verify",code}),/CODE/);
  const age = field => env.db.query("update private.rc_elective_invites set " + field + "=now()-interval '1 day' where id=$1",[link.id]);
  await age("code_sent_at"); await env.edge({...link,action:"code"});
  await age("code_until");
  await assert.rejects(env.edge({...link,action:"verify",code:latestCode()}),/CODE/);
  await age("code_sent_at"); const {session} = await verify(link);
  await age("session_until"); await assert.rejects(submit(link,session),/SESSION/);
  await age("expires_at"); await assert.rejects(env.edge({...link,action:"code"}),/LINK/);
});
test("an unconfirmed email stays in the Admin queue; explicit resend recovers without duplicate records", async () => {
  const id = crypto.randomUUID();
  env.setMailAvailable(false);
  try {
    assert.deepEqual(await admin.issue("invite",id,{...samplePlacement,institution:"ทดสอบอีเมล"}),{delivery:"unconfirmed"});
  } finally { env.setMailAvailable(true); }
  assert.equal((await record(id)).delivery,"unconfirmed");
  await admin.issue("resend",id,{version:1});
  assert.equal((await record(id)).delivery,"sent");
  await assert.rejects(admin.issue("invite",crypto.randomUUID(),{...samplePlacement,institution:"ทดสอบอีเมล"}),/duplicate/);
});
