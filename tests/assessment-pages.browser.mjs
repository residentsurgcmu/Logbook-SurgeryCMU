// Run against local Vite with Playwright installed. Reuses the synthetic My Space workspace.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
const base = process.env.RC_TEST_ORIGIN || "http://127.0.0.1:5178";
const browser = await chromium.launch({ executablePath: process.env.RC04_CHROME, args: ["--no-sandbox"] });
const errors = [];
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.on("pageerror", e => errors.push(e.message));
  page.setDefaultTimeout(5000);
  await page.route("**/*", route => new URL(route.request().url()).origin === base ? route.continue() : route.fulfill({ json: [] }));
  async function open(label, width) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto(base + "/tests/my-space-browser.html");
    if (width <= 900) await page.getByRole("button", {name:"เปิดเมนู", exact:true}).click();
    const sidebar = page.locator(".app-sidebar");
    const destination = sidebar.getByRole("button", {name:label, exact:true});
    if (label === "ผลการประเมินของฉัน") {
      await sidebar.locator('[data-page="myspace"]').click();
      const picker = page.locator(".ms-section-picker select");
      if (await picker.isVisible()) await picker.selectOption("assessment");
      else await page.getByRole("tab", {name:"EPA / PBA",exact:true}).click();
      await page.getByRole("button", {name:"ดูผลประเมินรายครั้ง"}).click();
    } else await destination.click();
    await page.evaluate(() => document.fonts.ready);
    assert.equal(await page.locator("main h1").count(), 1);
  }
  async function fits(selector) {
    assert.ok(await page.locator(selector).evaluate(node =>
      node.scrollWidth <= node.clientWidth + 1 && document.documentElement.scrollWidth <= innerWidth + 1), selector);
  }
  for (const width of [320,390,1280]) {
    await open("ผลการประเมินของฉัน", width);
    await fits(".history-results");
    const rows = page.locator(".history-results tbody tr");
    assert.equal(await rows.count(),5);
    await page.getByRole("searchbox").fill("trauma");
    assert.equal(await rows.count(),1);
    await page.getByRole("button", {name:"ตัวกรอง"}).click();
    assert.equal(await page.locator(".assessment-history select:visible").count(),2);
    await page.getByRole("button", {name:"ล้างตัวกรอง"}).click();
    assert.equal(await rows.count(),5);
    await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
    await fits(".history-results");
    await page.evaluate(() => { document.documentElement.style.fontSize = ""; });
    await rows.first().getByRole("button").click();
    await page.getByRole("button", {name:"กลับไปประวัติ"}).click();
    await page.evaluate(() => window.setMySpaceScenario("empty"));
    await page.locator(".assessment-history .muted-empty").waitFor();
    await open("ส่งแบบประเมิน", width);
    await fits(".assessment-request");
    const choice = page.getByRole("combobox", {name:"แบบประเมิน", exact:true});
    const value = page.locator(".assessment-search-selection").first();
    assert.match(await value.innerText(), /Multiple trauma assessment and management/);
    assert.doesNotMatch(await value.innerText(), /EPA 1/);
    await choice.click();
    await choice.press("Escape");
    assert.match(await choice.inputValue(), /Multiple trauma/);
    await choice.fill("EPA-5");
    await choice.press("Enter");
    assert.match(await value.innerText(), /breast mass/);
    const activity = page.getByLabel("ชื่อกิจกรรม/หัตถการ", { exact:true });
    await activity.fill("Synthetic test");
    await page.locator(".request-qr-heading button").click();
    await page.locator("dialog[open]").waitFor();
    await page.keyboard.press("Escape");
    await page.locator("dialog[open]").waitFor({ state:"hidden" });
    assert.equal(await activity.inputValue(), "Synthetic test");
    assert.match(await choice.inputValue(), /breast mass/);
    await page.evaluate(() => {document.documentElement.style.fontSize="200%";window.setMySpaceScenario("long");});
    await page.getByText(/ตัวอย่างชื่อแบบประเมินที่มีรายละเอียดเพิ่มเติม/).first().waitFor();
    await fits(".assessment-request");
    await fits(".assessment-search-selection");
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
