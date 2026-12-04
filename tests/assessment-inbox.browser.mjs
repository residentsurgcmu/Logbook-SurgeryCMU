import assert from "node:assert/strict";
import { createRequire } from "node:module";

const { chromium } = createRequire(import.meta.url)("playwright");
const origin = process.env.RC_TEST_ORIGIN || "http://127.0.0.1:4173";
const browser = await chromium.launch(process.env.RC04_CHROME ? {
  executablePath: process.env.RC04_CHROME, args: ["--no-sandbox", "--disable-dev-shm-usage"],
} : {});
const template = { id: "template", title: "Fixture template", template_code: "EPA-1", template_type: "EPA",
  criteria: [], allCriteria: [], score_options: [], outcome_options: [] };
const button = (root, name) => root.getByRole("button", { name, exact: true });
const time = index => new Date(Date.UTC(2026, 0, 1) + index * 60000).toISOString();

function fixture(role, size) {
  const events = [], requests = [], assessments = [];
  const profiles = [{ id: role, name: "Fixture user" }, { id: "counterpart", name: "Same name" }];
  for (let i = 0; i < size; i++) {
    const pending = role === "staff" && i < 7;
    const resident = role === "staff" ? "counterpart" : role;
    const staff = role === "staff" ? role : "counterpart";
    requests.push({ id: "q" + i, status: pending ? "pending" : "completed", resident_id: resident, staff_id: staff,
      template_id: template.id, resident_template_definitions: template, assessment_date: "2026-01-01", submitted_at: time(i),
      procedure_or_activity: "Fixture activity " + i, attempt_number: i + 1, assessment_id: pending ? null : "a" + i });
    if (!pending) assessments.push({ id: "a" + i, template_id: template.id, resident_id: resident,
      evaluator_id: staff, overall_comment: "Exact result " + i, assessment_date: "2026-01-01", resident_pgy: 2,
      signed_at: time(i), resident_assessment_scores: [], resident_template_definitions: template });
    events.push({ id: "e" + i, request_id: "q" + i, recipient_id: role,
      notification_type: role === "staff" ? "assessment_requested" : "assessment_completed",
      created_at: time(i), title: "Fixture event " + i, message: "Message " + i,
      read_at: role === "admin" || (role === "resident" && i < size - 1) ? time(i + 2) : null });
  }
  if (role === "staff") events.push({ ...events[6], id: "reminder", notification_type: "assessment_reminder", created_at: time(size + 1) });
  events.sort((a, b) => b.created_at.localeCompare(a.created_at));
  return { events, workspace: { profiles, templates: [template], requests, assessments,
    notifications: events.slice(0, 100), notificationHistoryMayContinue: events.length >= 100 } };
}

async function open(role, size, width) {
  const { workspace, events } = fixture(role, size);
  const page = await browser.newPage({ viewport: { width, height: 840 } });
  const stats = { writes: [], historyReads: 0, failNext: false };
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.addInitScript(({ role, workspace }) => {
    window.initialFixtureRole = role;
    window.inboxFixture = { [role]: workspace };
  }, { role, workspace });
  await page.route("**/*", async route => {
    const req = route.request(), url = new URL(req.url());
    if (url.origin === origin) return route.continue();
    if (url.hostname !== "fixture.supabase.co") return route.abort();
    const name = url.pathname.split("/").at(-1);
    if (name === "resident_notifications") {
      assert.equal(url.searchParams.get("recipient_id"), "eq." + role);
      if (req.method() === "PATCH") {
        assert.equal(url.searchParams.get("read_at"), "is.null");
        const ids = url.searchParams.get("id").slice(4, -1).split(",");
        if (stats.failNext) { stats.failNext = false; return route.fulfill({ status: 403, json: { message: "fixture" } }); }
        stats.writes.push(ids.sort());
        const saved = events.filter(row => ids.includes(row.id) && !row.read_at);
        for (const row of saved) row.read_at = req.postDataJSON().read_at;
        return route.fulfill({ json: saved.map(({ id, read_at }) => ({ id, read_at })) });
      }
      stats.historyReads++;
      return route.fulfill({ json: events });
    }
    const accounts = Array.from({ length: 8 }, (_, index) => ({ user_id: "account" + index, full_name: "Account " + index, role: "staff", active: true }));
    if (name === "admin_list_accounts") return route.fulfill({ json: accounts });
    if (name === "admin_list_invite_states") return route.fulfill({ json: accounts.map(x => ({ user_id: x.user_id, sent_at: time(1), mail_status: "sent" })) });
    if (name === "rc_notif_get_my_preferences") return route.fulfill({ json: { user_id: role, version: 1 } });
    return route.fulfill({ json: [] });
  });
  await page.goto(origin + "/tests/admin-followup-browser.html");
  const bell = page.locator(".corner-bell"), inbox = page.locator(".notification-inbox");
  await bell.click();
  return { page, bell, inbox, stats, errors };
}

