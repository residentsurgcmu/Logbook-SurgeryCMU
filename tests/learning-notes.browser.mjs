// From the repository root, run node tests/learning-notes.browser.mjs with Playwright installed.
// Set RC04_CHROME to use a system Chromium. No deployed app, real credentials or Supabase required.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
import { createServer } from "vite";

const { chromium } = createRequire(import.meta.url)("playwright");
const seats = JSON.parse(await readFile(new URL("real-room-64-fixture.json", import.meta.url)));
const day = "2026-12-25";
const id = "a0000000-0000-4000-8000-000000000001";
const cases = ["First diagnosis", "Second diagnosis"].map((diagnosis, i) => ({
  id: "c0000000-0000-4000-8000-00000000000" + (i + 1),
  diagnosis, case_code: "ADM-0000" + (i + 1), admit_date: "2026-12-23",
  status: "active", resident_case_media: []
}));
const ids = cases.map(row => row.id);
const service = "https://learningnotesfixture.supabase.co";
Object.assign(process.env, {
  VITE_SUPABASE_URL: service,
  VITE_ALLOWED_STAGING_PROJECT_REF: "learningnotesfixture",
  VITE_SUPABASE_PUBLISHABLE_KEY: "synthetic-key",
});
const server = await createServer({
  envFile: false, optimizeDeps: { entries: ["index.html"] }, logLevel: "error", server: { host: "127.0.0.1", port: 5238, hmr: false }
});
let browser;
try {
  await server.listen();
  const origin = new URL(server.resolvedUrls.local[0]).origin;
  browser = await chromium.launch({
    executablePath: process.env.RC04_CHROME,
    args: ["--no-sandbox", "--disable-background-networking", "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"],
  });
  for (const width of [390, 1440, 320]) {
    const shared = [];
    for (const role of ["resident", "staff"]) await run(origin, width, role, shared);
  }
  await run(origin, 390, "resident", [], "Upper GI Conference");
} finally {
  await browser?.close();
  await server.close();
}

