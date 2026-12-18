import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {mkdir} from "node:fs/promises";
import {fridayFixture} from "./support/fridayDiscussionDb.mjs";

const {chromium}=createRequire(import.meta.url)("playwright");
const origin=process.env.RC_TEST_ORIGIN || "http://127.0.0.1:5184";
const button=(root,name)=>root.getByRole("button",{name,exact:true});
const artifacts=process.env.RC_SCREENSHOT_DIR;
const browser=await chromium.launch({headless:true,executablePath:process.env.RC04_CHROME,args:["--no-sandbox","--disable-dev-shm-usage"]});
const harness=(actor)=>`<!doctype html><html lang="th"><meta name="viewport" content="width=device-width,initial-scale=1"><body><div id="root"></div><script type="module">
import React from "/node_modules/.vite/deps/react.js";import Dom from "/node_modules/.vite/deps/react-dom_client.js";
import Conference from "/src/features/ResidentConference.jsx";import Display from "/src/features/FridayDiscussionSession.jsx";
import "/src/styles.css";import "/src/resident.css";import "/src/tokens.css";
const params=new URLSearchParams(location.search), user=${JSON.stringify(actor)}, id=params.get("fridayRoom");
Dom.createRoot(document.getElementById("root")).render(id?React.createElement(Display,{day:params.get("fridayDate"),start:{kind:"audience",id},user}):React.createElement(Conference,{user}));</script></body></html>`;

