import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
const { chromium } = createRequire(import.meta.url)("playwright");
const seats = JSON.parse(await readFile(new URL("./real-room-64-fixture.json", import.meta.url)));
const browser = await chromium.launch({
  headless: true,
  ...(process.env.RC04_CHROME
    ? { executablePath: process.env.RC04_CHROME, args: ["--no-sandbox", "--disable-dev-shm-usage"] }
    : {}),
});
try {
  for (const width of [320, 390, 768, 1280])
    for (const role of ["staff", "resident"]) {
      const context = await browser.newContext({ viewport: { width, height: 900 } }),
        page = await context.newPage();
      page.setDefaultTimeout(6500);
      const calls = [],
        errors = [];
      let past = false,
        mySeat = null,
        hold = null;
      page.on("pageerror", (e) => errors.push(e.message));
      const id = "a0000000-0000-4000-8000-000000000001",
        now = Date.now(),
        start = new Date(now - 3600000).toISOString(),
        end = new Date(now + 3600000).toISOString();
      await context.route("**/*", async (route) => {
        const u = new URL(route.request().url());
        if (u.hostname === "127.0.0.1") return route.continue();
        const name = u.pathname.split("/").at(-1),
          args = route.request().postDataJSON();
        calls.push({ name, args });
        let data = [];
        if (name === "list_resident_seat_sessions")
          data = [
            {
              session_id: id,
              meeting_date: new Date().toISOString().slice(0, 10),
              starts_at: start,
              ends_at: end,
              effective_end: past ? start : end,
            },
          ];
        if (name === "hold_resident_seat") {
          hold = { seat_code: args.p_seat_code, expires_at: new Date(Date.now() + 60000).toISOString() };
          data = hold.expires_at;
        }
        if (name === "confirm_resident_seat") {
          mySeat = args.p_seat_code;
          hold = null;
          data = null;
        }
        if (name === "get_resident_seat_map")
          data = {
            session: { id, open: !past, ended: past, starts_at: start, ends_at: end, now: new Date().toISOString() },
            me: { user_id: "fixture-user", role, in_room: true, checked_in_at: start, seat: mySeat, hold },
            seats: seats.map((s) => ({
              ...s,
              held: hold?.seat_code === s.seat_code,
              occupant: mySeat === s.seat_code ? { user_id: "fixture-user", name: "Fixture Attendee", role } : null,
            })),
            people: [
              {
                user_id: "fixture-user",
                role,
                name: "Fixture Attendee",
                seat_code: mySeat,
                checked_in_at: start,
                status: mySeat ? "seat" : "room",
              },
              {
                user_id: "fixture-resident",
                role: "resident",
                name: "Fixture Resident",
                status: "room",
                checked_in_at: "2026-12-25T01:45:00Z",
              },
              { user_id: "other", role: "resident", name: "Real (Test)", status: "absent" },
            ],
            counts: { residents_in_room: 1, residents_total: 1, seats_taken: mySeat ? 1 : 0, seats_total: 64 },
          };
        return route.fulfill({ json: data });
      });
      await page.goto(`http://127.0.0.1:5182/tests/real-room-browser.html?role=${role}`);
      await page.locator(".meet").waitFor();
      const room = page.locator(".r4");
      await room.waitFor();
      const preview = (key) => room.locator(`[data-code="${key}"]`).click();
      const button = (name) => page.getByRole("button", { name, exact: true });
      assert.equal(await room.locator(".mapSvg [data-code]").count(), 64);
      const code = role === "resident" ? "B1" : "S15";
      for (const restricted of ["H1", "H2", "S1", "S15"]) {
        const holds = () => calls.filter((c) => c.name === "hold_resident_seat").length;
        const before = holds();
        await preview(restricted);
        await page.getByRole("dialog").waitFor();
        if (role === "resident") {
          assert.equal(holds(), before);
          await button("ปิด").click();
        } else {
          assert.equal(holds(), before + 1);
          await button("เลือกที่อื่น").click();
        }
        assert.equal(calls.filter((c) => c.name === "confirm_resident_seat").length, 0);
      }
      const holdCount = calls.filter((c) => c.name === "hold_resident_seat").length;
      await button("ค้นหาชื่อหรือที่นั่ง").click();
      await page.locator(".finder input").fill(code);
      await page.locator(".finder button").click();
      await page.locator(".seat-focus").waitFor();
      assert.equal(calls.filter((c) => c.name === "hold_resident_seat").length, holdCount);
      assert.equal(await room.locator('[data-code="' + code + '"]').getAttribute("aria-pressed"), "true");
      await preview(code);
      await button("ยืนยันที่นั่ง " + code).click();
      await page.getByText("ยืนยันที่นั่ง " + code + " แล้ว", { exact: true }).waitFor();
      assert.equal(calls.filter((c) => c.name === "confirm_resident_seat").length, 1);
      await preview(code);
      await page.getByText("Fixture Attendee", { exact: true }).waitFor();
      await button("ปิด").click();
      assert.equal(
        await page.getByRole("button", { name: "ใช้พื้นที่นั่งเสริม", exact: true }).count(),
        0,
        "numbered spare chairs replace anonymous reserve action",
      );
      if (role === "staff") {
        await page.getByRole("button", { name: "จัดที่นั่งให้ Resident", exact: true }).click();
        const before = calls.filter((c) => c.name === "hold_resident_seat").length;
        await preview("S14");
        assert.equal(
          await room.getByRole("button", { name: "จัดที่นั่ง S14", exact: true }).count(),
          0,
          "no Resident assignment on a reserved Staff chair",
        );
        await button("ปิด").click();
        await preview("L1");
        await page.getByRole("heading", { name: "จัดที่นั่ง L1", exact: true }).waitFor();
        assert.equal(
          calls.filter((c) => c.name === "hold_resident_seat").length,
          before,
          "management click must not hold a personal seat",
        );
        await page.getByRole("button", { name: "ปิด", exact: true }).click();
      }
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
        true,
        "no document horizontal overflow",
      );
      assert.deepEqual(errors, []);
      if (role === "staff") await page.screenshot({ path: `/tmp/real-room-${width}.png`, fullPage: true });
      // Reopen the same room after the meeting. Inspecting it must never start a hold.
      past = true;
      const writes = () => calls.filter((c) => /^(hold|confirm|release|staff_set)_/.test(c.name)).length;
      const beforePast = writes();
      await page.reload();
      await button("ดูผังย้อนหลัง").click();
      await page.locator(".meet").waitFor();
      assert.equal(await page.locator(".seatmap select").count(), 0);
      assert.doesNotMatch(
        await page.locator(".seatmap").innerText(),
        /เลือกที่นั่ง|รับรองผัง|คืนที่นั่ง|มุมโปรด|เดินชม|ตั้งแต่เวลาเกณฑ์/,
      );
      await preview("L1");
      assert.equal(await page.locator("dialog[open]").count(), 0);
      await button("ค้นหาชื่อหรือที่นั่ง").click();
      await page.locator(".finder input").fill("attendee");
      await page.locator(".finder button").click();
      await page.getByRole("dialog").waitFor();
      await button("ปิด").click();
      await page.getByRole("tab", { name: "ผู้เข้าร่วม" }).click();
      const roster = page.locator(".seatmap-roster");
      assert.doesNotMatch(await roster.innerText(), /Real \(Test\)/);
      assert.equal((await roster.innerText()).includes("08:45"), role === "staff");
      if (role === "staff") {
        await button("Resident 1").click();
        assert.match(await roster.innerText(), /Fixture Resident/);
        assert.doesNotMatch(await roster.innerText(), /Fixture Attendee/);
        await button("Staff 1").click();
        assert.match(await roster.innerText(), /Fixture Attendee/);
        await button("Resident ที่ไม่พบการเช็คชื่อ 1").click();
        assert.match(await roster.innerText(), /Real \(Test\)/);
        await button("มีที่นั่ง 1").click();
      } else assert.equal(await page.getByText(/ไม่พบการเช็คชื่อ/).count(), 0);
      await button("ดูที่นั่ง " + code).click();
      await page.getByRole("dialog").waitFor();
      await button("ปิด").click();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true);
      assert.equal(writes(), beforePast);
      assert.deepEqual(errors, []);
      await context.close();
      console.log(
        `PASS ${role} ${width}px: 64 chairs, self hold/confirm/name, distinct staff management and read-only history`,
      );
    }
} finally {
  await browser.close();
}