try {
  const staff = await open("staff", 45, 1280);
  await button(staff.inbox, "ยังไม่อ่าน (7)").waitFor();
  assert.equal(await staff.inbox.locator(".inbox-list > li").count(), 5);
  await button(staff.inbox, "ถัดไป").click();
  assert.equal(await staff.inbox.locator(".inbox-list > li").count(), 2);
  await button(staff.inbox, "ก่อนหน้า").click();
  const first = staff.inbox.locator(".inbox-list > li").first();
  await first.locator("summary").click();
  assert.equal(await first.locator("details p").count(), 2);
  await button(first, "เปิดแบบประเมิน").click();
  await staff.page.getByText("Fixture activity 6", { exact: true }).waitFor();
  await staff.page.waitForFunction(() => document.querySelector(".corner-bell").getAttribute("aria-label").includes("6 รายการ"));
  assert.deepEqual(staff.stats.writes, [["e6", "reminder"]]);
  await button(staff.page.locator("form.assessment-form"), "กลับ").click();
  await button(staff.inbox, "ยังไม่อ่าน (6)").waitFor();
  const brand = staff.page.locator(".app-sidebar-brand .corner-home-logo");
  const rect = await brand.boundingBox();
  await brand.click({ position: { x: rect.width - 3, y: rect.height - 3 } });
  await staff.page.locator(".corner-welcome").waitFor();
  assert.equal(await staff.page.locator(".corner-inbox strong").textContent(), "6");
  await staff.bell.click();
  await brand.press("Enter");
  await staff.page.locator(".corner-welcome").waitFor();
  assert.deepEqual(staff.errors, []);
  await staff.page.close();

  const resident = await open("resident", 103, 390);
  await button(resident.inbox, "ยังไม่อ่าน (1)").waitFor();
  assert.equal(resident.stats.historyReads, 0);
  resident.stats.failNext = true;
  await button(resident.inbox, "ดูผลประเมิน").click();
  await resident.page.getByText("Exact result 102", { exact: false }).waitFor();
  await button(resident.page, "กลับไปการแจ้งเตือน").click();
  await resident.inbox.getByRole("alert").waitFor();
  await resident.inbox.getByRole("button", { name: /ทำเครื่องหมายว่าอ่านแล้ว/ }).click();
  await button(resident.inbox, "ยังไม่อ่าน (0)").waitFor();
  await button(resident.inbox, "ประวัติทั้งหมด").click();
  await resident.inbox.getByText("1–5 จาก 103").waitFor();
  for (let page = 1; page < 21; page++) await button(resident.inbox, "ถัดไป").click();
  assert.equal(await resident.inbox.locator(".inbox-list > li").count(), 3);
  await button(resident.inbox.locator(".inbox-list > li").last(), "ดูผลประเมิน").click();
  await resident.page.getByText("Exact result 0", { exact: false }).waitFor();
  assert.deepEqual(resident.stats.writes, [["e102"]]);
  await button(resident.page, "เปิดเมนู").click();
  await resident.page.locator(".app-sidebar-brand").getByText("ภาควิชาศัลยศาสตร์ มช.").click();
  await resident.page.locator(".corner-welcome").waitFor();
  assert.equal(await button(resident.page, "เปิดเมนู").getAttribute("aria-expanded"), "false");
  assert.deepEqual(resident.errors, []);
  await resident.page.close();

  const admin = await open("admin", 29, 320);
  const detail = admin.page.locator(".admin-personal-inbox");
  assert.equal(await detail.locator("li").count(), 0);
  await detail.locator("summary").first().click();
  await admin.inbox.getByText("1–5 จาก 29").waitFor();
  const card = admin.page.locator(".admin-followup");
  await card.getByRole("button", { name: /คำเชิญรอเปิดใช้งาน/ }).click();
  assert.equal(await card.locator(".followup-list li").count(), 5);
  await button(card, "ถัดไป").click();
  assert.equal(await card.locator(".followup-list li").count(), 3);
  assert.ok(await admin.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  assert.deepEqual(admin.stats.writes, []);
  assert.deepEqual(admin.errors, []);
  console.log("PASS inbox navigation, grouped badge and receipts, five-row pages, complete archive, exact result, failure recovery and full brand target");
} finally {
  await browser.close();
}
