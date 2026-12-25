import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import { bangkokIsoDate } from "../src/roundSchedule.js";
const { chromium } = createRequire(import.meta.url)("playwright");
const browser = await chromium.launch({
  executablePath: process.env.RC04_CHROME,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});
const today = bangkokIsoDate();
const session = {
  id: "round",
  meeting_date: today,
  starts_at: today + "T08:00:00+07:00",
  ends_at: today + "T10:00:00+07:00",
  closed_at: today + "T09:00:00+07:00",
};
const accounts = ["Real (Test)", "Mentor", "Excluded", "Excluded2", "Newcomer"].map((full_name, i) => ({
  user_id: "account" + i,
  full_name,
  active: true,
  role: i === 1 ? "staff" : "resident",
  pgy: i === 1 ? null : 1,
}));
const data = accounts
  .slice(0, 3)
  .map((p) => ({
    session_id: "round",
    role_at_check_in: p.role,
    user_id: p.user_id,
    checked_in_at: session.starts_at,
    resident_profiles: p,
  }));
const fixtures = {
  resident_round_sessions: [session, { ...session, id: "testOnly", starts_at: today + "T06:00:00+07:00" }],
  admin_round_test_ids: { testIds: ["account2", "account3"] },
  resident_round_attendance: [...data, { ...data[2], session_id: "testOnly" }],
  admin_list_accounts: accounts,
  admin_list_seat_configs: [
    { session_id: "round", on_time_at: session.starts_at, layout_name: "Room V4", seated: 1, pending_requests: 0 },
  ],
  admin_seat_report: { session, counts: { residents_attended: 1, staff_attended: 1 } },
  admin_original_seat_report: { session, counts: { residents_attended: 2, staff_attended: 1 } },
};
try {
  for (const width of [390, 1280]) {
    const ctx = await browser.newContext({ viewport: { width, height: 900 }, serviceWorkers: "block" });
    const page = await ctx.newPage();
    page.setDefaultTimeout(15000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await ctx.route("**/*", (r) => {
      const u = new URL(r.request().url());
      if (u.hostname === "127.0.0.1") return r.continue();
      if (u.hostname !== "fixture.supabase.co") return r.abort();
      return r.fulfill({ json: fixtures[u.pathname.split("/").at(-1)] || [] });
    });
    const button = (name) => page.getByRole("button", { name, exact: true });
    const download = async (name) => {
      const [d] = await Promise.all([page.waitForEvent("download", { timeout: 30000 }), button(name).click()]);
      return d.path();
    };
    const check = (t) => {
      assert.match(t, /Real/);
      assert.match(t, /Mentor/);
      assert.doesNotMatch(t, /Excluded/);
    };
    await page.goto("http://127.0.0.1:5181/tests/round-workflow-browser.html");
    await page.getByText("Resident 1 คน · Staff 1 คน · รวม 2 คน").waitFor();
    check(await page.locator(".resident-table-wrap").innerText());
    assert.equal(await button("ยกเลิกรอบนี้").count(), 0);
    await page.locator(".round-original summary").click();
    assert.match(await page.locator(".round-original").innerText(), /Excluded/);
    await page.locator("summary").filter({ hasText: "กรณีลืมสแกน" }).click();
    await button("โหลดรายชื่อและประวัติ").click();
    const options = page.locator("select").filter({ hasText: "Newcomer" });
    await options.waitFor();
    assert.doesNotMatch(await options.textContent(), /Excluded/);
    await button("ดูรายงานผังที่นั่ง").click();
    assert.equal(await page.locator(".seatmap-report dd").first().innerText(), "1");
    await button("ดูรายงานต้นฉบับรวมบัญชีทดสอบ").click();
    assert.equal(await page.locator('[aria-label="รายงานต้นฉบับ"] dd').first().innerText(), "2");
    check(await readFile(await download("ดาวน์โหลด CSV"), "utf8"));
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.readFile(await download("ดาวน์โหลด Excel"));
    check(JSON.stringify(workbook.worksheets[0].getSheetValues()));
    check(execFileSync("pdftotext", [await download("ดาวน์โหลด PDF รวม"), "-"], { encoding: "utf8" }));
    const zip = await readFile(await download("ดาวน์โหลด PDF แยกวัน"));
    const docs = [];
    for (let i = 0; zip.readUInt32LE(i) === 0x04034b50;) {
      assert.equal(zip.readUInt16LE(i + 8), 0);
      const start = i + 30 + zip.readUInt16LE(i + 26) + zip.readUInt16LE(i + 28);
      i = start + zip.readUInt32LE(i + 18);
      docs.push(execFileSync("pdftotext", ["-", "-"], { input: zip.subarray(start, i), encoding: "utf8" }));
    }
    assert.equal(docs.length, 2);
    check(docs.join(" "));
    assert.deepEqual(errors, []);
    console.log("PASS", width, "Admin, original, test-only guard, adjustments, CSV, Excel, PDF combined and separate");
    await ctx.close();
  }
} finally {
  await browser.close();
}
