import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";

// The parent harness intercepts every non-local request. Only the synthetic DB is writable.
export async function checkActionDialogs({context,nav,snap,btn,f,origin,width,height}) {
  const {people}=f;
  const resident=await context(people.a,width,height);
  const {page}=resident;
  const dialogs=p=>p.getByRole("alertdialog");
  const calls=[];
  async function inspect(p,name,safe) {
    const dialog=dialogs(p);
    await dialog.waitFor();
    assert.equal(await p.locator("dialog[open]").count(),1);
    assert.ok(await btn(dialog,safe).evaluate(el=>document.activeElement===el));
    await p.evaluate(()=>document.fonts.ready);
    for (const percent of [100,200]) {
      await p.evaluate(value=>document.documentElement.style.fontSize=value,percent+"%");
      assert.ok(await dialog.evaluate(el=>el.getBoundingClientRect().width<=innerWidth &&
        [...el.querySelectorAll(".case-modal-body,button,dd,p")].every(node=>node.scrollWidth<=node.clientWidth+1)),name+" at "+percent+"%");
    }
    await p.evaluate(()=>document.documentElement.style.removeProperty("font-size"));
    await dialog.locator(".case-modal-body").evaluate(el=>el.scrollTop=0);
    await snap(p,name+"-"+width);
  }
  await btn(page,"แจ้งปัญหาหน้านี้").click();
  await btn(page,"← เรื่องของฉัน").click();
  await btn(page,"แจ้งเรื่องใหม่").click();
  const subject=page.getByLabel("หัวข้อ",{exact:true});
  await subject.fill("เปลี่ยนเวลาเรียน");
  await page.getByLabel("ข้อความ",{exact:true}).fill("ขอสอบถามวันเรียนใหม่");
  await btn(page,"← เรื่องของฉัน").click();
  await inspect(page,"discard-mail","เขียนต่อ");
  await page.keyboard.press("Enter");
  assert.equal(await subject.inputValue(),"เปลี่ยนเวลาเรียน");
  await nav(resident,"ส่งแบบประเมิน",width);
  await btn(dialogs(page),"ทิ้งร่าง").click();
  const activity=page.getByRole("textbox",{name:"ชื่อกิจกรรม/หัตถการ"});
  await activity.fill("กิจกรรมฝึกประเมินตัวอย่าง");
  await btn(page.locator(".assessment-form"),"QR ของฉัน").click();
  await btn(page.getByRole("dialog",{name:"QR ของฉัน"}),"ปิด").click();
  await nav(resident,"QR ของฉัน",width);
  await btn(page.getByRole("dialog",{name:"QR ของฉัน"}),"ปิด").click();
  await nav(resident,"ส่งแบบประเมิน",width);
  assert.equal(await dialogs(page).count(),0);
  await nav(resident,"ปฏิทินกิจกรรม",width);
  await inspect(page,"discard-request","กรอกต่อ");
  await page.keyboard.press("Escape");
  assert.equal(await activity.inputValue(),"กิจกรรมฝึกประเมินตัวอย่าง");
  await nav(resident,"ปฏิทินกิจกรรม",width);
  await btn(dialogs(page),"ทิ้งคำขอ").click();
  await page.getByRole("heading",{name:"ปฏิทินสอบและกิจกรรม",level:2}).waitFor();
  await nav(resident,"ส่งแบบประเมิน",width);
  assert.equal(await activity.inputValue(),"");
  await page.goto(origin+"/?unsavedCase");
  const diag=page.getByRole("textbox",{name:"Diagnosis",exact:true});
  await diag.waitFor(); await page.keyboard.press("Escape");
  await btn(page,"เปิดฟอร์ม").click();
  const identifier=page.getByPlaceholder("ตัวเลข 7 หลัก");
  await identifier.fill("0000000");
  await page.keyboard.press("Escape");
  await btn(dialogs(page),"กรอกต่อ").click();
  assert.equal(await identifier.inputValue(),"0000000");
  await diag.fill("ข้อความตัวอย่าง");
  await btn(page,"ยกเลิก").click();
  await inspect(page,"discard-case","กรอกต่อ");
  assert.ok(!(await dialogs(page).innerText()).includes("0000000"));
  await page.keyboard.press("Escape");
  assert.equal(await diag.inputValue(),"ข้อความตัวอย่าง");
  await btn(page,"ปิด").click();
  await btn(dialogs(page),"ทิ้งข้อมูล").click();
  await btn(page,"เปิดฟอร์ม").click();
  assert.equal(await identifier.inputValue(),"");
  assert.equal(await diag.inputValue(),"");
  await resident.ctx.close();

  const reqId=randomUUID();
  await f.db.query("insert into public.resident_assessment_requests(id,status,resident_id,staff_id) values($1,'pending',$2,$3)",[reqId,people.a.id,people.staff.id]);
  const staff=await context(people.staff,width,height), s=staff.page;
  await s.route("**/rpc/complete_current_resident_assessment_request",async route=>{
    calls.push(route.request().postDataJSON());
    await route.fulfill({json:{ok:true}});
  });
  await nav(staff,/^รอประเมิน/,width);
  await btn(s,"เปิดประเมิน").first().click();
  await s.getByLabel("ผลสรุปของ Staff").selectOption("ผ่าน");
  await btn(s,"ลงนามและบันทึกผล").click();
  await s.getByText("กรุณาเลือกระดับทุกข้อก่อนลงนาม").waitFor();
  assert.equal(await dialogs(s).count(),0);
  await s.locator(".score-radio").filter({hasText:"L3"}).click();
  await btn(s.locator(".assessment-actions"),"กลับ").click();
  await inspect(s,"discard-score","ประเมินต่อ");
  await s.keyboard.press("Enter");
  assert.ok(await s.locator('input[value="L3"]').isChecked());
  await btn(s,"ลงนามและบันทึกผล").click();
  await inspect(s,"staff-sign","กลับไปตรวจ");
  assert.ok((await dialogs(s).innerText()).includes(people.a.name));
  await btn(dialogs(s),"กลับไปตรวจ").click();
  assert.equal(calls.length,0);
  assert.ok(await s.locator('input[value="L3"]').isChecked());
  await btn(s,"ลงนามและบันทึกผล").click();
  await btn(dialogs(s),"ยืนยันลงนาม").click();
  await dialogs(s).waitFor({state:"detached"});
  assert.equal(calls.length,1);
  assert.equal(calls[0].p_request_id,reqId);
  assert.equal(calls[0].p_scores[0].score,"L3");
  await f.db.query("update public.resident_assessment_requests set status='cancelled' where id=$1",[reqId]);

  const round=await f.prepareRound(people.a,"Unit "+width);
  const publications=()=>f.scalar(people.a,"select count(*)::int from public.rc_monthly_results() where round_id=$1",[round]);
  await nav(staff,"ประเมินรายเดือน",width);
  const publish=btn(s,"ประกาศผลใน My Space");
  await publish.click();
  await inspect(s,"publish","กลับไปตรวจ");
  const text=await dialogs(s).innerText();
  for(const value of [people.a.name,"Unit "+width,"พฤศจิกายน 2569","ผ่าน"])assert.ok(text.includes(value),value);
  await s.keyboard.press("Escape");
  assert.equal(await publications(),0);
  await publish.click(); await btn(dialogs(s),"ประกาศผล").click();
  await dialogs(s).waitFor({state:"detached"});
  assert.equal(await publications(),1);
  await staff.ctx.close();

  const admin=await context(people.office,width,height), a=admin.page;
  const sent=[];
  await a.route("**/functions/v1/elective-invitations",async route=>{
    if(route.request().method()==="OPTIONS")return route.fallback();
    sent.push(route.request().postDataJSON());
    await route.fulfill({json:{delivery:"sent"}});
  });
  await nav(admin,"ประเมิน Elective ภายนอก",width);
  await a.getByText("ออกคำเชิญใหม่",{exact:true}).click();
  const form=a.locator(".ef-fields");
  await form.getByLabel("Resident").selectOption(people.a.id);
  await form.getByLabel("สถาบันที่รับ elective").fill("สถาบันฝึกอบรมตัวอย่าง");
  await form.getByLabel("เริ่มฝึก").fill("2026-11-01");
  await form.getByLabel("สิ้นสุดการฝึก").fill("2026-11-30");
  await form.getByLabel("ชื่ออาจารย์ผู้ประเมิน").fill("อ. อรุณ ตัวอย่าง");
  const email=form.getByLabel("อีเมลที่ยืนยันกับสถาบัน");
  await email.fill("clinical.evaluator+elective@example.test");
  await btn(form,"ส่งคำเชิญทางอีเมล").click();
  await inspect(a,"invite","กลับไปแก้ไข");
  assert.ok((await dialogs(a).innerText()).includes(await email.inputValue()));
  await btn(dialogs(a),"กลับไปแก้ไข").click();
  assert.equal(sent.length,0);
  await email.fill("corrected@example.test");
  await btn(form,"ส่งคำเชิญทางอีเมล").click();
  await btn(dialogs(a),"ส่งคำเชิญ").click();
  await dialogs(a).waitFor({state:"detached"});
  assert.equal(sent.length,1);
  assert.equal(sent[0].data.email,"corrected@example.test");
  assert.equal(sent[0].data.resident,people.a.id);
  await checkExistingConfirmations(a,people,btn,inspect,dialogs);
  await admin.ctx.close();
  console.log("PASS",width,"6 action dialogs and existing admin confirmations, zoom, dismissal, zero / one submission");
}

