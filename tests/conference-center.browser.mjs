// Run against a local Vite instance only. Every external request is intercepted.
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
const { chromium } = createRequire(import.meta.url)("playwright");
const seats = JSON.parse(await readFile(new URL("real-room-64-fixture.json", import.meta.url)));
const origin = "http://127.0.0.1:5217";
const browser = await chromium.launch({
  executablePath: process.env.RC04_CHROME,
  args: ["--no-sandbox", "--enable-unsafe-swiftshader", "--use-angle=swiftshader"],
});
try {
  for (const width of [390, 1280, 320, 768])
    for (const role of ["resident", "staff"]) {
      const ctx = await browser.newContext({
        viewport: { width, height: width < 500 ? 844 : 940 },
        isMobile: width < 500,
        hasTouch: width < 500,
        serviceWorkers: "block",
      });
      const p = await ctx.newPage();
      p.setDefaultTimeout(7000);
      const errors = [],
        calls = [];
      p.on("pageerror", (e) => errors.push(e.message));
      const id = "a0000000-0000-4000-8000-000000000001",
        uid = "b0000000-0000-4000-8000-000000000001";
      const user = { id: uid, email: "demo@example.org", role: "authenticated", user_metadata: {}, app_metadata: {} };
      const t = Date.now(),
        iso = (d) => new Date(t + d * 60000).toISOString(),
        start = iso(-15),
        end = iso(50);
      const session = {
        session_id: id,
        starts_at: start,
        ends_at: end,
        effective_end: end,
        meeting_date: start.slice(0, 10),
        checked_in_at: iso(-4),
        conference_name: "Upper GI Conference",
      };
      const url = "https://score.ccme.or.th/event/demo/" + (role === "staff" ? "speaker" : "audience") + "/join";
      let checked = false,
        seat = null,
        peerSeat = "C4",
        expired = width === 320,
        hold = null;
      const self = {
        user_id: uid,
        role,
        pgy: role === "staff" ? null : 2,
        name: "ผู้ใช้ทดลอง",
        checked_in_at: session.checked_in_at,
      };
      await ctx.route("**/*", (r) => {
        const u = new URL(r.request().url());
        if (u.origin === origin) return r.continue();
        if (u.href === url) return r.fulfill({ body: "offline CCME" });
        if (!u.hostname.endsWith(".supabase.co")) return r.abort();
        const n = u.pathname.split("/").pop(),
          a = r.request().postDataJSON() || {};
        calls.push(n);
        let data = [];
        if (n === "token")
          data = {
            user,
            access_token: "local-fixture",
            refresh_token: "fixture",
            expires_in: 3600,
            token_type: "bearer",
          };
        if (n === "user") data = user;
        if (n === "resident_user_roles") data = [{ active: true, role }];
        if (n === "resident_profiles") data = [{ ...self, full_name: self.name, email: user.email, active: true }];
        if (n === "check_in_resident_round") {
          if (expired) {
            expired = false;
            return r.fulfill({
              status: 400,
              json: { message: "QR has expired or is invalid. Scan the current QR again" },
            });
          }
          data = [{ session_id: id, already_checked_in: checked, checked_in_at: self.checked_in_at }];
          checked = true;
        }
        if (n === "my_current_resident_conference" || n === "my_resident_round_history")
          data = checked ? [session] : [];
        if (n === "get_my_resident_round_cme_url") data = width === 768 ? null : url;
        if (n === "list_resident_seat_sessions") data = [session];
        if (n === "list_seat_requests")data=[{user_id:"peer",id:"request",state:"pending",kind:"urgent",name:"ทดสอบ สอง",reason:"งานฉุกเฉิน",created_at:start}];
        if (n === "hold_resident_seat") {
          hold = { seat_code: a.p_seat_code, expires_at: iso(1) };
          data = hold.expires_at;
        }
        if (n === "confirm_resident_seat") {
          assert.equal(a.p_seat_code, hold.seat_code);
          seat = a.p_seat_code;
          hold = null;
        }
        if (n === "staff_set_resident_seat") {
          assert.equal(role, "staff");
          assert.equal(a.p_resident_id, "peer");
          peerSeat = a.p_seat_code;
        }
        if (n === "get_resident_seat_map") {
          const people = [
            { ...self, seat_code: seat, status: seat ? "seat" : "room" },
            {
              user_id: "peer",
              role: "resident",
              name: "ทดสอบ สอง",
              pgy: 3,
              status: "seat",
              seat_code: peerSeat,
              checked_in_at: role === "staff" ? iso(-6) : null,
              on_time: role === "staff" ? true : null,
            },
          ];
          data = {
            session: { ...session, id, open: true, ended: false, now: iso(0) },
            me: { ...self, in_room: checked, seat, hold },
            people,
            seats: seats.map((s) => ({
              ...s,
              held: hold?.seat_code === s.seat_code,
              occupant: people.find((x) => x.seat_code === s.seat_code) || null,
            })),
            counts: {
              residents_total: 2,
              residents_in_room: role === "staff" ? 1 : 2,
              seats_taken: seat ? 2 : 1,
              seats_total: 64,
            },
          };
        }
        return r.fulfill({ json: data });
      });
      const click = (name) => p.getByRole("button", { name, exact: true }).first().click();
      const pick = (k) => p.locator('.meet [data-code="' + k + '"]').click();
      try {
        await p.goto(origin + "/attendance/" + id);
        await p.locator(".cc-login").waitFor();
        if (role === "staff") await click("Staff");
        await p.locator("input[type=email]").fill(user.email);
        await p.locator("input[type=password]").fill("local-example");
        await click("เข้าสู่ระบบและเช็คชื่อ");
        if (width === 320) {
          await p.locator(".cc-summary .form-error").waitFor();
          await p.locator(".round-scanner summary").click();
          await p.locator(".manual-qr input").fill("/attendance/" + id);
          await click("ใช้ลิงก์นี้");
        }
        await p.locator(".cc-state").waitFor();
        await p.getByText(session.conference_name, { exact: true }).first().waitFor();
        assert.equal(calls.filter((x) => x === "check_in_resident_round").length, width === 320 ? 2 : 1);
        assert.equal(new URL(p.url()).pathname, "/");
        if (width !== 768) {
          const link = p.locator(".cc-buttons a");
          assert.equal(await link.getAttribute("href"), url);
          const [pop] = await Promise.all([ctx.waitForEvent("page"), link.click()]);
          await pop.close();
          await click("เสร็จแล้ว");
        } else assert.equal(await p.locator(".cc-buttons a").count(), 0);
        await p.locator(".meet").waitFor();
        assert.equal(await p.locator(".meet [data-code]").count(), 64);
        await pick("C4");
        assert.match(await p.locator("dialog").innerText(), /ทดสอบ สอง/);
        assert.equal(calls.includes("hold_resident_seat"), false);
        assert.equal(
          await p
            .locator(".personinfo")
            .innerText()
            .then((x) => x.includes("เช็คชื่อแล้ว")),
          role === "staff",
        );
        await click("ปิด");
        if (role === "staff") {
          await p.locator(".metrics button").first().click();
          await p.locator(".mlist button").first().click();
          await click("จัดที่นั่งให้ ทดสอบ สอง");
          await pick("L1");
          await click("ยืนยันการย้าย");
          await p.locator(".assigning").waitFor({ state: "detached" });
          assert.equal(peerSeat, "L1");
          await click("ชั้นปีและอาจารย์");
          assert.equal(await p.locator('.meet [data-code="L1"] text').textContent(), "3");
          await click("เลขที่นั่ง");
        } else assert.equal(await p.locator(".metrics").count(), 0);
        if(width===390&&role==="staff"){
          await p.locator(".metrics button").last().click();
          assert.match(await p.locator(".v3modal").innerText(),/ทดสอบ สอง/);
          await click("ปิด");
          await p.locator(".seatmap-tabs button").last().click();
          await click("อนุมัติ");
          await p.locator(".seatmap .form-success").waitFor();
          assert.ok(calls.includes("review_seat_request"))
        }
        await click("เลือกที่นั่ง");
        await pick("L4");
        assert.equal(seat, null);
        await click("ยืนยันที่นั่ง L4");
        await p.locator(".cc-state").filter({ hasText: "L4" }).waitFor();
        await click("ประวัติ");
        await p.locator(".round-history-list").waitFor();
        await click("กลับ");
        await p.locator(".corner-bell").click();
        await p.locator(".cc-return").click();
        await p.locator(".cc-state").filter({ hasText: "L4" }).waitFor();
        if (width !== 768) assert.match(await p.locator(".cc-buttons").innerText(), /CCME · แจ้งแล้ว/);
        await p.locator(".meet").waitFor();
        if (process.env.CC_SHOTS) await p.screenshot({ path: process.env.CC_SHOTS + "/" + role + width + ".png" });
        assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
        if (width === 390 || width === 1280) {
          await click("ดูผัง 3D");
          await p.locator(".r4 canvas").first().waitFor({ state: "attached" });
          await click("กลับผัง 2D");
          await p.locator(".meeting-actions summary").click();
          if(role==="staff"){
            await click("รับรองผังที่นั่ง");
            await p.getByText("บันทึกการรับรองผังแล้ว",{exact:true}).waitFor();
            assert.ok(calls.includes("certify_seat_map"));
          }else{
            await click("แจ้งภารกิจจำเป็น");await click("บันทึกภารกิจ");
            await p.locator("dialog").waitFor({state:"detached"});
            assert.ok(calls.includes("report_urgent_duty"));
          }
          await click("ขอแก้ไขข้อมูลการเข้าร่วม");
          await p.locator("dialog textarea").fill("ทดสอบแก้เวลา");
          await click("ส่งคำขอ");
          await p.locator("dialog").waitFor({state:"detached"});
          assert.ok(calls.includes("request_seat_correction"));
        }
        assert.deepEqual(errors, []);
        console.log("PASS", role, width);
      } catch (e) {
        console.error(role, width, errors, (await p.locator("body").innerText()).slice(-450));
        throw e;
      } finally {
        await ctx.close();
      }
    }
} finally {
  await browser.close();
}
