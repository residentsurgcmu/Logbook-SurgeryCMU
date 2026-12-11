import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { accountHelpers, electiveRehearsal, fixtureIds as ids, samplePlacement, rehearsalMigrations } from "./support/elective-rehearsal.mjs";
import { monthlyGraph } from "../src/monthlyAssessment.js";
import { electiveMonth, invitationFromHash } from "../src/electiveFeedback.js";

const read = file => readFile(new URL(file,import.meta.url),"utf8");
let env, admin, resident;
before(async () => {
  const [bootstrap,migration,accountSql] = await Promise.all([
    read("./support/supabase-grants-bootstrap.sql"), Promise.all(rehearsalMigrations.map(file => read("../" + file))).then(sql => sql.join("\n")),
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
const signedSheet = (options = {}) => ({
  scores: Array(20).fill(4), logs: ["ครบ","ไม่ครบ"], evidence: {version:2,flags:{}}, red_flag: false, absent_days: 0, ...options,
});
const decision = (outcome = "ผ่าน", reason = "ถึงเกณฑ์ของเดือน") => ({ outcome, reason, feedback: "ฝึกสรุปประเด็น" });
const submit = (link,session,sheet=signedSheet()) => env.edge({...link,action:"submit",session,sheet,confirmed:true});

test("the verified guest signs a monthly sheet; only its resident sees the reviewed scores, outcome and graph inputs after publication", async () => {
  const link = await invite("นำร่อง");
  const {session,form} = await verify(link);
  assert.equal(form.resident,"นพ. อรุณ ตัวอย่าง");
  assert.equal(form.evaluator,samplePlacement.evaluator);
  assert.equal(electiveMonth(form.month),electiveMonth(samplePlacement.start));
  assert.equal(form.sheet,null);
  await assert.rejects(env.edge({...link,action:"verify",code:latestCode()}),/CODE/);
  await assert.rejects(env.edge({...link,action:"submit",session,feedback:"text only",confirmed:true}),/INVALID/);
  const receipts = await Promise.all([submit(link,session),submit(link,session)]);
  assert.ok(receipts[0].signed_at);
  assert.equal(receipts[0].signed_at, receipts[1].signed_at);
  assert.equal((await record(link.id)).revision,1);
  assert.equal((await resident.results()).length,0);
  await assert.rejects(admin.review(link.id,2,"publish"),/STAGE/);
  await assert.rejects(admin.review(link.id,2,"accept",decision("ไม่ผ่าน")),/RUBRIC/);
  await assert.rejects(admin.review(link.id,2,"accept",decision("ผ่าน"," ")),/INVALID/);
  await admin.review(link.id,2,"accept",decision());
  assert.equal((await resident.results()).length,0);
  await assert.rejects(admin.review(link.id,2,"publish"),/STALE/);
  await admin.review(link.id,3,"publish");
  const [row] = await resident.results();
  assert.equal(row.source,"elective"); assert.equal(row.round_id,link.id);
  assert.equal(row.unit,"Elective · นำร่อง"); assert.equal(row.reason,"ถึงเกณฑ์ของเดือน");
  assert.equal(row.feedback,"ฝึกสรุปประเด็น"); assert.deepEqual(row.item_means.map(Number), signedSheet().scores);
  assert.deepEqual(row.logs,["ครบ","ไม่ครบ"]);
  assert.deepEqual(monthlyGraph(row).map(p=>p.value),[80,80,80,80,80,80,80,100,50]);
  assert.ok(!("email" in row) && !("evidence" in row) && !("sheet" in row));
  assert.deepEqual(await env.api(ids.other).results(),[]);
  await assert.rejects(env.api(ids.other).acknowledge(link.id),/STAGE/);
  await resident.acknowledge(link.id); await resident.acknowledge(link.id);
  assert.ok((await resident.results())[0].acknowledged_at);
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
  await assert.rejects(env.call("anon",null,"rc_resident_monthly_results"),/permission denied/);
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
  await submit(first,v1.session,signedSheet({scores:Array(20).fill(3)}));
  await admin.issue("return",first.id,{version:2,note:"ขอทบทวนคะแนนการสื่อสาร"});
  const next = latestLink();
  assert.equal((await resident.results()).some(r => r.round_id === first.id),false);
  await assert.rejects(submit(first,v1.session),/LINK/);
  const v2 = await verify(next);
  assert.deepEqual(v2.form.sheet.scores,Array(20).fill(3));
  assert.equal(v2.form.note,"ขอทบทวนคะแนนการสื่อสาร");
  await submit(next,v2.session,signedSheet());
  await admin.review(first.id,4,"accept",decision());
  await admin.review(first.id,5,"publish");
  const history = await admin.history(first.id);
  assert.deepEqual(history.filter(e => e.action === "submit").map(e => e.sheet.scores[0]),[4,3]);
  const row=(await resident.results()).find(r => r.round_id === first.id);
  assert.equal(Number(row.item_means[0]),4);
  const approved=history.find(e=>e.action==="accept");
  assert.equal(approved.reason,row.reason);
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

test("the shared monthly rubric agrees on boundaries, single 1, attendance, documentation and committee stops for both paths", async () => {
  const withFirst = scores => [...scores,...Array(20-scores.length).fill(4)];
  const withSection = (offset, values) => {
    const scores = Array(20).fill(4);
    scores.splice(offset, values.length, ...values);
    return signedSheet({scores});
  };
  const cases = [
    [signedSheet({scores:withFirst([3,3,3,3,4,4,4,4])}),"ผ่าน"], // 28/40
    [signedSheet({scores:withFirst([3,3,3,3,3,4,4,4])}),"ไม่ผ่าน"], // 27/40
    [signedSheet({scores:withFirst([2,2,2,5,5,5,5,5])}),"ผ่าน แต่ต้องติดตาม"],
    [withSection(8,[3,3,4,4]),"ผ่าน"], [withSection(8,[3,3,3,4]),"ไม่ผ่าน"],
    [withSection(12,[3,3,3,3,3,3]),"ผ่าน"], [withSection(12,[2,3,3,3,3,3]),"ไม่ผ่าน"],
    [withSection(18,[3,3]),"ผ่าน"], [withSection(18,[2,3]),"ไม่ผ่าน"],
    [signedSheet({scores:withFirst([4,4,4,4,4,4,3,1]),evidence:{version:2,flags:{},8:{date:"2026-11-01",text:"เหตุการณ์สมมติที่เก็บภายใน"}}}),"ไม่ผ่าน"],
    [signedSheet({absent_days:1}),"ไม่ผ่าน"], [signedSheet({logs:["ครบ","ไม่ทำ"]}),"ไม่ผ่าน"],
    [signedSheet({red_flag:true,evidence:{version:2,flags:{"6.1":{date:"2026-11-02",text:"เหตุการณ์สมมติที่ต้องพิจารณา"}}}}),"committee"],
  ];
  for (const [idx,[sheet,outcome]] of cases.entries()) {
    const link=await invite("ทดสอบเกณฑ์ "+idx);
    const {session}=await verify(link); await submit(link,session,sheet);
    const officeRow=(await admin.office()).invites.find(r=>r.id===link.id);
    assert.equal(officeRow.required_outcome,outcome);
    let round=null;
    const act=(user,action,payload={})=>env.call("authenticated",user,"rc_monthly_record",{p_round:round,p_action:action,p_data:{revision:1,...payload}});
    round=await act(ids.admin,"create",{resident:ids.resident,unit:"หน่วยทดสอบ "+idx,month:"2026-11-01",roster:[ids.staff],coordinator:ids.staff,education:ids.admin});
    await act(ids.staff,"sign",sheet);
    await act(ids.staff,"close");
    if (outcome==="committee") {
      await assert.rejects(act(ids.staff,"review",{...decision(),logs:sheet.logs}),/Committee/);
      await assert.rejects(admin.review(link.id,2,"accept",decision()),/COMMITTEE/);
      await assert.rejects(admin.review(link.id,2,"publish"),/STAGE/);
      assert.ok(!(await resident.results()).some(r=>r.round_id===link.id));
      continue;
    }
    await act(ids.staff,"review",{...decision(outcome),logs:sheet.logs}); await act(ids.staff,"notify"); await act(ids.staff,"publish");
    await admin.review(link.id,2,"accept",decision(outcome)); await admin.review(link.id,3,"publish");
    const history=await resident.results();
    const unit=history.find(r=>r.source==="unit"&&r.round_id===round);
    const ext=history.find(r=>r.source==="elective"&&r.round_id===link.id);
    assert.equal(ext.outcome,unit.outcome); assert.deepEqual(ext.logs,unit.logs);
    assert.deepEqual(ext.item_means.map(Number),unit.item_means.map(Number));
    assert.ok(!JSON.stringify(ext).includes("เหตุการณ์สมมติที่เก็บภายใน"));
  }
});
test("both entry points require a complete monthly sheet, including dated evidence for a 1 or a red flag", async()=>{
  const link=await invite("ความครบถ้วน"), {session}=await verify(link);
  let round=null;
  const act=(user,action,payload)=>env.call("authenticated",user,"rc_monthly_record",{p_round:round,p_action:action,p_data:{revision:1,...payload}});
  round=await act(ids.admin,"create",{resident:ids.resident,unit:"ทดสอบข้อมูลไม่ครบ",month:"2026-11-01",roster:[ids.staff],coordinator:ids.staff,education:ids.admin});
  for (const patch of [{scores:Array(19).fill(4)},{scores:Array(20).fill(6)},{scores:Array(20).fill(null)},
    {logs:["ครบ"]},{logs:["ครบ",""]},{scores:[1,...Array(19).fill(5)]},{red_flag:true},{absent_days:32}]) {
    await assert.rejects(submit(link,session,signedSheet(patch)),/INVALID/);
    await assert.rejects(act(ids.staff,"sign",signedSheet(patch)),/INVALID|Record event|Record red flag/);
  }
  await assert.rejects(env.edge({...link,action:"submit",session,sheet:signedSheet(),confirmed:false}),/INVALID/);
  assert.equal((await record(link.id)).stage,"invited");
});
test("a rotation crossing a month boundary permits both months as distinct assignments",async()=>{
  const placement={...samplePlacement,institution:"รอบข้ามเดือน",start:"2026-11-20",end:"2026-12-10"};
  for (const month of ["2026-11","2026-12"]) {
    await admin.issue("invite",crypto.randomUUID(),{...placement,month});
    const {form}=await verify(latestLink()); assert.equal(form.month,month+"-01");
  }
  await assert.rejects(admin.issue("invite",crypto.randomUUID(),{...placement,month:"2027-01"}));
});
test("dated categories, comments and the signing time persist privately on the signed revision", async () => {
  const link = await invite("แบบพับหมวด");
  const {session} = await verify(link);
  const note = {date:"2026-11-12",text:"เหตุการณ์สมมติสำหรับการทดสอบ"};
  const evidence = {version:2,flags:{"6.1":note,"6.6":note},8:note,strength:"จุดเด่นสมมติ",growth:"ข้อเสนอแนะสมมติ"};
  const base = signedSheet({red_flag:true,scores:[4,4,4,4,4,4,4,1,...Array(12).fill(4)]});
  for (const invalid of [
    {red_flag:"รูปแบบเดิม"}, {...evidence,flags:null}, {...evidence,flags:{}},
    {...evidence,flags:{"6.7":note}}, {...evidence,flags:{"6.2":{text:"ขาดวันที่"}}},
    {...evidence,flags:{"6.4":{date:"2026-02-30",text:"วันที่ไม่ถูกต้อง"}}},
    {...evidence,8:{date:"2026-11-12",text:" "}},
  ]) await assert.rejects(submit(link,session,{...base,evidence:invalid}),/INVALID/);
  const receipt = await submit(link,session,{...base,evidence});
  const item = await record(link.id);
  assert.deepEqual(item.sheet.evidence,evidence);
  assert.equal(item.signed_at,receipt.signed_at);
  const history = await admin.history(link.id);
  assert.equal(history.find(e=>e.action==="submit").signed_at,item.signed_at);
  assert.equal(item.required_outcome,"committee");
  await assert.rejects(admin.review(item.id,item.version,"accept",decision()),/COMMITTEE/);
  assert.ok(!(await resident.results()).some(r=>r.round_id===link.id));
});