async function checkExistingConfirmations(a,people,btn,inspect,dialogs) {
  const assessment={id:randomUUID(),resident_id:people.a.id,evaluator_id:people.staff.id,
    procedure_or_activity:"กิจกรรมฝึกประเมินตัวอย่าง",assessment_date:"2026-11-28",
    resident_template_definitions:{template_code:"EPA-1",title:"แบบฝึกประเมิน"}};
  const row={id:randomUUID(),case_code:"TEST-0001",diagnosis:"เคสสมมติ",unit_name:"UGI",
    admit_date:"2026-11-28",updated_at:"2026-11-28T00:00:00Z"};
  const date=new Date(Date.now()+2*86400000).toISOString().slice(0,10);
  const round={id:randomUUID(),meeting_date:date,starts_at:date+"T07:30:00+07:00",ends_at:date+"T09:00:00+07:00"};
  const image={id:randomUUID(),storage_path:"synthetic.png"};
  const writes=[];
  await a.addInitScript(data=>{window.__reviewFixture=data;},{people:[{...people.a,pgy:2}, people.staff],assessment,row});
  await a.route(/\/(resident_round_sessions|resident_case_media)\?/,route=>route.fulfill({
    json:route.request().url().includes("resident_round_sessions")?[round]:[image]
  }));
  await a.route(/\/(resident-admin|close_resident_round|cancel_resident_round_session|admin_purge_resident_(case_media|admission_case))$/,route=>{
    const req=route.request();
    if(req.method()==="OPTIONS")return route.fallback();
    const data=req.postDataJSON();
    writes.push(data.p_session_id || data.assessmentId || data.p_media_id || data.p_case_id);
    return route.fulfill({json:data.action ? {ok:true} : null});
  });
  await a.goto(new URL("/?adminActions",a.url()).href);
  await a.locator(".admin-delete-controls input").fill("local-fixture");
  await btn(a,"ลบรายการนี้").click();
  await inspect(a,"delete-result","กลับไปตรวจ");
  assert.ok((await dialogs(a).innerText()).includes(people.a.name));
  assert.ok(!(await dialogs(a).innerText()).includes("local-fixture"));
  await a.keyboard.press("Escape");
  assert.deepEqual(writes,[]);
  await btn(a,"ลบรายการนี้").click();
  await btn(dialogs(a),"ลบผลถาวร").click();
  await dialogs(a).waitFor({state:"hidden"});
  assert.deepEqual(writes,[assessment.id]);
  await a.locator(".round-session-actions summary").first().click();
  await btn(a,"จบประชุมและปิดรับก่อนกำหนด").click();
  await inspect(a,"close-qr","กลับไปตรวจ");
  assert.match(await dialogs(a).innerText(),/07:30–09:00/);
  await a.keyboard.press("Enter");
  await btn(a,"ยกเลิกรอบนี้").click();
  await inspect(a,"cancel-qr","กลับไปตรวจ");
  await a.keyboard.press("Escape");
  assert.deepEqual(writes,[assessment.id]);
  await btn(a,"จบประชุมและปิดรับก่อนกำหนด").click();
  await btn(dialogs(a),"ปิดรับสแกน").click();
  await dialogs(a).waitFor({state:"hidden"});
  assert.deepEqual(writes,[assessment.id,round.id]);
  await btn(a,"เปิดรายละเอียดเคส").click();
  const purgeCase=btn(a.locator(".case-split .button-row"),"ลบถาวร");
  await purgeCase.click();
  await inspect(a,"delete-case","กลับไปดูเคส");
  await a.keyboard.press("Escape");
  const photo=a.locator(".case-media-delete");
  await photo.click();
  await inspect(a,"delete-image","กลับไปดูเคส");
  assert.match(await dialogs(a).innerText(),/ภาพที่ 1/);
  await btn(dialogs(a),"กลับไปดูเคส").click();
  assert.deepEqual(writes,[assessment.id,round.id]);
  await photo.click();await btn(dialogs(a),"ลบภาพถาวร").click();
  await purgeCase.click();await btn(dialogs(a),"ลบเคสถาวร").click();
  await dialogs(a).waitFor({state:"hidden"});
  assert.deepEqual(writes,[assessment.id,round.id,image.id,row.id]);
}