async function verify(width,height) {
  const data=await fridayFixture();
  const [first,second,observer,helper]=data.people;
  const issues=[];
  const contexts=[];
  const reads=new Map();
  const snap=async(page,name)=>{if(artifacts)await page.screenshot({path:artifacts+"/"+name+"-"+width+".png",animations:"disabled"});};
  async function device(person,w,h) {
    const ctx=await browser.newContext({viewport:{width:w,height:h},locale:"th-TH"});
    contexts.push(ctx);
    await ctx.route("**/*",async route=>{
      const req=route.request(),url=new URL(req.url());
      if(url.origin===origin) {
        if(url.pathname==="/" || url.pathname==="/conference-harness")return route.fulfill({contentType:"text/html",body:harness({id:person.user_id,role:person.role,name:person.full_name})});
        return route.continue();
      }
      if(url.hostname!=="fixture.supabase.co")return route.abort();
      const endpoint=url.pathname.split("/").at(-1);
      if(endpoint==="rc_friday_discussion") {
        const p=req.postDataJSON();
        try {return await route.fulfill({json:await data.command(person.user_id,p.p_action,p.p_round,p.p_data,p.p_day)});}
        catch(e){return route.fulfill({status:400,json:{code:"P0001",message:e.message}});}
      }
      if(endpoint==="list_resident_case_people")return route.fulfill({json:data.people});
      if(endpoint==="resident_conference_sessions")return route.fulfill({json:null});
      if(endpoint==="resident_admission_cases") {
        let cases=data.cases;
        const id=url.searchParams.get("id"), cols=url.searchParams.get("select") || "";
        if(id?.startsWith("in."))cases=cases.filter(c=>id.includes(c.id));
        if(id?.startsWith("eq.")){
          cases=cases.filter(c=>c.id===id.slice(3));
          if(cols.includes("operation"))reads.get(person.user_id).push("plan");
        }
        if(!cols.includes("operation"))assert.ok(cols.split(",").includes("case_code"));
        if(!cols.includes("operation"))cases=cases.map(({id,case_code,admit_date,age_years,sex,diagnosis})=>({id,case_code,admit_date,age_years,sex,diagnosis}));
        return route.fulfill({json:cases});
      }
      if(endpoint==="resident_case_media"){
        reads.get(person.user_id).push("image");
        return route.fulfill({json:[{id:data.media,storage_path:"synthetic.png",caption:"คำบรรยายภาพสมมติ",rotation_deg:0}]});
      }
      if(url.pathname.includes("/storage/v1/object/sign/") && req.method()==="POST")return route.fulfill({json:{signedURL:"/object/sign/resident-case-media/synthetic.png?token=fixture"}});
      if(url.pathname.includes("/object/sign/"))return route.fulfill({contentType:"image/svg+xml",body:'<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><rect width="40" height="40" fill="green"/></svg>'});
      return route.fulfill({json:[]});
    });
    const page=await ctx.newPage();
    reads.set(person.user_id,[]);page.setDefaultTimeout(12000);
    page.on("pageerror",e=>issues.push(e.message));
    await page.clock.setFixedTime(new Date("2026-12-11T03:00:00Z"));
    return page;
  }
  try {
    const page=await device(first,width,height);
    await page.goto(origin+"/conference-harness");await button(page,"เริ่มการนำเสนอ").click();
    const dialog=page.getByRole("dialog",{name:"Friday Conference",exact:true});
    const table=dialog.locator(".conf-projector-table");
    await table.getByRole("table").waitFor();
    assert.deepEqual(await table.locator("thead th").allTextContents(),["ลำดับ","อายุ / เพศ","Diag"]);
    await button(dialog,"ตัวเลือกการนำเสนอ").click();
    const link=await dialog.getByRole("link",{name:"เปิดจอห้อง"}).getAttribute("href");
    const display=await device(observer,1440,900);await display.goto(link);
    const displayed=display.locator(".conf-projector-table");
    await displayed.getByRole("table").waitFor();
    assert.equal(await displayed.getByRole("button").count(),0);
    assert.equal(await displayed.locator(".conf-adm").first().innerText(),data.cases[0].case_code);
    assert.deepEqual(await displayed.locator(".conf-adm").allTextContents(),await table.locator(".conf-adm").allTextContents());
    await button(dialog,"รายชื่อในรอบประชุม").click();
    const roster=page.getByRole("dialog",{name:"รอบประชุมและ Moderator"});
    await roster.getByLabel("Moderator คนที่ 2").selectOption(second.user_id);
    await button(roster,"บันทึก Moderator").click();
    await page.waitForFunction(()=>!document.querySelector(".friday-dialog fieldset").disabled);
    await button(roster,"ปิดหน้าต่าง").click();
    if(await button(dialog,"หน้าถัดไป").isHidden())await button(dialog,"ตัวเลือกการนำเสนอ").click();
    await button(dialog,"หน้าถัดไป").click();
    await page.waitForFunction(()=>document.querySelector("tbody tr td b")?.textContent==="6");
    await button(dialog,"ตัวเลือกการนำเสนอ").click();
    await button(dialog,"เคสถัดไป").click();
    await page.waitForFunction(()=>document.querySelector("tr[aria-current] td b")?.textContent==="7");
    const current=table.locator("tr[aria-current]");
    const diagnosis=await current.getByRole("button").textContent();
    await table.evaluate(el=>{const b=el.querySelector("tr[aria-current] button");el.scrollTop+=b.getBoundingClientRect().top-el.getBoundingClientRect().top-el.querySelector("thead").offsetHeight-8;});
    await current.getByRole("button").scrollIntoViewIfNeeded();
    await page.evaluate(()=>document.addEventListener("click",()=>{window.beforeScroll=document.querySelector(".conf-projector-table").scrollTop;},{capture:true,once:true}));
    await snap(page,"table");await current.getByRole("button").click();
    const board=page.locator(".friday-board"), roomBoard=display.locator(".friday-board");
    await board.getByRole("heading",{name:diagnosis}).waitFor();await roomBoard.getByRole("heading",{name:diagnosis}).waitFor();
    assert.deepEqual(reads.get(observer.user_id),[]);assert.equal(await roomBoard.getByText(data.cases[6].operation).count(),0);
    for(const surface of [board,roomBoard])assert.equal(await surface.locator(".conf-adm").innerText(),data.cases[6].case_code);
    await snap(page,"case");
    const controllerUrl=page.url();
    const secondPage=await device(second,1024,768);await secondPage.goto(controllerUrl);
    const secondBoard=secondPage.locator(".friday-board");await secondBoard.getByRole("heading",{name:diagnosis}).waitFor();
    const part=secondPage.locator(".friday-participants");
    await part.locator("summary").filter({hasText:"ผู้นำเสนอเคส"}).click();
    await part.locator("details[open]").getByRole("checkbox",{name:helper.full_name,exact:true}).check();
    await page.locator(".friday-participants summary").filter({hasText:"ผู้นำเสนอเคส"}).getByText("1",{exact:true}).waitFor();
    await button(page,"ส่งไมค์ให้ทีมอภิปราย").click();
    await button(page,"เชิญอาจารย์").click();
    await page.getByLabel("อาจารย์ที่เชิญ").selectOption(observer.user_id);
    await roomBoard.locator(".friday-microphones").getByText(observer.full_name,{exact:true}).waitFor();
    await button(page,"พักดู X-ray / CT").click();await roomBoard.getByRole("heading",{name:"พักดู X-ray / CT"}).waitFor();
    await display.reload();await roomBoard.getByRole("heading",{name:"พักดู X-ray / CT"}).waitFor();
    await button(page,"กลับเข้าเคสเดิม").click();await button(page,"คืนไมค์ให้ทีมอภิปราย").click();
    assert.deepEqual(reads.get(observer.user_id),[]);
    await button(page,"เปิดแผนที่ทำจริง").click();await roomBoard.getByText(data.cases[6].operation,{exact:true}).waitFor();
    assert.equal(await roomBoard.getByText("คำบรรยายภาพสมมติ").count(),0);assert.ok(!reads.get(observer.user_id).includes("image"));
    await button(page,"เปิดภาพ intraoperative findings").click();
    await roomBoard.getByRole("img",{name:"คำบรรยายภาพสมมติ"}).waitFor();
    await button(page,"ส่งไมค์ให้อาจารย์สรุป").click();await button(page,"จบเคสและกลับตาราง").click();
    await table.getByRole("table").waitFor();await displayed.getByRole("table").waitFor();
    assert.equal(await current.getByRole("button").textContent(),diagnosis);
    const before=await page.evaluate(()=>window.beforeScroll),after=await table.evaluate(el=>el.scrollTop);
    assert.ok(Math.abs(before-after)<=1,JSON.stringify({before,after}));
    assert.equal(await table.locator("tbody tr").first().locator("td b").textContent(),"6");
    assert.equal(await displayed.getByText(data.cases[6].operation).count(),0);
    await snap(page,"return");await button(dialog,"เปิด Deck").click();await board.getByRole("heading",{name:diagnosis}).waitFor();
    await button(dialog,"กลับตาราง").click();await table.getByRole("table").waitFor();
    assert.equal(await table.evaluate(el=>el.scrollTop),after);
    await button(dialog,"ออกจากโหมดนำเสนอ").click();
    await display.getByText("รอ Moderator เริ่มการนำเสนอ").waitFor();
    assert(!page.url().includes("fridayControl"));
    assert.deepEqual(issues,[]);
    console.log({width,height,returnedCase:7,scrollBefore:before,scrollAfter:after});
  } finally {for(const ctx of contexts)await ctx.close();await data.db.close();}
}
try {
  if(artifacts)await mkdir(artifacts,{recursive:true});
  for(const [w,h] of [[390,844],[1366,768],[320,568]])await verify(w,h);
} finally {await browser.close();}
