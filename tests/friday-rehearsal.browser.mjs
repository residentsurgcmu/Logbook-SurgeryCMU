import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";

const { chromium } = createRequire(import.meta.url)("playwright");
const url = process.env.RC_REHEARSAL_URL || new URL("/friday-rehearsal/", process.env.RC_TEST_ORIGIN || "http://127.0.0.1:5184").href;
const captureDir = process.env.RC_SCREENSHOT_DIR;
const button = (root, name) => root.getByRole("button", { name, exact: true });
async function capture(page, label) {
  if (captureDir) await page.screenshot({ path: join(captureDir, label + ".png"), animations: "disabled" });
}

async function verify(browser, viewport, size = 5) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1, locale: "th-TH" });
  const page = await context.newPage();
  const room = await context.newPage();
  await room.setViewportSize({width:1440,height:900});
  const failures = [];
  const external = new Set();
  const site = new URL(url);
  await context.route("**/*", route => {
    const requested = new URL(route.request().url());
    if (requested.origin !== site.origin) { external.add(requested.origin); return route.abort(); }
    return route.continue();
  });
  for (const tab of [page, room]) {
    tab.setDefaultTimeout(7000);
    tab.on("pageerror", e => failures.push(e.message));
  }
  const roomURL = new URL(url);
  roomURL.searchParams.set("screen", "room");
  try {
    await room.goto(roomURL.href);
    await page.goto(url);
    await button(page,"เริ่มการนำเสนอ").click();
    const table = page.locator(".conf-projector-table");
    const roomTable = room.locator(".conf-projector-table");
    const deck = page.locator(".discussion-workspace");
    const roomDeck = room.locator(".room-display");
    await table.getByRole("table").waitFor();
    await roomTable.getByRole("table").waitFor();
    await page.evaluate(() => document.fonts.ready);
    await room.evaluate(() => document.fonts.ready);
    assert.deepEqual(await table.getByRole("columnheader").allTextContents(), ["ลำดับ","อายุ / เพศ","Diag"]);
    assert.equal(await roomTable.getByRole("button").count(), 0);
    await button(page, "ตัวเลือกการนำเสนอ").click();
    await button(page, size + " เคส").click();
    await page.waitForFunction(n => document.querySelectorAll("tbody tr").length === n, size);
    const originSize = await button(page, size + " เคส").getAttribute("aria-pressed");
    assert.equal(originSize, "true");
    await button(page, "หน้าถัดไป").click();
    await page.waitForFunction(n => document.querySelector("tbody tr td b")?.textContent === String(n+1),size);
    await button(page, "ตัวเลือกการนำเสนอ").click();
    // Focus the second case on this page as a moderator would with the arrow control.
    await button(page, "เคสถัดไป").click();
    const expected = size+2;
    await page.waitForFunction(n => document.querySelector("tr[aria-current] td b")?.textContent === String(n),expected);
    const row = table.locator("tr[aria-current]");
    const diagnosis = await row.getByRole("button").textContent();
    await table.evaluate(el => {
      const button = el.querySelector("tr[aria-current] button");
      const heading = el.querySelector("thead").getBoundingClientRect().height;
      el.scrollTop += button.getBoundingClientRect().top - el.getBoundingClientRect().top - heading - 14;
    });
    await page.evaluate(() => new Promise(r => requestAnimationFrame(()=>requestAnimationFrame(r))));
    await row.getByRole("button").scrollIntoViewIfNeeded();
    await page.evaluate(() => {
      document.addEventListener("click", () => {window.tableAtClick=document.querySelector(".conf-projector-table").scrollTop;}, {capture:true,once:true});
    });
    await capture(page,"table-" + viewport.width);
    await row.getByRole("button").click();
    await deck.getByRole("heading",{name:diagnosis,exact:true}).waitFor();
    await roomDeck.getByRole("heading",{name:diagnosis,exact:true}).waitFor();
    const originalTop = await page.evaluate(() => window.tableAtClick);
    await capture(page,"deck-" + viewport.width);
    const checkReturn = async () => {
      await table.getByRole("table").waitFor();
      await roomTable.getByRole("table").waitFor();
      assert.equal(await row.getByRole("button").textContent(), diagnosis);
      assert.equal(await table.locator("tbody tr").count(), size);
      assert.equal(await table.locator("tbody tr").first().locator("td b").textContent(), String(size+1));
      const top = await table.evaluate(el=>el.scrollTop);
      assert.ok(Math.abs(top-originalTop) <= 1, "Returned to " + top + " instead of " + originalTop);
      assert.equal(await roomTable.locator("tr[aria-current] td b").textContent(),String(expected));
    };
    await button(page, "พักดู X-ray / CT").click();
    await roomDeck.getByRole("heading",{name:"พักดู X-ray / CT"}).waitFor();
    await button(page,"กลับเข้าเคสเดิม").click();
    await deck.getByRole("heading",{name:diagnosis,exact:true}).waitFor();
    await button(page,"กลับตาราง").click();
    await checkReturn();
    assert.ok(await row.getByRole("button").evaluate(el=>el===document.activeElement));
    await capture(page,"return-" + viewport.width);
    // The existing Deck button and natural completion must return to that same table too.
    await button(page,"เปิด Deck").click();
    await roomDeck.getByRole("heading",{name:diagnosis}).waitFor();
    await button(page,"ส่งไมค์ให้ทีมอภิปราย").click();
    assert.equal(await room.locator(".photo").count(),0);
    await button(page,"เปิดแผนที่ทำจริง").click();
    await button(page,"ส่งไมค์ให้อาจารย์สรุป").click();
    await button(page,"จบเคสและกลับตาราง").click();
    await checkReturn();
    assert.ok(await button(page,"เปิด Deck").evaluate(el=>el===document.activeElement));
    await button(page,"ตัวเลือกการนำเสนอ").click();
    await button(page,"รายชื่อในรอบประชุม").click();
    const roster = page.getByRole("dialog", {name:"รายชื่อในรอบประชุม"});
    await roster.getByRole("heading",{name:"ผู้ร่วมอภิปรายรายเคส"}).waitFor();
    await button(roster,"ปิด").click();
    assert.equal(await table.locator("tr[aria-current] td b").textContent(), String(expected));
    const dimensions = await page.locator("dialog[aria-label='Friday Conference']").evaluate(el=>({overflow:el.scrollWidth-el.clientWidth,body:document.documentElement.scrollWidth-innerWidth}));
    assert.ok(dimensions.overflow <= 1 && dimensions.body <= 1, JSON.stringify(dimensions));
    if (viewport.width === 390) {
      // One synthetic case has both a real-plan field and a teaching image.
      await button(page,"ตัวเลือกการนำเสนอ").click();
      await table.locator("tbody tr").first().getByRole("button").click();
      await roomDeck.getByRole("heading",{name:/^Large bowel obstruction/}).waitFor();
      assert.equal(await roomDeck.getByText("Left hemicolectomy",{exact:true}).count(),0);
      await button(page,"ส่งไมค์ให้ทีมอภิปราย").click();
      await button(page,"เปิดแผนที่ทำจริง").click();
      await roomDeck.getByText("Left hemicolectomy",{exact:true}).waitFor();
      assert.equal(await roomDeck.locator("figure").count(),0);
      await button(page,"เปิดภาพ intraoperative findings").click();
      await roomDeck.locator("figure").waitFor();
      await button(page,"กลับตาราง").click();
      await roomTable.getByRole("table").waitFor();
      assert.equal(await roomTable.getByText("Left hemicolectomy",{exact:true}).count(),0);
      assert.equal(await roomTable.locator("figure").count(),0);
    }
    assert.deepEqual([...external], []); assert.deepEqual(failures,[]);
    return {width:viewport.width,height:viewport.height,size,selected:expected,tableScroll:originalTop};
  } finally { await context.close(); }
}

if (captureDir) await mkdir(captureDir,{recursive:true});
const browser = await chromium.launch({headless:true,executablePath:process.env.RC04_CHROME,args:["--no-sandbox","--disable-dev-shm-usage"]});
try {
  for (const [width,height,size] of [[390,844,5],[1366,768,5],[320,568,5],[844,390,3]]) {
    const result=await verify(browser,{width,height},size);
    console.log(result);
    if (width===320) assert.ok(result.tableScroll>0,"Narrow table must exercise nonzero scroll restoration");
  }
} finally { await browser.close(); }
