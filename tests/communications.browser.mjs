import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {setCalendarEvent} from "./support/pushScenario.mjs";
import {createRequire} from "node:module";
import {mkdir} from "node:fs/promises";
import {communicationsDb} from "./support/communicationsDb.mjs";
import {checkActionDialogs} from "./support/actionDialogs.mjs";
const {chromium}=createRequire(import.meta.url)("playwright");
const origin=process.env.RC_TEST_ORIGIN || "http://127.0.0.1:5192";
const apiHost=process.env.RC_FIXTURE_HOST || "aaaaaaaaaaaaaaaaaaaa.supabase.co",shots=process.env.RC_SCREENSHOT_DIR;
const f=await communicationsDb(),{people}=f;
const browser=await chromium.launch({headless:true,executablePath:process.env.RC04_CHROME,args:["--no-sandbox","--disable-dev-shm-usage","--disable-gpu","--no-zygote","--renderer-process-limit=3"]});
const btn=(root,name)=>root.getByRole("button",{name,exact:true});
const harness=(user)=>`<!doctype html><html lang="th"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><script src="/rc-push-store.js"></script><div id="root"></div><script>window.__fixtureUser=${JSON.stringify(user)}</script><script type="module" src="/tests/support/communicationsHarness.jsx"></script></html>`;
async function context(actor,width,height){
  const ctx=await browser.newContext({viewport:{width,height},deviceScaleFactor:1});
  await ctx.addInitScript(({actor,host})=>{
    window.__requested=0;window.__decision="denied";let perm=sessionStorage.getItem("fixture-permission") || "default";
    Object.defineProperty(Notification,"permission",{get:()=>perm,configurable:true});
    Notification.requestPermission=async()=>{window.__requested++;perm=window.__decision;sessionStorage.setItem("fixture-permission",perm);return perm;};
    const storedSubscription=()=>{
      const base=JSON.parse(sessionStorage.getItem("fixture-subscription") || "null");
      return base && {endpoint:base.endpoint,toJSON:()=>base,unsubscribe:async()=>{sessionStorage.removeItem("fixture-subscription");return true;}};
    };
    PushManager.prototype.getSubscription=async()=>storedSubscription();
    PushManager.prototype.subscribe=async()=>{
      const base={endpoint:"https://fcm.googleapis.com/fcm/send/"+crypto.randomUUID(),keys:{p256dh:"X".repeat(87),auth:"Y".repeat(22)}};
      sessionStorage.setItem("fixture-subscription",JSON.stringify(base));return storedSubscription();
    };
    const b64=obj=>btoa(JSON.stringify(obj)).replaceAll("+","-").replaceAll("/","_").replaceAll("=","");
    const payload={sub:actor.id,session_id:actor.session,exp:Math.floor(Date.now()/1000)+6000};
    const token=b64({alg:"HS256",typ:"JWT"})+"."+b64(payload)+".AA";
    localStorage.setItem("sb-"+host.split(".")[0]+"-auth-token",JSON.stringify({access_token:token,token_type:"bearer",refresh_token:"synthetic",expires_in:6000,expires_at:payload.exp,user:{id:actor.id,aud:"authenticated"}}));
  },{actor,host:apiHost});
  await ctx.route("**/*",async route=>{
    const req=route.request(),u=new URL(req.url());
    if(u.origin===origin && req.isNavigationRequest() && u.pathname==="/")return route.fulfill({contentType:"text/html",body:harness(actor)});
    if(u.origin===origin && u.pathname==="/fixture/inbox")return route.fulfill({json:await f.call(actor,"select * from public.resident_notifications where recipient_id=$1 order by created_at desc,id desc",[actor.id])});
    if(u.origin===origin && u.pathname==="/fixture/assessment"){
      const {rows}=await f.db.query("select * from public.resident_assessment_requests where staff_id=$1 or resident_id=$1",[actor.id]);
      const template={id:"epa-fixture",template_code:"EPA-1",template_type:"EPA",title:"การประเมินผู้ป่วยบาดเจ็บ",score_options:["L1","L2","L3","L4","L5"],outcome_options:["ผ่าน","ไม่ผ่าน"],
        criteria:[{id:"criterion",criterion_code:"1",criterion_text:"ประเมินผู้ป่วยเบื้องต้น"}]};
      return route.fulfill({json:{profiles:[people.a,people.staff],templates:[template],
        epaProgress:[{template_id:template.id,template_code:template.template_code,met:false,attempts_used:0,attempts_cap:3,attempts_this_year:0}],
        requests:rows.map(r=>({...r,template_id:template.id,assessment_date:"2026-12-11",attempt_number:1,procedure_or_activity:"กิจกรรมฝึกประเมินตัวอย่าง"})),
        assessments:rows.filter(r=>r.assessment_id).map(r=>({id:r.assessment_id,template_id:template.id,resident_id:r.resident_id,evaluator_id:r.staff_id,
          signed_at:r.submitted_at,resident_pgy:2,overall_outcome:"ผ่าน",resident_assessment_scores:[{criterion_id:"criterion",score:"L4"}]}))}});
    }
    if(u.origin===origin)return route.continue();
    if(u.hostname!==apiHost)return route.abort();
    const endpoint=u.pathname.split("/").pop(),p=req.postDataJSON()||{};
    try{
      if(endpoint==="rc_mailbox")return route.fulfill({json:await f.mailbox(actor,p.p_action,p.p_thread,p.p_data)});
      if(endpoint==="rc_monthly_workspace")return route.fulfill({json:await f.scalar(actor,"select public.rc_monthly_workspace()")});
      if(endpoint==="rc_monthly_record" && p.p_action==="publish")return route.fulfill({json:await f.monthly(actor,p.p_round,"publish",p.p_data)});
      if(endpoint==="rc_elective_office")return route.fulfill({json:{invites:[],residents:[people.a]}});
      if(endpoint==="rc_monthly_push_device")return route.fulfill({json:await f.device(actor,p.p_action,p.p_id,p.p_sub)});
      if(endpoint==="rc_push_topics")return route.fulfill({json:await f.scalar(actor,"select public.rc_push_topics($1,$2)",[p.p_id,p.p_topics])});
      if(endpoint==="rc_push_open")return route.fulfill({contentType:"application/json",body:JSON.stringify(await f.scalar(actor,"select public.rc_push_open($1)",[p.p_job]))});
      if(endpoint==="list_resident_calendar_events")return route.fulfill({json:await f.scalar(actor,"select public.list_resident_calendar_events($1,$2,$3)",[p.p_from,p.p_to,p.p_admin])});
      if(endpoint==="rc_monthly_notice_result"){const value=await f.scalar(actor,"select public.rc_monthly_notice_result($1)",[p.p_notice]);return route.fulfill({contentType:"application/json",body:JSON.stringify(value)});}
      // This fixture has unit publications only. Mirror the combined history RPC's source column.
      if(endpoint==="rc_resident_monthly_results")return route.fulfill({json:await f.call(actor,"select 'unit' as source, m.* from public.rc_monthly_results() m order by month desc, unit")});
      if(endpoint==="rc_monthly_record" && p.p_action==="ack")return route.fulfill({json:await f.monthly(actor,p.p_round,"ack")});
      if(endpoint==="resident_notifications"){
        const ids=(u.searchParams.get("id")||"").replace(/^in\.\(|\)$/g,"").split(",").filter(Boolean);
        if(req.method()==="PATCH")return route.fulfill({json:await f.call(actor,"update public.resident_notifications set read_at=now() where id=any($1::uuid[]) and recipient_id=$2 and read_at is null returning id,read_at",[ids,actor.id])});
        return route.fulfill({json:await f.call(actor,"select * from public.resident_notifications where recipient_id=$1",[actor.id])});
      }
      if(endpoint==="rc_notif_get_my_preferences")return route.fulfill({json:{user_id:actor.id,completed_web:true,request_web:true,reminder_web:true,request_email:true,reminder_email:true,version:1}});
      return route.fulfill({json:[]});
    } catch(e){return route.fulfill({status:400,json:{message:e.message,code:e.code}});}
  });
  const page=await ctx.newPage();page.setDefaultTimeout(8500);page.on("pageerror",e=>console.error("Browser error",e.message));await page.goto(origin);
  return {ctx,page};
}
async function nav(o,label,width){
  if(width<=900)await o.page.getByRole("button",{name:"เมนูเพิ่มเติม",exact:true}).click();
  await o.page.locator(".app-sidebar").getByRole("button",{name:label,exact:true}).click();
}
async function snap(page,name){if(shots){await page.evaluate(()=>document.fonts.ready);await page.screenshot({path:shots+"/"+name+".png"});}}
async function layout(page){assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);}
async function checkMonthlyNavigation(page,round,notice,width) {
  const section=async name=>{
    const picker=page.locator(".ms-section-picker select");
    if(await picker.isVisible())await picker.selectOption({label:name});
    else await page.getByRole("tab",{name,exact:true}).click();
  };
  const ackAt=id=>f.scalar(people.a,"select acknowledged_at from public.rc_monthly_results() where round_id=$1",[id]);
  const period=page.getByRole("combobox",{name:"เดือนและหน่วย"});
  const card=page.locator(".ms-monthly-result");
  const nav=page.locator(".ms-tabs:visible, .ms-section-picker:visible");
  await page.evaluate(()=>document.fonts.ready);
  const top=(await nav.boundingBox()).y;
  assert.equal(await btn(page,"กลับไป My Space").count(),0);
  await section("ภาพรวม");
  await btn(page,"จัดหน้า").waitFor();
  assert.equal((await nav.boundingBox()).y,top,"the section switcher stays in place");
  assert.ok(!new URL(page.url()).searchParams.has("monthlyNotice"));
  await section("ผลรายเดือน");
  await card.waitFor();
  assert.equal((await nav.boundingBox()).y,top);
  assert.equal(await btn(page,"จัดหน้า").count(),0);
  assert.equal(await btn(page,"กลับไป My Space").count(),0);
  await layout(page);
  if(width!==390)return;

  // A second unit sorts ahead of UGI. The link must still open the original round.
  const other=await f.prepareRound(people.a,"B&E");
  await f.monthly(people.staff,other,"publish");
  await page.goto(origin+"/?monthlyNotice="+notice);
  await period.waitFor();
  assert.equal(await period.inputValue(),round);
  assert.equal(await ackAt(round),null);
  await snap(page,"monthly-period-"+width);
  await period.selectOption(other);
  assert.ok(!new URL(page.url()).searchParams.has("monthlyNotice"));
  assert.equal(await ackAt(other),null);
  await btn(page,"รับทราบผล").click();
  await btn(page,"รับทราบแล้ว").waitFor();
  assert.ok(await ackAt(other));
  assert.equal(await ackAt(round),null);
  await page.getByRole("button",{name:/^เปิดการแจ้งเตือน/}).first().click();
  await page.getByRole("button",{name:"ประวัติทั้งหมด",exact:true}).click();
  await page.locator('a[href="?monthlyNotice='+notice+'"]').click();
  await period.waitFor();
  assert.equal(await period.inputValue(),round);
  assert.equal(await ackAt(round),null);
  assert.ok(await f.scalar(people.a,"select read_at from public.resident_notifications where id=$1",[notice]));

  // An invalid notice must not fall back to this account's published history.
  await page.goto(origin+"/?monthlyNotice="+randomUUID());
  await page.getByText("ไม่พบรายการที่เปิดได้",{exact:true}).waitFor();
  assert.equal(await card.count(),0);
  await section("ภาพรวม");await section("ผลรายเดือน");
  await period.waitFor();
  assert.equal(await period.inputValue(),other);
}
try{
  if(shots)await mkdir(shots,{recursive:true});
  for(const [width,height] of [[390,844],[1440,900],[320,640]]){
    const a=await context(people.a,width,height), box=await context(people.support,width,height);
    try{
      await btn(a.page,"แจ้งปัญหาหน้านี้").click();
      await a.page.getByLabel("หมวดเรื่อง").selectOption("schedule");
      await a.page.getByLabel("หัวข้อ",{exact:true}).fill("มองไม่เห็นตารางเวรวันนี้");
      await a.page.getByLabel("ข้อความ",{exact:true}).fill("เลือกเวรวันนี้แล้ว รายการยังไม่ขึ้นค่ะ");
      await btn(a.page,"เอาออก").click();await snap(a.page,"compose-"+width);
      await btn(a.page,"ส่งเรื่อง").click();
      await a.page.getByRole("heading",{name:"มองไม่เห็นตารางเวรวันนี้"}).waitFor();
      const thread=new URL(a.page.url()).searchParams.get("mailboxThread");assert.ok(thread);await a.page.reload();
      await a.page.getByText("เลือกเวรวันนี้แล้ว รายการยังไม่ขึ้นค่ะ",{exact:true}).waitFor();await layout(a.page);
      await nav(box,"กล่องร่วมทีมดูแล",width);
      const firstRow=box.page.locator(".mb-row").first();
      await firstRow.waitFor();
      assert.ok(await firstRow.evaluate(row=>row.scrollWidth<=row.clientWidth+1),"subject and status fit in the inbox");
      await box.page.getByRole("button",{name:/มองไม่เห็นตารางเวรวันนี้/}).first().click();await btn(box.page,"รับเรื่องนี้").click();
      await box.page.getByLabel("ตอบกลับ",{exact:true}).fill("ปรับตารางแล้วค่ะ ลองเปิดหน้าเวรวันนี้อีกครั้ง");
      await btn(box.page,"ส่งคำตอบ").click();await box.page.getByText("ปรับตารางแล้วค่ะ ลองเปิดหน้าเวรวันนี้อีกครั้ง",{exact:true}).waitFor();
      await snap(box.page,"support-"+width);
      const trigger=btn(box.page,"ปิดเรื่อง");
      const prompt=box.page.getByRole("alertdialog",{name:"ต้องการปิดเรื่องนี้หรือไม่"});
      const reply=box.page.getByRole("textbox",{name:"ตอบกลับ",exact:true});
      const focused=locator=>locator.evaluate(el=>document.activeElement===el);
      const closeRequests=[];
      box.page.on("request",req=>{
        if(req.url().endsWith("/rpc/rc_mailbox") && req.method()==="POST" && req.postDataJSON().p_action==="close")
          closeRequests.push(req.postDataJSON().p_thread);
      });
      await trigger.click();await prompt.waitFor();
      assert.ok(await prompt.evaluate(el=>el.matches(":modal")));
      assert.match(await prompt.evaluate(el=>document.getElementById(el.getAttribute("aria-describedby")).textContent),
        /มองไม่เห็นตารางเวรวันนี้.*อ่านประวัติการสนทนาได้.*ไม่สามารถส่งข้อความเพิ่มเติมได้/);
      assert.ok(await focused(btn(prompt,"ยกเลิก")));
      await snap(box.page,"close-confirm-"+width);
      await box.page.keyboard.press("Enter");await prompt.waitFor({state:"detached"});
      assert.ok(await focused(trigger));
      const draft="รอเช็กตารางอีกครั้ง";
      await reply.fill(draft);
      await box.page.locator(".mb-back").click();
      await btn(box.page.getByRole("alertdialog"),"เขียนต่อ").click();
      assert.equal(await reply.inputValue(),draft);
      for (const cancel of [
        ()=>box.page.keyboard.press("Escape"), ()=>btn(prompt,"ยกเลิกการปิดเรื่อง").click(),
        ()=>box.page.mouse.click(3,3), ()=>btn(prompt,"กลับไปเขียนต่อ").click()
      ]) {
        await trigger.click();await prompt.waitFor();
        assert.ok(await focused(btn(prompt,"กลับไปเขียนต่อ")));
        assert.ok(await btn(prompt,"ทิ้งร่างและปิดเรื่อง").isVisible());
        await cancel();await prompt.waitFor({state:"detached"});
        assert.equal(await reply.inputValue(),draft);
      }
      assert.deepEqual(closeRequests,[]);
      await box.page.locator(".mb-form textarea:focus").waitFor();
      if(width===390){
        // A failed close must leave a way to keep editing. While saving, reject dismissal and repeats.
        let release;
        const waitForResponse=new Promise(resolve=>{release=resolve;});
        const failClose=async route=>{
          if(route.request().postDataJSON()?.p_action!=="close")return route.fallback();
          await waitForResponse;
          await route.fulfill({status:400,json:{message:"fixture failure"}});
        };
        await box.page.route("**/rpc/rc_mailbox",failClose);
        try{
          await trigger.click();await btn(prompt,"ทิ้งร่างและปิดเรื่อง").click();
          const pending=btn(prompt,"กำลังปิดเรื่อง…");
          await pending.waitFor();assert.ok(await pending.isDisabled());
          await box.page.keyboard.press("Escape");assert.ok(await prompt.isVisible());
        } finally {release();}
        await prompt.getByRole("alert").waitFor();
        await box.page.unroute("**/rpc/rc_mailbox",failClose);
        await btn(prompt,"กลับไปเขียนต่อ").click();
        assert.equal(await reply.inputValue(),draft);
        assert.deepEqual(closeRequests.splice(0),[thread]);
      }
      if(width!==320)await reply.fill("");
      await trigger.click();await btn(prompt,width===320?"ทิ้งร่างและปิดเรื่อง":"ยืนยันปิดเรื่อง").click();
      await box.page.locator('b[data-state="closed"]').waitFor();
      assert.deepEqual(closeRequests,[thread]);
      assert.equal(await box.page.getByText(draft,{exact:true}).count(),0);
      assert.equal(await prompt.count(),0);
      assert.equal(await box.page.getByLabel("ตอบกลับ",{exact:true}).count(),0);
      await a.page.getByRole("button",{name:/^เปิดการแจ้งเตือน/}).first().click();
      await a.page.getByRole("link",{name:"เปิดเรื่อง",exact:true}).first().click();
      await a.page.locator('b[data-state="closed"]').waitFor();await a.page.getByText("ปรับตารางแล้วค่ะ ลองเปิดหน้าเวรวันนี้อีกครั้ง",{exact:true}).waitFor();
      assert.equal(new URL(a.page.url()).searchParams.get("mailboxThread"),thread);
      await snap(a.page,"sender-"+width);await layout(a.page);
      const wrong=await context(people.b,width,height);
      await wrong.page.goto(origin+"/?mailboxThread="+thread);await wrong.page.getByText("เปิดเรื่องนี้ไม่ได้",{exact:true}).waitFor();
      assert.equal(await wrong.page.getByRole("heading",{name:"มองไม่เห็นตารางเวรวันนี้"}).count(),0);await wrong.ctx.close();
      await a.page.getByRole("button",{name:/^เปิดการแจ้งเตือน/}).first().click();
      await a.page.getByText("Push บนเครื่องนี้",{exact:true}).waitFor();
      assert.equal(await a.page.locator(".inbox-preferences").evaluate(node=>node.open),false);
      const enable=btn(a.page,"เปิดการแจ้งเตือนบนเครื่องนี้");await enable.scrollIntoViewIfNeeded();
      assert.equal(await a.page.evaluate(()=>window.__requested),0);await enable.click();await a.page.getByText(/ยังใช้กระดิ่งในเว็บได้/).waitFor();
      await a.page.evaluate(()=>{window.__decision="granted";});await enable.click();
      await btn(a.page,"ปิดการแจ้งเตือนบนเครื่องนี้").waitFor();await layout(a.page);
      const picker=a.page.locator(".month-push");
      await picker.getByLabel("เปิดสแกนเช็กชื่อ Friday Conference").check();
      await picker.getByLabel("ก่อน Grand Round 7 วัน").check();
      await picker.getByLabel("ก่อน Grand Round 3 วัน").check();
      await picker.getByLabel("Staff ประเมิน EPA/PBA ของฉันเสร็จแล้ว").check();
      await btn(picker,"บันทึกประเภทที่เลือก").click();await picker.getByText("บันทึกประเภทการแจ้งเตือนแล้ว").waitFor();
      const boxes=await picker.locator("input[type=checkbox]").all();
      for(const check of boxes)await check.uncheck();
      await picker.getByText(/เลือกอย่างน้อยหนึ่งเรื่อง หรือปิด Push/).waitFor();
      assert.equal(await btn(picker,"บันทึกประเภทที่เลือก").count(),0);
      for(const check of boxes)await check.check();
      await picker.evaluate(el=>el.scrollIntoView({block:"center"}));
      await snap(a.page,"push-"+width);
      if(shots)await picker.screenshot({path:shots+"/push-card-"+width+".png"});
      const {rows:[installation]}=await f.db.query("select id from private.rc_push_installations where resident_id=$1 and revoked_at is null order by enrolled_at desc limit 1",[people.a.id]);
      await f.db.query("update private.rc_push_installations set enrolled_at=now()-interval '1 day',topic_since='{}' where id=$1",[installation.id]);
      const {id:cal}=await setCalendarEvent(f,{title:"Grand Round · แนวทางอภิปรายเคสร่วมกัน"});
      const qr=randomUUID();
      await f.db.query("insert into public.resident_round_sessions(id,meeting_date,starts_at,ends_at) values($1,'2026-12-11',now()-interval '1 minute',now()+interval '15 minutes')",[qr]);
      const jobs=await f.worker("claim");
      const findJob=async(topic,subject)=>{
        const {rows:[job]}=await f.db.query("select id from private.rc_push_jobs where installation_id=$1 and topic=$2 and subject_id=$3",[installation.id,topic,subject]);
        assert.ok(job && jobs.includes(job.id));await f.worker("finish",{p_job:job.id,p_result:"accepted"});
        return job.id;
      };
      const grand=await findJob("grand_7",cal), scan=await findJob("friday_qr",qr);
      await a.page.goto(origin+"/?pushEvent="+grand);
      await a.page.locator('[data-calendar-event="'+cal+'"]').waitFor();
      assert.equal(await a.page.locator('[data-calendar-event="'+cal+'"]').evaluate(el=>el===document.activeElement),true);
      await snap(a.page,"grand-"+width);
      await a.page.goto(origin+"/?pushEvent="+scan);await a.page.getByText("สแกน QR ที่แสดงในห้องประชุมเพื่อเช็คชื่อ").waitFor();
      await snap(a.page,"scan-"+width);
      assert.equal((await f.db.query("select count(*)::int n from public.resident_round_attendance where session_id=$1",[qr])).rows[0].n,0);
      await f.db.query("update public.resident_round_sessions set closed_at=now() where id=$1",[qr]);
      await a.page.goto(origin+"/?pushEvent="+scan);await a.page.getByText("ไม่พบรายการที่เปิดได้",{exact:true}).waitFor();
      await btn(a.page,"เปิดกล่องแจ้งเตือน").click();
      await a.page.locator(".notification-workspace").waitFor();
      assert.ok(!new URL(a.page.url()).searchParams.has("pushEvent"));
      const staff=await context(people.staff,width,height);
      await staff.page.getByRole("button",{name:/^เปิดการแจ้งเตือน/}).first().click();
      const staffPanel=staff.page.locator(".month-push");
      await staffPanel.getByLabel("คำขอ EPA/PBA รอฉันประเมินครบ 24 ชั่วโมง").check();
      await staffPanel.getByLabel("ก่อน Grand Round 3 วัน").check();
      await staff.page.evaluate(()=>{window.__decision="granted";});await btn(staffPanel,"เปิดการแจ้งเตือนบนเครื่องนี้").click();
      await btn(staffPanel,"ปิดการแจ้งเตือนบนเครื่องนี้").waitFor();
      await staffPanel.evaluate(el=>el.scrollIntoView({block:"center"}));await snap(staff.page,"staff-push-"+width);
      if(shots)await staffPanel.screenshot({path:shots+"/staff-card-"+width+".png"});
      const request=randomUUID(), assessment=randomUUID();
      await f.db.query("insert into public.resident_assessment_requests(id,status,resident_id,staff_id) values($1,'pending',$2,$3)",[request,people.a.id,people.staff.id]);
      async function openAssessment(topic,page){
        const {rows:[job]}=await f.db.query("select id from private.rc_push_jobs where topic=$1 and subject_id=$2 and state='queued'",[topic,request]);
        assert.ok(job);assert.ok((await f.worker("claim")).includes(job.id));
        await f.worker("finish",{p_job:job.id,p_result:"accepted"});
        await page.goto(origin+"/?pushEvent="+job.id);
        await page.getByRole("heading",{name:"EPA-1 · การประเมินผู้ป่วยบาดเจ็บ"}).waitFor();
      }
      await openAssessment("epa_request",staff.page);await staff.page.getByText("กิจกรรมฝึกประเมินตัวอย่าง",{exact:true}).waitFor();
      await snap(staff.page,"epa-request-"+width);
      await f.db.query("update public.resident_assessment_requests set status='completed',assessment_id=$2 where id=$1",[request,assessment]);
      await openAssessment("epa_result",a.page);await a.page.getByRole("button",{name:"กลับไปการแจ้งเตือน"}).waitFor();
      const scores=a.page.locator(".assessment-result-scores");
      await scores.getByText("L4",{exact:true}).waitFor();
      assert.ok(await scores.evaluate(panel=>panel.scrollWidth<=panel.clientWidth+1 &&
        panel.querySelector("tbody strong").getBoundingClientRect().right<=innerWidth),"Staff score visible without horizontal scrolling");
      await snap(a.page,"epa-result-"+width);
      await staff.page.getByRole("button",{name:/^เปิดการแจ้งเตือน/}).first().click();
      await btn(staffPanel,"ปิดการแจ้งเตือนบนเครื่องนี้").click();
      await btn(staffPanel,"เปิดการแจ้งเตือนบนเครื่องนี้").waitFor();await staff.ctx.close();
      const unit=({320:"Trauma",390:"UGI",1440:"Colorectal"})[width];
      const round=await f.prepareRound(people.a,unit);await f.monthly(people.staff,round,"publish");
      const [{id:notice}]=await f.call(people.a,"select id from public.resident_notifications where monthly_round_id=$1",[round]);
      await a.page.goto(origin+"/?monthlyNotice="+notice);await a.page.getByRole("heading",{name:/ผลประจำเดือน/}).waitFor();
      assert.ok(await a.page.getByText(new RegExp(unit)).count());await snap(a.page,"result-"+width);
      assert.equal(await f.scalar(people.a,"select (public.rc_monthly_notice_result($1)->>'acknowledged_at')",[notice]),null);
      await checkMonthlyNavigation(a.page,round,notice,width);
      await f.device(people.a,"remove",installation.id);
      await checkActionDialogs({context,nav,snap,btn,f,origin,width,height});
      console.log("PASS",width,height,"Mailbox / active & closed scan / per-type and master Push / exact Grand Round and monthly result");
    }finally{await a.ctx.close();await box.ctx.close();}
  }
}finally{await browser.close();await f.db.close();}
