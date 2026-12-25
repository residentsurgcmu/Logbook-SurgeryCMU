// Synthetic Vite harness. Intercept all non-local calls and never submit a signature.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
const origin = process.env.RC_TEST_ORIGIN || "http://127.0.0.1:5178";
assert.equal(new URL(origin).hostname, "127.0.0.1");
const browser = await chromium.launch({ executablePath: process.env.RC04_CHROME, args: ["--no-sandbox"] });
try {
  for (const width of [390, 1440]) {
    const page = await browser.newPage({ viewport: {width, height: 844}, reducedMotion: "reduce" });
    page.setDefaultTimeout(8000);
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.route("**/*", route => {
      const url = new URL(route.request().url());
      if (url.origin === origin) return route.continue();
      if (url.pathname.endsWith("/rc_monthly_workspace")) {
        return route.fulfill({json:{rounds:[1,2].map(id => ({
          id, month:"2026-12-01", unit:"UGI", name:"Test " + id,
          stage:"collect", signed:0, accepted:0, required:1, rev:1,
        }))}});
      }
      return route.fulfill({json:[]});
    });
    await page.goto(origin + "/tests/my-space-browser.html?demo&role=staff");
    async function visit(id) {
      if (width < 900) await page.locator(".app-menu-button").click();
      await page.locator('[data-page="' + id + '"]').click();
    }
    await visit("monthly");
    const rounds = page.locator(".rc-monthly article");
    for (const i of [0,1]) {
      const round = rounds.nth(i);
      await round.getByText("เริ่มประเมิน").click();
      await round.locator(".msheet-body:not([hidden]) .msheet-choice").nth(3).click();
      if(i===0) await page.getByText("‹ กลับรายชื่อ").click();
    }
    const checked = page.locator(".rc-monthly input:checked");
    assert.equal(await checked.count(),1);
    assert.equal(await page.locator(".rc-unsaved").count(),2);
    await visit("home");
    await page.getByRole("button",{name:"ประเมินต่อ",exact:true}).click();
    assert.equal(await checked.count(),1);
    assert.equal(await page.locator(".rc-unsaved").count(),2);
    await page.locator(".corner-bell").click();
    await page.getByRole("button",{name:"ออกและทิ้งร่าง",exact:true}).click();
    await page.locator(".corner-bell[aria-current=page]").waitFor();
    if (width < 900) await page.locator(".app-menu-button").click();
    await page.locator(".rc-group-toggle").filter({hasText:"การประเมิน"}).click();
    await page.locator('[data-page="monthly"]').click();
    await rounds.first().waitFor();
    assert.equal(await checked.count(),0);
    await visit("home");
    await page.locator(".corner-training").waitFor();
    assert.deepEqual(errors,[]);
    await page.close();
    console.log("PASS monthly draft", width);
  }
} finally { await browser.close(); }