async function run(origin, width, role, shared, conferenceName = "Friday Conference") {
  const ctx = await browser.newContext({
    viewport: { width, height: width < 500 ? 844 : 940 },
    isMobile: width < 500, hasTouch: width < 500, serviceWorkers: "block",
    timezoneId: "Asia/Bangkok"
  });
  await ctx.routeWebSocket("**/*", ws => ws.close());
  const page = await ctx.newPage();
  const clock = Date.parse(day + "T09:15:00+07:00");
  await page.clock.setFixedTime(clock);
  page.setDefaultTimeout(8000);
  const errors = [], calls = [], privateNotes = new Map();
  page.on("pageerror", error => errors.push(error.message));
  const uid = "b0000000-0000-4000-8000-00000000000" + (role === "staff" ? 2 : 1);
  const user = { id: uid, email: role + "@example.org", role: "authenticated", user_metadata: {}, app_metadata: {} };
  const iso = offset => new Date(clock + offset * 60000).toISOString();
  const session = {
    session_id: id, starts_at: iso(-15), ends_at: iso(50), effective_end: iso(50),
    meeting_date: day, checked_in_at: iso(-4), conference_name: conferenceName,
  };
  const self = { user_id: uid, role, pgy: role === "staff" ? null : 2, name: "ทดสอบ " + role, checked_in_at: session.checked_in_at };
  let checked = false, live = 0;
  const manual = width === 320, loseReceipt = width === 1440;
  const receipts = new Map();
  await ctx.route("**/*", route => {
    const req = route.request(), url = new URL(req.url());
    if (url.origin === origin) return route.continue();
    if (url.origin !== service) return route.abort();
    const name = url.pathname.split("/").pop(), args = req.postDataJSON() || {};
    calls.push({ name, args });
    let data = [];
    if (name === "token") data = { user, access_token: "fixture", refresh_token: "fixture", expires_in: 3600, token_type: "bearer" };
    if (name === "user") data = user;
    if (name === "resident_user_roles") data = [{ active: true, role }];
    if (name === "resident_profiles") data = [{ ...self, full_name: self.name, email: user.email, active: true }];
    if (name === "check_in_resident_round") {
      data = [{ session_id: id, already_checked_in: checked, checked_in_at: session.checked_in_at }];
      checked = true;
    }
    if (["my_current_resident_conference", "my_resident_round_history"].includes(name)) data = checked ? [session] : [];
    if (name === "get_my_resident_round_cme_url") data = null;
    if (name === "list_resident_seat_sessions") data = [session];
    if (name === "get_resident_seat_map") data = {
      session: { ...session, id, open: true, ended: false, now: iso(0) },
      me: { ...self, in_room: checked, seat: null, hold: null },
      people: [{ ...self, status: "room" }],
      seats: seats.map(s => ({ ...s, held: false, occupant: null })),
      counts: { residents_total: 1, residents_in_room: 1, seats_taken: 0, seats_total: 64 }
    };
    if (name === "rc_friday_discussion") data = {
      version: live + 1, round: manual ? null : { id, presenting: true, caseIds: ids, active: ids[live], stage: 1, members: [] }
    };
    if (name === "resident_admission_cases") data = cases;
    if (name === "list_resident_case_people") data = [{ ...self, full_name: self.name }];
    if (name === "resident_case_notes") data = shared.filter(n => url.searchParams.get("case_id")?.includes(n.case_id));
    if (name === "get_resident_private_note" || name === "save_resident_private_note") {
      data = privateNotes.get(args.p_case_id) || { body: "", revision: 0, updated_at: null };
      if (name === "save_resident_private_note") {
        if (data.revision !== args.p_expected_revision) errors.push("wrong expected revision");
        data = { body: args.p_body, revision: data.revision + 1, updated_at: iso(0) };
        privateNotes.set(args.p_case_id, data);
      }
    }
    if (name === "publish_resident_conference_note") {
      if (receipts.has(args.p_request_id)) return route.fulfill({ json: receipts.get(args.p_request_id) });
      data = "d0000000-0000-4000-8000-00000000000" + (shared.length + 1);
      shared.push({ id: data, body: args.p_body, meeting_date: args.p_meeting_date, case_id: args.p_case_id, author_id: uid, created_at: iso(0) });
      receipts.set(args.p_request_id, data);
      if (loseReceipt) return route.fulfill({ status: 400, json: { message: "simulated lost response" } });
    }
    return route.fulfill({ json: data });
  });
  const click = (scope, name) => scope.getByRole("button", { name, exact: typeof name === "string" }).click();
  const bar = page.locator(".ln-bar"), overlay = page.locator("dialog.ln-overlay[open]");
  try {
    await page.goto(origin + "/attendance/" + id);
    await page.locator(".cc-login").waitFor();
    if (role === "staff") await click(page, "Staff");
    await page.locator("input[type=email]").fill(user.email);
    await page.locator("input[type=password]").fill("local-example");
    await click(page, "เข้าสู่ระบบและเช็คชื่อ");
    await page.locator(".cc-state").waitFor();
    await page.locator(".meet").waitFor();
    assert.equal(await page.locator(".meet [data-code]").count(), 64);
    if (conferenceName !== "Friday Conference") {
      await page.getByText(conferenceName, { exact: true }).first().waitFor();
      assert.equal(await bar.count(), 0);
      assert.equal(calls.some(c => c.name === "rc_friday_discussion"), false);
      assert.deepEqual(errors, []);
      console.log("PASS non-Friday conference excluded");
      return;
    }
    await bar.waitFor();
    if (manual) {
      await click(bar, "เลือกเคส");
      await click(overlay, "ปิด");
      await overlay.waitFor({ state: "hidden" });
      await click(bar, "เลือกเคส");
      await overlay.locator(".ln-item").filter({ hasText: cases[1].diagnosis }).click();
      await bar.getByText(cases[1].diagnosis).waitFor();
      await bar.locator(".ln-switch").click();
      await overlay.locator(".ln-item").filter({ hasText: cases[0].diagnosis }).click();
    }
    await bar.getByText("First diagnosis", { exact: false }).waitFor();
    await fits(bar);
    const snapshot = async name => {
      if (process.env.LN_SCREENSHOTS) await page.screenshot({
        path: process.env.LN_SCREENSHOTS + "/ln-" + role + "-" + width + "-" + name + ".png"
      });
    };
    await snapshot("room");
    const before = shared.length;
    const draft = "บันทึกส่วนตัว " + role, post = "จุดเรียนรู้ร่วมกัน " + role;
    const field = overlay.locator("textarea");
    await click(bar, /จดส่วนตัว|จดต่อ/);
    await fits(overlay);
    await field.fill(draft);
    if (width === 390) {
      // Projector moves while typing. The active editor must stay pinned to case 01.
      live = 1;
      await page.evaluate(() => window.dispatchEvent(new Event("focus")));
      await overlay.locator(".ln-alert").getByText(/กำลังอภิปราย.*02/).waitFor();
      assert.equal(await field.inputValue(), draft);
      assert.equal(await overlay.locator(".ln-context strong").innerText(), cases[0].diagnosis);
      await saved(ids[0], draft);
      live = 0;
      await page.evaluate(() => window.dispatchEvent(new Event("focus")));
      await overlay.locator(".ln-alert").waitFor({ state: "hidden" });
    }
    await saved(ids[0], draft);
    await snapshot("mine");
    assert.equal(shared.length, before);
    await overlay.locator(".ln-switch").click();
    await overlay.locator(".ln-item").filter({ hasText: cases[1].diagnosis }).click();
    await overlay.getByText(cases[1].diagnosis, { exact: false }).first().waitFor();
    await field.waitFor();
    assert.equal(await field.inputValue(), "");
    await field.fill(draft + " 2");
    await saved(ids[1], draft + " 2");
    await overlay.locator(".ln-switch").click();
    await overlay.locator(".ln-item").filter({ hasText: cases[0].diagnosis }).click();
    await field.waitFor();
    await page.waitForFunction(expected => document.querySelector(".ln-overlay textarea")?.value === expected, draft);
    if (manual) {
      await click(overlay, /แก้สำเนาก่อนแชร์/);
      assert.equal(await field.inputValue(), draft);
      await field.fill("edited copy");
      page.once("dialog", dialog => dialog.accept());
      await click(overlay, "ย้อนกลับ");
      assert.equal(await overlay.locator("#ln-private").inputValue(), draft);
      assert.equal(shared.length, before);
    }
    await click(overlay, "เสร็จแล้ว");
    await overlay.waitFor({ state: "hidden" });
    await click(bar, /โน้ตร่วม/);
    await fits(overlay);
    if (role === "staff") await overlay.getByText("จุดเรียนรู้ร่วมกัน resident", { exact: true }).waitFor();
    assert.doesNotMatch(await overlay.innerText(), /บันทึกส่วนตัว (resident|staff)/);
    await click(overlay, "เขียนโน้ตร่วม");
    assert.equal(await field.inputValue(), "");
    await field.fill(post);
    await click(overlay, "ตรวจทานก่อนแชร์");
    await fits(overlay);
    await snapshot("review");
    assert.match(await overlay.innerText(), new RegExp(post));
    assert.equal(shared.length, before);
    await click(overlay, /ยืนยันแชร์.*เคส 01/);
    if (loseReceipt) {
      await overlay.getByRole("alert").waitFor();
      await click(overlay, /ยืนยันแชร์.*เคส 01/);
    }
    await overlay.getByText(/แชร์แล้ว.*เคส 01/).waitFor();
    await overlay.locator(".ln-card").filter({ hasText: post }).waitFor();
    await snapshot("read");
    assert.equal(shared.length, before + 1);
    assert.equal(shared.at(-1).case_id, ids[0]);
    assert.equal(shared.at(-1).body, post);
    assert.equal(privateNotes.get(ids[0]).body, draft);
    assert.equal(privateNotes.get(ids[1]).body, draft + " 2");
    const published = calls.filter(c => c.name === "publish_resident_conference_note");
    assert.equal(published.length, loseReceipt ? 2 : 1);
    assert.deepEqual(published.at(-1).args, published[0].args);
    assert.match(published[0].args.p_request_id, /^[a-f0-9-]{36}$/i);
    assert.ok(calls.some(c => c.name === "rc_friday_discussion"));
    assert.equal(calls.some(c => c.name === "resident_conference_sessions"), manual);
    for (const { name, args } of calls) {
      if (name === "rc_friday_discussion") {
        assert.equal(args.p_day, day);
        assert.equal(args.p_action, "read");
      }
      if (/^(get|save)_resident_private_note$|^publish_resident_conference_note$/.test(name)) {
        assert.equal(args.p_expected_author, uid);
        assert.equal(args.p_meeting_date, day);
        assert.ok(ids.includes(args.p_case_id));
      } else {
        assert.ok(!JSON.stringify(args).includes(draft), name);
      }
    }
    assert.deepEqual(errors, []);
    await click(overlay, "ปิด");
    await page.locator(".cc-heading button").click();
    await click(page, "ดูโน้ตวันศุกร์");
    if (manual) {
      await click(bar, "เลือกเคส");
      await overlay.locator(".ln-item").filter({ hasText: cases[0].diagnosis }).click();
    }
    await click(bar, /จดส่วนตัว|จดต่อ/);
    await field.waitFor();
    assert.equal(await field.inputValue(), draft);
    await fits(overlay);
    assert.deepEqual(errors, []);
    console.log("PASS", role, width);
  } catch (error) {
    console.error({ width, role, errors, calls: calls.map(c => c.name), visible: (await page.locator("body").innerText()).slice(0, 900) });
    throw error;
  } finally {
    await ctx.close();
  }

  async function saved(key, text) {
    for (let i = 0; i < 80 && privateNotes.get(key)?.body !== text; i++) await delay(100);
    assert.equal(privateNotes.get(key)?.body, text, "private autosave");
  }
}

async function fits(locator) {
  const overflow = await locator.evaluate(el => {
    const rect = el.getBoundingClientRect();
    return Math.max(-rect.left, rect.right - innerWidth, el.scrollWidth - el.clientWidth,
      ...Array.from(el.querySelectorAll(".ln-body,.ln-sheet"), x => x.scrollWidth - x.clientWidth));
  });
  assert.ok(overflow <= 1, "horizontal overflow " + overflow);
}
