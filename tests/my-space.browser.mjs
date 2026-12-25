// Vite :5178, synthetic workspace/RPC data, no external requests. Run with RC04_CHROME when needed.
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const fixtures = JSON.parse(await readFile(new URL("../docs/rc04/RC04_backend_fixtures_v2.json", import.meta.url)));
const at = (n) => structuredClone(fixtures.cases.find((c) => c.n === n).response);
const browser = await chromium.launch({ headless: true, ...(process.env.RC04_CHROME ? { executablePath: process.env.RC04_CHROME, args: ["--no-sandbox", "--disable-dev-shm-usage"] } : {}) });
let assertions = 0;
const ok = (condition, label) => { assert.ok(condition, label); assertions++; };
try {
  const context = await browser.newContext(); const page = await context.newPage(), errors = []; let ownReadCalls = 0, attendanceError = false;
  let examScenario = "mixed";
  const residentId = at(29).rows[0].resident_id;
  const preferenceKey = `resident-corner:my-space-layout:v1:${residentId}`;
  let publications = [], monthlyReads = 0, failAcknowledgment = false;
  const acknowledgments = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await context.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.hostname === "127.0.0.1") return route.continue();
    if (url.pathname.endsWith("/rc_resident_monthly_results")) {
      monthlyReads++;
      return route.fulfill({ json: publications });
    }
    if (url.pathname.endsWith("/rc_monthly_record")) {
      const { p_round, p_action } = route.request().postDataJSON();
      assert.equal(p_action, "ack");
      if (failAcknowledgment) return route.fulfill({ status: 503, json: { message: "Synthetic offline write" } });
      acknowledgments.push(p_round);
      publications.find((row) => row.round_id === p_round).acknowledged_at = "2026-12-01T00:00:00Z";
      return route.fulfill({ json: p_round });
    }
    if (url.pathname.endsWith("/list_resident_calendar_events")) return route.fulfill({ json: [] });
    if (url.pathname.endsWith("/my_resident_round_history")) return route.fulfill({ status: attendanceError ? 500 : 200, contentType: "application/json", body: JSON.stringify(attendanceError ? { message: "Synthetic attendance failure" } : [{ session_id: "fixture-meeting", checked_in_at: "2026-10-16T04:03:00Z", conference_name: "Upper GI Journal Club" }]) });
    if (url.pathname.endsWith("/rc04_exam_practice")) return route.fulfill({json:examScenario==="practice"?{enabled:true,year:2569,date:"2026-09-01",pgy:1,parts:[["A","scored",0,100,60],["B","awaiting",null,100,60],["C","scored",60,100,60],["D","absent",null,100,60]]}:{}});
    if (url.pathname.endsWith("/rc04_open_read_set")) {
      ownReadCalls++;
      ok(route.request().postDataJSON().p_scope === "own", "My Space requests own scope only");
      if (examScenario === "denied") return route.fulfill({ status: 403, json: { message: "RC04_FORBIDDEN" } });
      const data = at(28);
      if (examScenario === "empty") data.entries = [];
      return route.fulfill({ json: data });
    }
    if (url.pathname.endsWith("/rc04_own_retake_results")) {
      return route.fulfill({json:examScenario==="retake" ? [
        {part_id:at(29).rows[0].part_id,score:9,exam_date:"2026-11-27",same_mpl_confirmed:true}
      ] : []});
    }
    if (url.pathname.endsWith("/rc04_read_page")) {
      const data = at(29);
      data.manifest_id = route.request().postDataJSON().p_manifest_id;
      data.rows = examScenario === "empty" ? [] : data.rows.filter((r) => r.resident_id === residentId);
      if (["raw","retake"].includes(examScenario)) data.rows = data.rows.map(r => ({ ...r, exam_type: "xray_anatomy", exam_date: "2026-10-09" }));
      if (examScenario === "other") data.rows = data.rows.map((r) => ({ ...r, exam_type: "mcq" }));
      if (examScenario === "absent") {
        const ids = data.rows.map((r) => r.part_id);
        data.rows = data.rows.map((r) => ({ ...r, score: null, outcome: null, value_state: "absent",
          overall: { ...r.overall, failed_part_ids: [], absent_part_ids: ids } }));
      }
      data.row_count = data.rows.length;
      return route.fulfill({ json: data });
    }
    return route.abort();
  });
  async function open(width, layout = "daily") {
    await page.setViewportSize({ width, height: 1000 }); await page.goto("http://127.0.0.1:5178/tests/my-space-browser.html?demo");
    await page.evaluate(([key, layout]) => localStorage.setItem(key, JSON.stringify({ layout })), [preferenceKey, layout]);
    if (width <= 900) await page.getByRole("button", { name: "เปิดเมนู", exact: true }).click();
    await page.getByRole("button", { name: "My Space", exact: true }).click(); await page.locator(".ms-page h1").waitFor(); await page.waitForTimeout(250);
  }
  async function section(name) {
    const picker = page.locator(".ms-section-picker select");
    if (await picker.isVisible()) await picker.selectOption({ label: name });
    else await page.getByRole("tab", { name, exact: true }).click();
  }
  async function fits(label) { ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "no document overflow: " + label); ok(await page.locator(".ms-page").evaluate((e) => e.scrollWidth <= e.clientWidth + 1), "no My Space overflow: " + label); }
  for (const width of [320, 390, 430, 768, 1024, 1440, 1920]) {
    await open(width); ok(await page.getByRole("heading", { name: "My Space", exact: true }).count() === 1, "one heading"); await fits(width + " overview");
    for (const tab of ["EPA / PBA", "ผลสอบ", "การประชุม"]) { await section(tab); await fits(width + " " + tab); }
    await page.evaluate(() => window.setMySpaceScenario("long")); await section("EPA / PBA"); await fits(width + " long labels");
    console.log("PASS responsive", width);
  }
  ok(monthlyReads === 0, "published assessments are fetched only when the resident opens monthly results");
  publications = Array.from({ length: 12 }, (_, i) => ({
    source: "unit", round_id: `round-${i}`, month: i < 2 ? "2026-11-01" : `2026-${String(12 - i).padStart(2, "0")}-01`,
    unit: i === 1 ? "Vascular" : "UGI", outcome: i === 1 ? "ผ่าน" : "ไม่ผ่าน", reason: `เหตุผลรอบ ${i}`,
    feedback: "ทบทวนกับทีม", logs: i === 1 ? [null, "ไม่ทำ"] : ["ไม่ครบ", "ครบ"], item_means: Array(20).fill(4),
    acknowledged_at: null,
  }));
  for (const [layout, first] of [["achiever", ".ms-achiever-profile"], ["daily", ".ms-layout-card-waiting"],
    ["rings", ".ms-layout-card-progress"], ["board", ".ms-board-plain"]]) {
    await open(390, layout);
    ok(await page.locator(first).evaluate((el) => el.getBoundingClientRect().top < innerHeight), layout + " lead card in the first viewport");
    ok(await page.locator(".ms-monthly").count() === 0, "no stacked results on " + layout);
    await section("ผลรายเดือน");
    await page.locator(".ms-monthly-result").waitFor();
    ok(await page.locator(".ms-monthly-result").count() === 1 && await page.locator(".ms-monthly progress").count() === 9,
      "one complete graph for twelve published rounds in " + layout);
  }
  const monthAndUnit = page.getByRole("combobox", { name: "เดือนและหน่วย" });
  await monthAndUnit.selectOption("round-1");
  ok(await page.getByText("เหตุผลรอบ 1", { exact: true }).isVisible(), "two units in the same month remain selectable");
  ok(await page.locator(".ms-monthly-scores progress[value='0']").count() === 1 &&
    await page.getByText("ยังไม่มีข้อมูล", { exact: true }).isVisible(), "missing document data and zero remain distinct");
  ok(acknowledgments.length === 0, "viewing a result does not acknowledge it");
  failAcknowledgment = true;
  await page.getByRole("button", { name: "รับทราบผล", exact: true }).click();
  await page.locator(".ms-monthly [role='alert']").waitFor();
  ok(acknowledgments.length === 0 && await monthAndUnit.inputValue() === "round-1", "a failed write keeps the selected result unacknowledged");
  failAcknowledgment = false;
  await page.getByRole("button", { name: "รับทราบผล", exact: true }).click();
  const confirmed = page.getByRole("button", { name: "รับทราบแล้ว", exact: true });
  await confirmed.waitFor();
  ok(acknowledgments.length === 1 && acknowledgments[0] === "round-1" && await monthAndUnit.inputValue() === "round-1",
    "acknowledgment affects only the chosen round and keeps the selection");
  ok(await confirmed.isDisabled(), "acknowledgment cannot be submitted a second time");
  await monthAndUnit.selectOption("round-0");
  ok(await page.getByRole("button", { name: "รับทราบผล", exact: true }).isEnabled(), "a different publication is still unacknowledged");
  await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
  const selectedPeriod = page.locator(".ms-period-caption");
  await selectedPeriod.waitFor();
  ok(await selectedPeriod.innerText() === "พฤศจิกายน 2569 · UGI" &&
    await selectedPeriod.evaluate(e => e.scrollWidth <= e.clientWidth + 1), "the native month picker shows the entire period at 200% text");
  await page.evaluate(() => { document.documentElement.style.fontSize = ""; });
  await section("ภาพรวม");
  publications = [];
  await section("ผลรายเดือน");
  await page.getByText("ยังไม่มีผลที่ประกาศ", { exact: true }).waitFor();
  ok(await page.locator(".ms-monthly progress").count() === 0, "empty publication history has no empty graph");
  await open(1440, "achiever");
  const firstTab = page.getByRole("tab", { name: "ภาพรวม", exact: true });
  await firstTab.focus();
  await page.keyboard.press("ArrowRight");
  ok(await page.getByRole("tab",{name:"Logbook"}).evaluate(el=>el===document.activeElement),"Logbook after overview");
  await page.keyboard.press("ArrowRight");
  ok(await page.getByRole("tab", { name: "ผลรายเดือน", exact: true }).evaluate(el => el === document.activeElement && el.getAttribute("aria-selected") === "true"),
    "keyboard activation moves both focus and selection");
  await open(320, "achiever");
  await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
  await page.locator(".ms-section-picker select").waitFor();
  await page.evaluate(() => window.setMySpaceScenario("long"));
  ok(await page.locator(".header-user-name").evaluate(el => el.clientHeight <= 2 * parseFloat(getComputedStyle(el).lineHeight) + 1),
    "a long name occupies at most two lines in the fixed phone header");
  ok(await page.locator(".ms-page-heading").innerText().then(text => text.includes("ทดสอบการตัดบรรทัด")),
    "the full resident name stays available in the page heading");
  for (const name of ["ภาพรวม", "ผลรายเดือน", "EPA / PBA", "ผลสอบ", "การประชุม"]) {
    await section(name);
    await fits("320px and 200% text, " + name);
  }
  await open(390);
  const submittedLink = page.getByRole("button", { name: "ดูคำขอที่ส่งและแก้ไข →", exact: true });
  await submittedLink.click();
  const submitted = page.getByRole("region", { name: "สถานะแบบประเมินที่ส่ง", exact: true });
  await submitted.waitFor();
  ok(await submitted.evaluate(el => el === document.activeElement), "My Space focuses the submitted list");
  ok(await submitted.getByRole("button", { name: "แก้ไขคำขอ", exact: true }).count() === 3, "sent requests are actionable");
  const firstEdit = submitted.getByRole("button", { name: "แก้ไขคำขอ", exact: true }).first();
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  ok(await firstEdit.evaluate(el => {
    const r = el.getBoundingClientRect();
    return r.left >= 0 && r.right <= innerWidth && r.top >= document.querySelector(".app-topbar").getBoundingClientRect().bottom
      && r.bottom <= document.querySelector(".bottom-nav").getBoundingClientRect().top;
  }), "first pending request can be edited without scrolling in either direction");
  await submitted.getByRole("button", { name: "← กลับ My Space", exact: true }).click();
  await page.waitForFunction(() => document.activeElement?.textContent.includes("ดูคำขอที่ส่งและแก้ไข"));
  await submittedLink.waitFor();
  await page.getByRole("button", { name: "ดูผลการประเมินทั้งหมด →", exact: true }).click();
  await page.getByRole("heading", { name: "ผลการประเมินของฉัน", exact: true }).waitFor();
  await open(1440); ok((await page.locator(".ms-page").boundingBox()).width > 900, "desktop uses available content width rather than 720px");
  ok(await page.locator(".ms-progress-meta").count() === 2, "two groups keep distinct EPA/PBA metrics");
  await section("EPA / PBA");
  ok(await page.getByText("Amputation", { exact: true }).isVisible(), "PBA-01 source name visible"); ok(await page.getByText("AVF", { exact: true }).isVisible(), "PBA-03 source name visible");
  await page.getByRole("button", { name: "ดูครบ 21 แบบตามสถานะที่เลือก →", exact: true }).click();
  ok(await page.getByText("Modified radical mastectomy (MRM)", { exact: true }).isVisible(), "PBA-14 source name visible");
  ok(await page.locator(".ms-form-row").count() === 29, "eight EPA level rows and 21 PBA options retained"); ok(await page.locator(".ms-form-row svg[aria-hidden=true]").count() === 29, "topic SVG icons are decorative beside full text");
  const renderedIcons = await page.locator(".ms-form-row").evaluateAll((rows) => rows.map((row) => {
    const svg = row.querySelector("svg"); return { code: row.querySelector(".ms-form-name small").textContent.split(" · ")[0],
      icon: svg.dataset.iconName, set: svg.dataset.iconSet, viewBox: svg.getAttribute("viewBox"), stroke: svg.getAttribute("stroke"),
      width: svg.getAttribute("width"), paths: [...svg.querySelectorAll("path")].map((path) => ({ d: path.getAttribute("d"), fill: path.getAttribute("fill") })) };
  }));
  const { assessmentIconMapping } = await import("../src/assessmentIconMapping.js");
  for (const icon of renderedIcons) {
    if (icon.code === "PBA-19") {
      ok(icon.set === "c0" && icon.icon === "tracheostomy" && icon.viewBox === "0 0 24 24" && icon.stroke === "currentColor", "PBA19 keeps C0 stroke SVG");
      ok(JSON.stringify(icon.paths.map((path) => path.d)) === JSON.stringify(["M9 2v11l-6 6M15 2v11l6 6M9 6h6M9 10h6M9 13l3 2 3-2M6 16l3 3M15 19l3-3"]), "PBA19 original C0 geometry unchanged");
    } else {
      ok(icon.set === "healthicons" && icon.icon === assessmentIconMapping[icon.code] && icon.viewBox === "0 0 48 48" && icon.stroke === null && icon.width === "22" && icon.paths.every((path) => path.fill === "currentColor"), "G3 organ asset at native filled 48 viewBox: " + icon.code);
    }
  }
  await page.getByRole("button", { name: "รอประเมิน", exact: true }).click(); ok(await page.locator(".ms-form-row").count() === 3, "waiting filter has EPA4, EPA7-L3 and AVF");
  await page.locator(".ms-form-row summary").first().click(); ok(await page.locator(".ms-form-row[open]").count() === 1, "detail expands");
  await section("ผลสอบ"); ok(ownReadCalls === 0, "no exam request until explicit reveal");
  await page.getByRole("button", { name: "เปิดคะแนนสอบ", exact: true }).click(); await page.locator(".ms-exam-cell").first().waitFor();
  ok(await page.locator(".ms-exam-cell").count() === 2, "personal result cards render own two cells"); ok((await page.locator(".ms-exam-cell").first().innerText()).includes("0 /"), "zero preserved");
  ok((await page.locator(".ms-exam-overall").innerText()).includes("ยังไม่ครบ"), "incomplete preserved"); ok((await page.locator(".ms-exam-overall").innerText()).includes(at(29).rows[0].part_name), "failed part name preserved");
  await page.setViewportSize({ width: 390, height: 844 }); await fits("personal scores 390");
  await page.getByRole("combobox", { name: "ปีการศึกษา", exact: true }).selectOption({ index: 1 }); ok(await page.locator(".ms-exam-cell").count() === 0, "year change hides scores");
  await section("ภาพรวม"); await section("ผลสอบ"); ok(await page.locator(".ms-exam-cell").count() === 0, "tab re-entry starts hidden");
  for (const width of [320, 390, 1440]) {
    const reads = ownReadCalls;
    await open(width, "board");
    await section("ผลสอบ");
    ok(ownReadCalls === reads && await page.locator(".ms-exam-cell").count() === 0, "Board opens with scores hidden");
    examScenario = "empty";
    await page.getByRole("button", { name: "เปิดคะแนนสอบ", exact: true }).click();
    await page.getByText("ยังไม่มีผลสอบที่ประกาศสำหรับคุณ", { exact: true }).waitFor();
    ok(await page.getByRole("button", { name: "ส่งออกผลประกาศ Excel" }).isDisabled(), "no empty export");
    examScenario = "absent";
    await page.getByRole("button", { name: "โหลดผลใหม่" }).click();
    await page.locator(".ms-exam-overall").waitFor();
    ok(await page.locator(".ms-exam-overall").innerText() === "ขาดสอบ", "all parts absent");
    await fits("board results " + width);
  }
  examScenario = "denied";
  await page.getByRole("button", { name: "โหลดผลใหม่" }).click();
  await page.locator(".rc04-area [role=alert]").waitFor();
  ok(await page.getByText("ยังไม่มีผลสอบที่ประกาศสำหรับคุณ").count() === 0, "permission denial is not an empty result");
  ok(await page.getByRole("button", { name: "ส่งออกผลประกาศ Excel" }).isDisabled(), "cannot export after a denied read");
  await section("ภาพรวม");
  await page.getByRole("button", { name: "ดูคะแนน", exact: true }).click();
  await page.getByText("โหลดผลสอบไม่สำเร็จ", { exact: true }).waitFor();
  ok(await page.getByText("ยังไม่มีผลสอบที่ประกาศสำหรับคุณ").count() === 0, "failed graph read shows an error");
  examScenario = "other";
  await page.getByRole("button", { name: "ลองใหม่", exact: true }).click();
  await page.getByText("ยังไม่มีผล X-ray Anatomy ที่ประกาศสำหรับคุณ", { exact: true }).waitFor();
  ok(await page.getByText("ยังไม่มีผลสอบที่ประกาศสำหรับคุณ").count() === 0, "other exams are not described as missing");
  examScenario = "raw";
  for (const width of [320, 1440]) {
    await open(width, "board");
    await section("ภาพรวม");
    await page.getByRole("button", { name: "ดูคะแนน", exact: true }).click();
    const table = page.locator(".rc-history table");
    await table.waitFor();
    ok((await table.innerText()).includes("MPL") && !(await table.innerText()).includes("%"), "raw overview without ratios");
    await fits("raw overview " + width);
    await section("ผลสอบ");
    await page.getByRole("button", { name: "เปิดคะแนนสอบ", exact: true }).click();
    const cell = page.locator(".rc-history tbody tr td strong").first();
    await cell.waitFor();
    ok((await cell.innerText()).startsWith("0"), "raw card preserves zero without maximum");
  }
  examScenario="retake";
  for (const width of [320, 1440]) {
    await open(width, "board");
    for (const tab of ["ภาพรวม","ผลสอบ"]) {
      await section(tab);
      await page.getByRole("button",{name:tab==="ภาพรวม"?"ดูคะแนน":"เปิดคะแนนสอบ",exact:true}).click();
      const toggle=page.getByRole("button",{name:"เปรียบเทียบกับครั้งแรก",exact:true});
      await toggle.waitFor();
      const tr=page.locator(".rc-history tbody tr").first();
      ok(await tr.locator("td").count()===3 && await tr.locator("strong").innerText()==="9","latest only");
      ok(await tr.locator(".rc-repeat").count()===1 && await tr.locator(".rc-verdict").count()===1,"retake indicator and result");
      await toggle.click();
      ok((await tr.locator("td").first().innerText()).startsWith("0"),"first zero visible");
      await fits("compare "+width+" "+tab);
      await page.getByRole("button",{name:"ซ่อนครั้งแรก",exact:true}).click();
      ok(await tr.locator("td").count()===3,"collapse original");
    }
  }
  examScenario="practice";
  await open(390);
  await section("ผลสอบ");
  const beforePractice = ownReadCalls;
  await page.getByText("ทดลองดูผลสอบจำลอง",{exact:true}).click();
  await page.getByRole("button",{name:"เปิดคะแนนสอบ",exact:true}).click();
  await page.locator(".ms-exam-cell").last().waitFor();
  ok(await page.locator(".ms-exam-cell").count()===4,"test account gets four sample parts");
  ok(ownReadCalls===beforePractice,"practice never loads official scores");
  await fits("practice mobile");
  await page.getByText("กลับไปผลสอบจริง",{exact:true}).click();
  ok(await page.locator(".ms-exam-cell").count()===0,"official view starts hidden");
  examScenario="mixed";
  await open(390);
  await page.evaluate(() => window.setMySpaceScenario("empty")); await section("ภาพรวม"); ok(await page.getByText("ตอนนี้ไม่มีแบบที่รอ Staff ประเมิน", { exact: true }).isVisible(), "empty state readable");
  await section("การประชุม");
  await page.getByRole("group", { name: "ประเภทการประชุม", exact: true }).waitFor();
  await page.locator(".ms-page select").filter({ has: page.getByRole("option", { name: "ทุกปีการศึกษา", exact: true }) }).selectOption("all");
  await page.getByRole("button", { name: "กลาง (0)", exact: true }).click();
  ok(await page.getByText("ไม่มีประวัติเช็คชื่อในช่วงและประเภทที่เลือก", { exact: true }).isVisible(), "central filter excludes breakout check-in");
  await page.getByRole("button", { name: "ย่อย (1)", exact: true }).click();
  ok(await page.getByText("Upper GI Journal Club", { exact: true }).isVisible(), "breakout history shows conference name");
  attendanceError = true; await open(390); await page.getByRole("alert").waitFor(); ok(await page.getByRole("heading", { name: "ความก้าวหน้าของฉัน", exact: true }).isVisible(), "attendance failure keeps progress visible");
  attendanceError = false; await open(1440); await page.screenshot({ path: "../myspace-live-desktop.png", fullPage: true });
  await open(390); await page.screenshot({ path: "../myspace-live-phone.png", fullPage: true });
  await section("EPA / PBA"); await page.screenshot({ path: "../myspace-live-pba.png", fullPage: true });
  ok(errors.length === 0, "no browser page errors: " + errors.join("; "));
  console.log("MY SPACE BROWSER PASS", assertions, "assertions; synthetic HTTP only");
} finally { await browser.close(); }
