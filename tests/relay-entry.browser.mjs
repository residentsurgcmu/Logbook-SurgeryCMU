// Run against a locally built fixture preview. The browser never talks to a live backend.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
const base = "http://127.0.0.1:5271";
const browser = await chromium.launch({ executablePath: process.env.RC04_CHROME });
const user = { id:"00000000-0000-4000-8000-000000000123", email:"relay@example.invalid",
  aud:"authenticated", role:"authenticated", user_metadata:{} };
const exp = Math.floor(Date.now()/1000) + 3600;
const encode = body => Buffer.from(JSON.stringify(body)).toString("base64url");
const session = {
  user, expires_in:3600, expires_at:exp, token_type:"bearer", refresh_token:"fixture",
  access_token:[encode({alg:"HS256", typ:"JWT"}), encode({sub:user.id, role:user.role, exp}), "fixture"].join(".")
};
try {
  for (const [width, theme, motion] of [[390,"fold","play"], [1280,"aperture","play"],
    [320,"index","reduce"], [390,"suture","pause"], [390,"horizon","play"]]) {
    const context = await browser.newContext({
      viewport:{width, height:844}, serviceWorkers:"block",
      reducedMotion:motion === "reduce" ? "reduce" : "no-preference"
    });
    await context.addInitScript(({theme, motion}) => {
      localStorage.setItem("rc:appearance:preferred:v1",theme);
      if (motion === "pause") localStorage.setItem("rc:login:motion-paused","1");
    }, {theme,motion});
    let profileReads = 0;
    const errors = [];
    await context.route("**/*", route => {
      const url = new URL(route.request().url());
      if (url.origin === base) return route.continue();
      if (url.hostname !== "fixture.supabase.co") return route.abort();
      const method = url.pathname.split("/").pop();
      if (method === "user") profileReads++;
      const data = {
        token:session, user, resident_user_roles:[{role:"resident",active:true}],
        resident_profiles:[{user_id:user.id, email:user.email, full_name:"ผู้ใช้งานตัวอย่าง", active:true, pgy:2}],
        resident_record_password_activation:true,
      };
      return route.fulfill({json:data[method] ?? []});
    });
    const page = await context.newPage();
    page.setDefaultTimeout(7000);
    page.on("pageerror", error => errors.push(error.message));
    const animation = page.locator(".relay-mark canvas");
    async function checkEntry() {
      const mark = page.locator(".relay-mark img:visible").first();
      await mark.waitFor();
      assert.equal(await mark.getAttribute("data-relay-theme"), theme);
      if (motion === "play") {
        await animation.waitFor();
        assert.deepEqual(await animation.boundingBox(), await mark.boundingBox());
      } else {
        await page.waitForTimeout(150);
        assert.equal(await animation.count(), 0);
      }
    }
    await page.goto(base);
    await checkEntry();
    // Authentication stays available even while the mark is moving.
    await page.locator("input[type=email]").fill(user.email);
    await page.locator("input[type=password]").fill("fixture-only");
    await page.getByRole("button", {name:"เข้าสู่ระบบ", exact:true}).click();
    await page.locator(".resident-home").waitFor();
    await checkEntry();
    if (theme === "fold") {
      await animation.waitFor({state:"detached"});
      await page.locator(".corner-home-name").click();
    }
    await page.locator(".corner-metrics button").last().click();
    await page.locator(".assessment-history").waitFor();
    assert.equal(await animation.count(),0);
    await page.getByRole("button",{name:"กลับหน้าแรก Resident Corner",exact:true}).first().click();
    await page.locator(".resident-home").waitFor();
    assert.equal(await animation.count(),0);
    profileReads=0;
    await page.reload();
    await page.locator(".resident-home").waitFor();
    await page.waitForLoadState("networkidle");
    assert.equal(await animation.count(),0);
    assert.equal(profileReads,1);
    assert.deepEqual(errors,[]);
    console.log("PASS", width,theme,motion);
    await context.close();
  }
} finally {
  await browser.close();
}
