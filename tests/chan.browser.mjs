// RC04_CHROME=/path/to/chromium node tests/chan.browser.mjs (Playwright required).
// Uses the local My Space harness, isolated Vite server and synthetic data only.
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { createServer } from "vite";

const root = fileURLToPath(new URL("../", import.meta.url));
const fixture = JSON.parse(await readFile(join(root, "docs/rc04/RC04_backend_fixtures_v2.json")));
const residentId = fixture.cases.find(c => c.n === 29).response.rows[0].resident_id;
const layoutKey = "resident-corner:my-space-layout:v1:" + residentId;
const places = ["อ่างแก้ว", "สวนดอก", "แม่เหียะ", "สนามแดง"];
const samples = [
  [320, 568, "daily"], [390, 844, "achiever"], [844, 390, "board"],
  [768, 1024, "rings"], [1440, 900, "daily"],
];
const cacheDir = await mkdtemp(join(tmpdir(), "chan-check-"));
let server, browser;
try {
  server = await createServer({
    root, cacheDir, configFile: false, envDir: false,
    server: { host: "127.0.0.1", port: 0, hmr: false },
    define: {
      "import.meta.env.VITE_SUPABASE_URL": JSON.stringify("https://fixture.supabase.co"),
      "import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY": JSON.stringify("fixture-only"),
      "import.meta.env.VITE_ALLOWED_STAGING_PROJECT_REF": JSON.stringify("fixture"),
    },
    optimizeDeps: { entries: ["tests/my-space-browser.html"] },
  });
  await server.listen();
  const origin = "http://127.0.0.1:" + server.httpServer.address().port;
  browser = await chromium.launch(process.env.RC04_CHROME
    ? { executablePath: process.env.RC04_CHROME, args: ["--disable-dev-shm-usage"] } : {});
  for (const [width, height, layout] of samples) {
    const mobile = width < 1000;
    const context = await browser.newContext({
      viewport: { width, height }, deviceScaleFactor: mobile ? 2 : 1,
      isMobile: mobile, hasTouch: mobile, locale: "th-TH", timezoneId: "Asia/Bangkok",
      reducedMotion: width === 320 ? "reduce" : "no-preference",
    });
    const page = await context.newPage();
    const errors = [], assets = [];
    page.setDefaultTimeout(8000);
    page.on("pageerror", e => errors.push(e.message));
    page.on("response", response => {
      if (response.status() >= 400) errors.push(response.status() + " " + response.url());
    });
    await context.route("**/*", route => {
      const url = new URL(route.request().url());
      if (url.origin === origin) {
        if (url.pathname.startsWith("/chan/")) assets.push(url.pathname);
        return route.continue();
      }
      if (url.origin === "https://fixture.supabase.co") return route.fulfill({ json: [] });
      errors.push("Unexpected request: " + url.origin);
      return route.abort();
    });

    // Observe actual image draws, including inside an opaque sandboxed frame.
    // Checking only the selected tab would miss a failed or stale canvas load.
    await page.addInitScript(() => {
      if (window === window.top) return;
      const draw = CanvasRenderingContext2D.prototype.drawImage;
      CanvasRenderingContext2D.prototype.drawImage = function (image, ...rest) {
        const result = draw.call(this, image, ...rest);
        if (this.canvas.id === "art" && image instanceof HTMLImageElement) {
          this.canvas.dataset.drawn = document.querySelector('[data-place][aria-pressed="true"]')?.dataset.place;
        }
        return result;
      };
    });
    const trigger = page.getByRole("button", { name: "เปิด CHĀN", exact: true });
    const embed = page.locator('iframe[title="CHĀN"]');
    const frame = embed.contentFrame();
    const inScene = selector => frame.locator(selector);
    const rendered = i => inScene('#art[data-drawn="' + i + '"]').waitFor();
    const open = async () => {
      await page.goto(origin + "/tests/my-space-browser.html?demo");
      await page.evaluate(([key, value]) => localStorage.setItem(key, JSON.stringify({ layout: value })), [layoutKey, layout]);
      const menu = page.locator(".app-menu-button");
      await menu.waitFor({ state: "attached" });
      if (await menu.isVisible()) await menu.click();
      await page.getByRole("button", { name: "My space", exact: true }).click();
      await trigger.waitFor();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      assert.equal(await embed.count(), 0);
      assert.deepEqual(assets, [], "CHĀN must not load before the user opens it");
      await trigger.click();
      await inScene("#pane").waitFor();
    };
    await open();
    assert.equal(assets[0], "/chan/v5/index.html");
    assert.equal(await embed.getAttribute("sandbox"), "allow-scripts");
    assert.equal(await embed.getAttribute("referrerpolicy"), "no-referrer");
    assert.equal((await embed.getAttribute("src")).includes(residentId), false);
    await rendered(0);
    assert.deepEqual(assets.filter(path => path.endsWith(".webp")), ["/chan/v5/ang-kaew.webp"]);
    if (width === 320) assert.equal(await inScene("#still").getAttribute("aria-label"), "เล่นภาพเคลื่อนไหว");
    assert.equal(await inScene("[data-place]").count(), 4);
    for (let i = 0; i < places.length; i++) {
      if (i !== 0) await inScene('[data-place="' + i + '"]').click();
      await rendered(i);
      assert.ok((await inScene("#placeCard").innerText()).includes(places[i]));
      const issues = await inScene("#art").evaluate(async art => {
        await document.fonts.ready;
        const problems = [];
        if (art.width > 1440 || art.height > 1120) problems.push("canvas exceeds mobile budget");
        const buttons = document.querySelectorAll("#back,#still,#immerse,#when,[data-place],#idle,#fog,#taps,#weather");
        for (const button of buttons) {
          const r = button.getBoundingClientRect();
          const center = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          if (r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1 ||
              r.width < 43 || r.height < 43 || !button.contains(center)) problems.push(button.id || button.textContent);
        }
        return problems;
      });
      assert.deepEqual(issues, [], width + "px " + places[i] + " controls must fit and be usable");
      await inScene("#taps").click();
      assert.equal(await inScene("#taps").getAttribute("aria-pressed"), "true");
      await inScene("#pane").click({ position: { x: width / 2, y: height * 0.4 } });
    }
    await inScene("#when").click();
    await inScene('[data-hour="394"]').click();
    await inScene('[data-season="wet"]').click();
    await inScene("#accept").click();
    assert.equal(await inScene("#time").innerText(), "06:34");
    assert.equal(await inScene("#weather").getAttribute("aria-pressed"), "true");
    await inScene("#weather").click();
    assert.equal(await inScene("#weather").getAttribute("aria-pressed"), "false");
    await inScene("#fog").click();
    await page.mouse.move(width * 0.25, height * 0.35);
    await page.mouse.down();
    await page.mouse.move(width * 0.7, height * 0.4, { steps: 5 });
    await page.mouse.up();
    assert.equal(await inScene("#fog").getAttribute("aria-pressed"), "true");
    await inScene("#immerse").click();
    await inScene("#restore").click();
    await inScene("#back").click();
    await embed.waitFor({ state: "detached" });
    await page.waitForFunction(() => document.activeElement?.getAttribute("aria-label") === "เปิด CHĀN" ||
      document.activeElement?.textContent.trim() === "เปิด CHĀN");
    assert.equal(await trigger.evaluate(el => el === document.activeElement), true);
    assert.equal(await page.evaluate(key => JSON.parse(localStorage.getItem(key)).layout, layoutKey), layout);
    assets.length = 0;
    await open();
    await rendered(3);
    await inScene("#back").click();
    await embed.waitFor({ state: "detached" });
    // Another account on the same device starts with the default view.
    // Re-key the previous preference so this resident has no saved scene.
    if (width === 390) {
      await page.evaluate(id => {
        const prefix = "resident-corner:chan-place:v1:";
        localStorage.setItem(prefix + "other", localStorage.getItem(prefix + id));
        localStorage.removeItem(prefix + id);
      }, residentId);
      await trigger.click();
      await rendered(0);
      await inScene("#back").click();
      await embed.waitFor({ state: "detached" });
      assert.equal(await page.evaluate(() => localStorage.getItem("resident-corner:chan-place:v1:other")), "3");

      // A failed asset must leave a way back to the workspace.
      await page.route("**/chan/v5/ang-kaew.webp", route => route.abort());
      await trigger.click();
      await page.getByText("โหลดภาพไม่ได้", { exact: false }).waitFor();
      await page.getByRole("button", { name: "กลับ My Space", exact: true }).click();
      await page.locator(".rc-chan-dialog").waitFor({ state: "detached" });
      assert.equal(await trigger.isVisible(), true);
    }
    assert.deepEqual(errors, []);
    await context.close();
    console.log("PASS CHĀN", width, height, layout, "4 scenes, controls, close and restore");
  }
} finally {
  await browser?.close();
  await server?.close();
  await rm(cacheDir, { recursive: true, force: true });
}
