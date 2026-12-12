import assert from "node:assert/strict";
import { createRequire } from "node:module";

const { chromium } = createRequire(import.meta.url)("playwright");
const origin = process.env.RC_TEST_ORIGIN || "http://127.0.0.1:5205";
const browser = await chromium.launch(process.env.RC04_CHROME ? {
  executablePath: process.env.RC04_CHROME, args: ["--no-sandbox", "--disable-dev-shm-usage"],
} : {});
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, userAgent: "iPhone fixture" });
  await page.addInitScript(() => {
    window.badgeCalls = [];
    window.permissionRequests = 0;
    Object.defineProperties(navigator, {
      standalone: { value: true },
      setAppBadge: { value: async count => window.badgeCalls.push(count) },
      clearAppBadge: { value: async () => window.badgeCalls.push(0) },
    });
    Object.defineProperty(window, "Notification", { value: { requestPermission: async () => {
      window.permissionRequests++;
      return "granted";
    } } });
  });

  const daysAgo = days => new Date(Date.now() - days * 86400000).toISOString();
  const accounts = [
    { user_id: "admin", role: "admin", full_name: "Fixture admin", is_self: true },
    { user_id: "failed", role: "staff", full_name: "Name Twin", email: "a@fixture.test" },
    { user_id: "fresh", role: "staff", full_name: "Name Twin", email: "ba@fixture.test" },
    { user_id: "waiting", role: "resident", full_name: "Resident Fixture" },
  ].map(row => ({ active: true, email: row.user_id + "@fixture.test", ...row }));
  const states = [
    { user_id: "admin", activated_at: daysAgo(5) },
    { user_id: "failed", mail_status: "failed" },
    { user_id: "fresh", mail_status: "sent", sent_at: daysAgo(0) },
    { user_id: "waiting", mail_status: "sent", sent_at: daysAgo(2) },
  ];
  const request = (id, days) => ({ id, submitted_at: daysAgo(days), resident_id: "waiting", staff_id: "fresh",
    status: "pending", resident_template_definitions: { template_code: "EPA-3" } });
  let requests = [request("recent", 1), request("overdue", 8)];
  let denyInvites = false, sends = 0, rosterReads = 0;
  await page.route("**/*", async route => {
    const url = new URL(route.request().url());
    if (url.origin === origin) return route.continue();
    if (url.hostname !== "fixture.supabase.co") return route.abort();
    const name = url.pathname.split("/").at(-1);
    let json = [];
    if (name === "admin_list_accounts") { rosterReads++; json = accounts; }
    if (name === "admin_list_invite_states") {
      if (denyInvites) return route.fulfill({ status: 403, json: { message: "fixture" } });
      json = states.filter(row => route.request().postDataJSON().p_user_ids.includes(row.user_id));
    }
    if (name === "resident_assessment_requests") {
      assert.equal(url.searchParams.get("status"), "eq.pending");
      json = requests;
    }
    if (name === "resident-admin") {
      assert.deepEqual(route.request().postDataJSON(), { action: "resend_invite", userId: "failed" });
      sends++;
      Object.assign(states[1], { mail_status: "sent", sent_at: daysAgo(0) });
      json = { ok: true };
    }
    return route.fulfill({ json });
  });

  const bell = count => page.getByRole("button", { name: "เปิดการแจ้งเตือน · " + count + " รายการ", exact: true });
  const btn = (root, name) => root.getByRole("button", { name });
  await page.goto(origin + "/tests/admin-followup-browser.html");
  await bell(3).waitFor();
  assert.equal(await page.locator(".corner-inbox strong").textContent(), "3");
  await bell(3).click();
  await page.setViewportSize({ width: 320, height: 640 });
  const home = page.locator(".app-topbar").getByRole("button", { name: "กลับหน้าแรก Resident Corner" });
  assert.ok(await home.isVisible());
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  await home.click();
  await page.locator(".corner-inbox").waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  await bell(3).click();
  const panel = page.getByRole("region", { name: "งานที่ Admin ต้องติดตาม" });
  const detail = panel.locator(".followup-detail");
  await btn(panel, /คำขอ EPA\/PBA รอประเมิน/).click();
  assert.equal(await detail.locator("li").count(), 1);
  assert.match(await detail.innerText(), /Resident Fixture/);
  assert.match(await detail.innerText(), /Name Twin/);
  await btn(detail, /ทั้งหมด/).click();
  assert.equal(await detail.locator("li").count(), 2);

  // OS permission is requested only after an explicit action. The device receives numbers only.
  assert.equal(await page.evaluate(() => window.permissionRequests), 0);
  await page.locator(".home-badge-settings summary").click();
  await btn(page, "เปิดเลขบนไอคอน").click();
  await page.waitForFunction(() => window.badgeCalls.at(-1) === 3 && window.permissionRequests === 1);

  await btn(panel, /ส่งคำเชิญไม่สำเร็จ/).click();
  await btn(detail, "ตรวจอีเมลและส่งซ้ำ Name Twin").click();
  const list = page.getByRole("region", { name: "ผลการค้นหาบัญชี" });
  await list.locator(".account-cards article").first().waitFor();
  assert.equal(await list.locator(".account-cards article").count(), 1, "deep link selects the exact account");
  assert.equal(await list.getByRole("button", {name: "ปิดใช้งาน Name Twin"}).count(), 0);
  assert.equal(sends, 0);
  await btn(list, "ยืนยันส่งอีเมลซ้ำ").click();
  await bell(2).waitFor();
  assert.equal(sends, 1);
  // Account commands are grouped under Manage. Opening or dismissing the
  // dialog must not send an invitation or bypass the confirmation.
  await btn(list, "จัดการบัญชีนี้").click();
  const manage = btn(list, "จัดการ Name Twin");
  await manage.click();
  const actions = page.getByRole("dialog", { name: "จัดการบัญชี", exact: true });
  await btn(actions, "ส่งอีเมลซ้ำ").waitFor();
  await page.keyboard.press("Escape");
  await actions.waitFor({ state: "hidden" });
  assert.equal(await manage.evaluate(el => document.activeElement === el), true);
  await manage.click();
  await btn(actions, "ส่งอีเมลซ้ำ").click();
  await btn(list, "ยืนยันส่งอีเมลซ้ำ").waitFor();
  assert.equal(sends, 1);
  await list.getByRole("button", { name: "ยกเลิก", exact: true }).click();
  // Opening the bell refreshes its own snapshot. Finish that read before
  // simulating a staff submission and an independent manual refresh.
  await Promise.all([
    page.waitForResponse(response => new URL(response.url()).pathname.endsWith("/admin_list_invite_states")),
    bell(2).click(),
  ]);
  await btn(panel, "โหลดข้อมูลใหม่").waitFor();
  requests = requests.filter(row => row.id !== "overdue");
  await btn(panel, "โหลดข้อมูลใหม่").click();
  await bell(1).waitFor();
  await page.waitForFunction(() => window.badgeCalls.at(-1) === 1);
  await btn(panel, "โหลดข้อมูลใหม่").waitFor();

  denyInvites = true;
  await btn(panel, "โหลดข้อมูลใหม่").click();
  await panel.getByRole("alert").waitFor();
  assert.equal(await panel.locator(".followup-count").count(), 0);
  assert.equal(await page.locator(".corner-bell .nav-badge").count(), 0);
  denyInvites = false;
  await btn(panel, "ลองโหลดอีกครั้ง").click();
  await bell(1).waitFor();

  await btn(page, "ออกจากระบบ").click();
  await page.getByText("Signed out").waitFor();
  await page.waitForFunction(() => window.badgeCalls.at(-1) === 0);
  const adminReads = rosterReads;
  await page.evaluate(() => window.setFixtureRole("resident"));
  await bell(1).click();
  await page.getByRole("heading", { name: "กล่องแจ้งเตือน" }).waitFor();
  assert.equal(await page.getByRole("heading", { name: "งานที่ Admin ต้องติดตาม" }).count(), 0);
  assert.equal(rosterReads, adminReads);
  console.log("PASS admin home, bell and device counts, recipient names, exact-account resend, recovery and role isolation");
} finally {
  await browser.close();
}
