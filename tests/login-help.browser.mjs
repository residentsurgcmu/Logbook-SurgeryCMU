// Run against local Vite with fixture environment variables only.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
const browser = await chromium.launch({ executablePath: process.env.RC04_CHROME });
const origin = "http://127.0.0.1:5180";
try {
  const requests = [];
  const page = await browser.newPage();
  await page.route("**/*", route => {
    if (new URL(route.request().url()).origin === origin) return route.continue();
    requests.push(new URL(route.request().url()).hostname);
    return route.abort();
  });
  for (const [theme, width, height] of [
    ["horizon", 390, 844], ["index", 320, 640], ["suture", 768, 1024],
    ["aperture", 360, 800], ["fold", 1366, 768], ["horizon", 1440, 900],
  ]) {
    await page.setViewportSize({width, height});
    await page.goto(origin);
    await page.evaluate(t => localStorage.setItem("rc:appearance:preferred:v1", t), theme);
    await page.reload();
    await page.locator(".lg-" + theme + " .lh-home").waitFor({timeout:10000});
    await page.evaluate(() => document.fonts.ready);
    const dlg = page.locator(".lh-dialog[open]");
    assert.equal(await dlg.count(), 0);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    const motion = page.getByRole("switch", {name: "แอนิเมชันหน้าเข้าสู่ระบบ"});
    assert.equal(await motion.getAttribute("aria-checked"), "true");
    await motion.click();
    await page.reload();
    assert.equal(await motion.getAttribute("aria-checked"), "false");
    await motion.click();
    await page.locator(".resident-role-selector button").nth(1).click();
    await page.locator("input[type=email]").fill("staff@example.invalid");
    await page.locator(".lh-home").click();
    await dlg.getByText("Android", {exact:true}).click();
    assert.match(await dlg.innerText(), /Chrome/);
    assert.equal(await dlg.locator("li .lh-symbol").count(), 2);
    await dlg.getByText("iPhone / iPad").click();
    assert.match(await dlg.innerText(), /Safari/);
    assert.equal(await dlg.locator("li .lh-symbol").count(), 3);
    assert.ok(await dlg.evaluate(d => d.scrollWidth <= d.clientWidth));
    await page.keyboard.press("Escape");
    await page.locator(".lh-account").click();
    assert.match(await dlg.innerText(), /ฝ่ายการศึกษา/);
    await dlg.getByLabel("ปิดคำแนะนำ").click();
    assert.equal(await page.locator("input[type=email]").inputValue(), "staff@example.invalid");
    assert.equal(await page.locator(".resident-role-selector button").nth(1).getAttribute("aria-pressed"), "true");
  }
  await page.emulateMedia({reducedMotion:"reduce"});
  await page.goto(origin+"/?ref=fixture");
  const disabled = page.getByRole("switch");
  assert.ok(await disabled.isDisabled());
  assert.equal(await disabled.getAttribute("aria-checked"), "false");
  await page.locator(".lh-home").click();
  assert.equal(await page.locator(".lh-important a").getAttribute("href"), "/");
  await page.goto(origin+"/forgot-password");
  await page.locator(".lg-reset-copy").waitFor();
  assert.equal(await page.locator(".lh-home").count(),0);
  assert.deepEqual(requests, []);
  console.log("PASS login help across five themes, role and email retained, clean URL, no external requests");
} finally { await browser.close(); }
