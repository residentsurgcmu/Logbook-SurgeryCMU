// Local Vite smoke test using the My Space synthetic workspace, with no external requests.
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const { chromium } = createRequire(import.meta.url)("playwright");
const origin = process.env.RC_TEST_ORIGIN || "http://127.0.0.1:5178";
const browser = await chromium.launch({ executablePath: process.env.RC04_CHROME, args: ["--no-sandbox", "--disable-dev-shm-usage"] });
try {
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  page.setDefaultTimeout(8000);
  await page.route("**/*", route => new URL(route.request().url()).origin === origin
    ? route.continue() : route.fulfill({ json: [] }));
  const home = page.locator("main .resident-home");
  const counts = home.locator(".corner-metrics strong");
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto(origin + "/tests/my-space-browser.html");
    await home.waitFor();
    await page.evaluate(() => document.fonts.ready);
    assert.equal(await page.locator("main h1").count(), 1);
    assert.deepEqual(await counts.allTextContents(), ["3", "5"]);
    const cases = await home.getByRole("button", { name: /เคสรับใหม่/ }).boundingBox();
    const metrics = await home.locator(".corner-training").boundingBox();
    assert.ok(metrics.y + metrics.height <= cases.y && cases.y + cases.height < 750);
    await page.evaluate(() => window.setMySpaceScenario("empty"));
    await page.waitForFunction(() => document.querySelector(".corner-metrics strong").textContent === "0");
    assert.deepEqual(await counts.allTextContents(), ["0", "0"]);
    await page.evaluate(() => { window.setMySpaceScenario("long"); document.documentElement.style.fontSize = "200%"; });
    await home.getByRole("heading", { name: /ชื่อสมมติที่ยาวมาก/ }).waitFor();
    assert.ok(await home.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
  }

  for (const [name, target] of [
    [/รอ Staff ประเมิน/, '.submitted-requests button[aria-pressed="true"]'],
    [/ผลประเมินของฉัน/, ".history-results"],
    [/ดูภาพรวม EPA/, ".dashboard-summary"],
    [/เปิด My Space/, ".ms-page"],
  ]) {
    await page.goto(origin + "/tests/my-space-browser.html");
    await home.getByRole("button", { name }).press("Enter");
    await page.locator(target).waitFor();
    if (target.startsWith(".submitted-requests")) {
      await page.getByRole("button", { name: "← กลับหน้าแรก", exact: true }).click();
      await home.waitFor();
    }
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
