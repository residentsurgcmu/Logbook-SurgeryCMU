import assert from "node:assert/strict";
import test from "node:test";
import {randomUUID} from "node:crypto";
import {communicationsDb} from "./support/communicationsDb.mjs";
import {setCalendarEvent,testSubscription} from "./support/pushScenario.mjs";
import {handlePush} from "../supabase/functions/monthly-web-push/handler.mjs";
import {buildAssessmentInbox} from "../src/assessmentInbox.js";

test("Mailbox ownership, claims, reply history and monthly Push delivery run against PostgreSQL", async t=>{
  const f=await communicationsDb();
  const {db,people:p,mailbox,device,worker,monthly,prepareRound,scalar,call}=f;
  const msg=(body,messageId=randomUUID())=>({body,messageId});
  const thread=randomUUID(), data={subject:"ตารางไม่ขึ้น",body:"เปิดหน้าตารางแล้วไม่เห็นรายการ",category:"schedule",page:"schedule"};
  try{
    await t.test("sender access and removable allowlisted context",async()=>{
      assert.equal((await mailbox(p.support,"access")).support,true);assert.equal((await mailbox(p.office,"access")).support,false);
      assert.deepEqual(await mailbox(p.a,"list"),[]);
      await assert.rejects(mailbox(p.a,"create",randomUUID(),{...data,page:"https://example.test/?case=private"}));
      assert.equal((await mailbox(p.a,"create",thread,data)).page,"schedule");
      assert.equal((await mailbox(p.a,"create",thread,data)).messages.length,1);
      const other=await mailbox(p.staff,"create",randomUUID(),{...data,page:""});assert.equal(other.page,null);
      assert.equal((await mailbox(p.a,"list")).length,1);assert.equal((await mailbox(p.b,"list")).length,0);
      for (const user of [p.b,p.office])await assert.rejects(mailbox(user,"open",thread),/MAILBOX_UNAVAILABLE/);
      assert.equal((await mailbox(p.support,"list")).length,2);
    });
    await t.test("two claimants, retry-safe replies and closed conversations",async()=>{
      const claims=await Promise.all([mailbox(p.support,"claim",thread),mailbox(p.second,"claim",thread)]);
      assert.equal(claims[0].assignee,claims[1].assignee);
      const assigned=claims[0].assignee===p.support.id?p.support:p.second, other=assigned===p.support?p.second:p.support;
      await assert.rejects(mailbox(other,"reply",thread,msg("test")),/MAILBOX_ASSIGNEE/);
      const reply=msg("ลองเปิดตารางอีกครั้งได้เลย");
      await mailbox(assigned,"reply",thread,reply);await mailbox(assigned,"reply",thread,reply);
      await mailbox(p.a,"reply",thread,msg("เปิดได้แล้ว"));
      assert.equal((await mailbox(p.a,"open",thread)).state,"claimed");
      await mailbox(assigned,"close",thread);
      const closed=await mailbox(p.a,"open",thread);assert.equal(closed.state,"closed");assert.equal(closed.messages.length,3);
      assert.equal(closed.unread.length,1);await assert.rejects(mailbox(p.a,"reply",thread,msg("เพิ่ม")),/MAILBOX_CLOSED/);
      const events=(await call(p.a,"select * from public.resident_notifications"));
      const [item]=buildAssessmentInbox({user:p.a},events);assert.equal(item.mailboxThreadId,thread);assert.equal(item.isUnread,true);
      assert.equal((await call(p.b,"select * from public.resident_notifications")).length,0);
      assert.equal((await call(p.office,"select * from public.resident_notifications")).length,0);
      assert.equal(await scalar(p.a,"select read_at from public.resident_notifications where id=$1",[closed.unread[0]]),null);
      await call(p.a,"update public.resident_notifications set read_at=now() where id=$1",[closed.unread[0]]);
      assert.equal((await mailbox(p.a,"open",thread)).unread.length,0);
    });
    await t.test("per-device topics, Friday scan window and calendar audience, time and cancellation",async()=>{
      const aId=randomUUID(),staffId=randomUUID(), bId=randomUUID();
      await device(p.a,"add",aId,testSubscription(aId,["friday_qr","grand_7"]));
      await device(p.b,"add",bId,testSubscription(bId,["grand_7","grand_3"]));
      await device(p.staff,"add",staffId,testSubscription(staffId,["grand_3","friday_qr"]));
      const choices=(actor,id,values=null)=>scalar(actor,"select public.rc_push_topics($1,$2)",[id,values]);
      assert.deepEqual(await choices(p.a,aId),["friday_qr","grand_7"]);
      await assert.rejects(choices(p.a,aId,["epa_request"]),/PUSH_TOPICS/);
      await assert.rejects(choices(p.b,aId,[]),/PUSH_UNAVAILABLE/);
      await db.query("update private.rc_push_installations set enrolled_at=now()-interval '2 days' where id=any($1::uuid[])",[[aId,bId,staffId]]);
      const {id:seven}=await setCalendarEvent(f);const {id:three}=await setCalendarEvent(f,{days:3,audience:"all"});
      const {id:cancel}=await setCalendarEvent(f,{status:"cancelled"});await setCalendarEvent(f,{kind:"activity"});
      const round=randomUUID(), other=randomUUID(),past=randomUUID();
      await db.query("insert into public.resident_round_sessions(id,meeting_date,starts_at,ends_at,conference_name) values ($1,'2026-12-11',now()-interval '2 min',now()+interval '1 hour',null),($2,'2026-12-11',now()-interval '2 min',now()+interval '1 hour','Conference ย่อย'),($3,'2026-12-11',now()-interval '2 hours',now()-interval '1 hour',null)",[round,other,past]);
      await db.query("insert into public.resident_round_attendance values($1,$2)",[round,p.staff.id]);
      const claims=await worker("claim");
      const deliveries=await Promise.all(claims.map(job=>worker("prepare",{p_job:job})));
      const targets=[];
      for(const d of deliveries.filter(Boolean)){
        const result=await worker("verify",{p_job:d.job,p_proof:d.proof,p_install:d.binding});
        const owner=d.binding===aId?p.a:d.binding===staffId?p.staff:p.b;
        await worker("finish",{p_job:d.job,p_result:"accepted"});
        const target=await scalar(owner,"select public.rc_push_open($1)",[d.job]);
        assert.equal(target.kind,result.kind);assert.equal(result.notice,d.job);
        assert.equal(await scalar(owner===p.b?p.a:p.b,"select public.rc_push_open($1)",[d.job]),null);
        targets.push({owner:owner.id,...target,job:d.job,delivery:d});
      }
      assert.equal(targets.length,4);
      assert.deepEqual(targets.filter(x=>x.kind==="friday_qr").map(x=>x.owner),[p.a.id]);
      assert.deepEqual(targets.filter(x=>x.kind==="grand_7").map(x=>x.event),[seven]);
      assert.equal(targets.filter(x=>x.kind==="grand_3" && x.event===three).length,2);
      assert.equal(targets.some(x=>x.event===cancel),false);
      assert.deepEqual(await worker("claim"),[]);
      const sevenJob=targets.find(x=>x.event===seven);await choices(p.a,aId,["friday_qr"]);
      assert.equal(await worker("verify",{p_job:sevenJob.job,p_proof:sevenJob.delivery.proof,p_install:aId}),null);
      await db.query("update public.resident_calendar_events set status='cancelled' where id=$1",[seven]);
      assert.equal(await scalar(p.a,"select public.rc_push_open($1)",[sevenJob.job]),null);
      await db.query("update public.resident_round_sessions set closed_at=now() where id=$1",[round]);
      assert.equal(await scalar(p.a,"select public.rc_push_open($1)",[targets.find(x=>x.kind==="friday_qr").job]),null);
      for(const [actor,id] of [[p.a,aId],[p.b,bId],[p.staff,staffId]])await device(actor,"remove",id);
    });
    await t.test("EPA/PBA new request, 24-hour reminder and signed result follow their own recipient's choices",async()=>{
      const a=randomUUID(),staff=randomUUID(),request=randomUUID(),assessed=randomUUID();
      await device(p.a,"add",a,testSubscription(a,["epa_result"]));
      await device(p.staff,"add",staff,testSubscription(staff,["epa_request","epa_reminder"]));
      await db.query("update private.rc_push_installations set enrolled_at=now()-interval '30 hours' where id=$1",[staff]);
      await db.query("insert into public.resident_assessment_requests(id,status,staff_id,resident_id) values($1,'pending',$2,$3)",[request,p.staff.id,p.a.id]);
      const first=await worker("claim");assert.equal(first.length,1);
      const check=async(job,owner,kind,id)=>{
        const d=await worker("prepare",{p_job:job});assert.ok(d);
        assert.equal((await worker("verify",{p_job:job,p_proof:d.proof,p_install:d.binding})).kind,kind);
        await worker("finish",{p_job:job,p_result:"accepted"});
        const target=await scalar(owner,"select public.rc_push_open($1)",[job]);assert.equal(target.request,id);
        return target;
      };
      await check(first[0],p.staff,"epa_request",request);
      await db.query("update public.resident_assessment_requests set submitted_at=now()-interval '25 hours' where id=$1",[request]);
      const reminders=await worker("claim");assert.equal(reminders.length,1);await check(reminders[0],p.staff,"epa_reminder",request);
      assert.deepEqual(await worker("claim"),[]);
      await db.query("update public.resident_assessment_requests set status='completed', assessment_id=$2 where id=$1",[request,assessed]);
      const results=await worker("claim");assert.equal(results.length,1);assert.equal((await check(results[0],p.a,"epa_result",request)).assessment,assessed);
      assert.equal(await scalar(p.staff,"select public.rc_push_open($1)",[first[0]]),null);
      assert.equal(await scalar(p.b,"select public.rc_push_open($1)",[results[0]]),null);
      for(const [actor,id] of [[p.a,a],[p.staff,staff]])await device(actor,"remove",id);
    });
    await t.test("only the owner's enrolled devices on publication, correct older round and explicit acknowledgement",async()=>{
      const a1=randomUUID(),a2=randomUUID(),b=randomUUID();
      const sub=id=>({endpoint:"https://fcm.googleapis.com/fcm/send/"+id,keys:{p256dh:"X".repeat(87),auth:"Y".repeat(22)}});
      await device(p.a,"add",a1,sub(a1));await device(p.a,"add",a2,sub(a2));await device(p.b,"add",b,sub(b));
      await assert.rejects(device(p.b,"add",a1,sub(a1)));await assert.rejects(device(p.staff,"add",randomUUID(),sub(b)));
      await assert.rejects(device(p.a,"add",randomUUID(),{...sub(a1),endpoint:"https://example.test/path"}));
      const old=await prepareRound(p.a,"UGI"), newer=await prepareRound(p.a,"Trauma");
      assert.deepEqual(await worker("claim"),[]);await monthly(p.staff,old,"publish");
      const batches=await Promise.all([worker("claim"),worker("claim")]), jobs=batches.flat();assert.equal(jobs.length,2);assert.equal(new Set(jobs).size,2);
      const first=await worker("prepare",{p_job:jobs[0]});assert.ok([a1,a2].includes(first.binding));
      const proof={p_job:first.job,p_proof:first.proof,p_install:first.binding};assert.equal(await worker("verify",{...proof,p_proof:randomUUID()}),null);
      const n=await worker("verify",proof);await worker("finish",{p_job:first.job,p_result:"accepted"});
      const second=await worker("prepare",{p_job:jobs[1]});
      assert.notEqual(second.binding,first.binding);
      await worker("finish",{p_job:second.job,p_result:"unknown"});assert.deepEqual(await worker("claim"),[]);
      await monthly(p.staff,newer,"publish");
      const exact=(user,id)=>scalar(user,"select public.rc_monthly_notice_result($1)",[id]);
      assert.equal((await exact(p.a,n.notice)).round_id,old);assert.equal((await exact(p.a,n.notice)).acknowledged_at,null);
      assert.equal(await exact(p.b,n.notice),null);
      await monthly(p.a,old,"ack");assert.ok((await exact(p.a,n.notice)).acknowledged_at);
      await device(p.a,"remove",first.binding);assert.equal(await worker("verify",proof),null);
      await db.query("delete from auth.sessions where id=$1",[p.a.session]);
      assert.deepEqual(await worker("claim"),[]);
      assert.equal(await worker("verify",{p_job:second.job,p_proof:second.proof,p_install:second.binding}),null);
      assert.equal(await device(p.b,"status",b),true);
    });
  }finally{await db.close();}
});
test("Web Push dispatcher sends only a binding and an opaque receipt; ambiguous delivery is final",async()=>{
  const job=randomUUID(),binding=randomUUID(),proof=randomUUID(),notice=randomUUID();
  let status="",hit=0,completed=false,providerStatus=201,endpoint="https://web.push.apple.com/synthetic";
  const actions=[];
  const api={enabled:true,canSign:true,secret:"synthetic-secret",async rpc(action,params){
    actions.push(action);
    if(action==="claim"){if(completed)return [];completed=true;return [job];}
    if(action==="prepare")return {job,binding,proof,subscription:{endpoint}};
    if(action==="finish")status=params.p_result;
    if(action==="verify")return params.p_proof===proof?{notice}:null;
  },async send(sub,payload){hit++;assert.deepEqual(payload,{job,binding,proof});if(!providerStatus)throw Error("Simulated network interruption");return {ok:providerStatus===201,status:providerStatus};}};
  const request=(body,secret)=>new Request("https://local.test",{method:"POST",headers:secret?{"x-rc-push-secret":secret}:{},body:JSON.stringify(body)});
  assert.equal((await handlePush(request({action:"dispatch"}),api)).status,403);
  for(const [code,expected] of [[201,"accepted"],[410,"expired"],[0,"unknown"],[503,"unknown"],[400,"failed"]]){
    completed=false;providerStatus=code;await handlePush(request({action:"dispatch"},api.secret),api);assert.equal(status,expected);
  }
  await handlePush(request({action:"dispatch"},api.secret),api);assert.equal(hit,5);
  completed=false;endpoint="https://example.test/unapproved";await handlePush(request({action:"dispatch"},api.secret),api);assert.equal(hit,5);
  assert.equal((await handlePush(request({action:"verify",job,binding,proof:randomUUID()}),api)).status,404);
  assert.deepEqual(await (await handlePush(request({action:"verify",job,binding,proof}),api)).json(),{notice});
  api.enabled=false;assert.equal((await handlePush(request({action:"dispatch"},api.secret),api)).status,503);
});
