import assert from "node:assert/strict";
import { createRequire } from "node:module";

const { chromium } = createRequire(import.meta.url)("playwright");
const origin = process.env.RC_TEST_ORIGIN || "http://127.0.0.1:5184";
const button = (root, name) => root.getByRole("button", { name, exact: true });

function fixtureCases(firstDay, lastDay) {
  const longText = "Synthetic conference entry for checking line wrapping in the projected table. ";
  return Array.from({ length: 13 }, (_, i) => {
    const id = String(i + 1).padStart(2, "0");
    const long = i >= 5 && i < 10;
    return {
      id: `sample-${id}`, case_code: `SIM-${id}`, admit_date: i < 8 ? firstDay : lastDay,
      diagnosis: `Sample ${id}` + (long ? " " + longText.repeat(2) : ""),
      operation: long ? longText.repeat(2) : "Sample procedure",
      treatment_type: "operative", unit_name: "Upper GI", age_years: 40, sex: "male",
      resident_case_media: [],
    };
  });
}

async function serveFixtures(route) {
  const url = new URL(route.request().url());
  if (url.origin === origin) return route.continue();
  if (url.pathname.endsWith("/resident_admission_cases")) {
    const dates = url.searchParams.getAll("admit_date");
    const day = (prefix) => dates.find(value => value.startsWith(prefix)).slice(4);
    return route.fulfill({ json: fixtureCases(day("gte."), day("lte.")) });
  }
  return route.fulfill({ json: url.pathname.endsWith("/resident_conference_sessions") ? null : [] });
}

async function geometry(dialog) {
  return dialog.evaluate(el => {
    const box = selector => el.querySelector(selector).getBoundingClientRect();
    const pane = el.querySelector(".conf-projector-table");
    return {
      height: innerHeight, outerY: scrollY, dialogTop: el.scrollTop,
      dialogExtra: el.scrollHeight - el.clientHeight, dialogWidthExtra: el.scrollWidth - el.clientWidth,
      headerTop: box(":scope > header").top, headerBottom: box(":scope > header").bottom,
      footerTop: box(":scope > footer").top, footerBottom: box(":scope > footer").bottom,
      paneTop: pane.getBoundingClientRect().top, paneBottom: pane.getBoundingClientRect().bottom,
      paneScroll: pane.scrollTop, paneExtra: pane.scrollHeight - pane.clientHeight,
      columnTop: box("th").top,
    };
  });
}

function assertStationary(g, outerY) {
  assert.equal(g.outerY, outerY, "background page stayed in place");
  assert.equal(g.dialogTop, 0);
  assert.ok(g.dialogExtra <= 1 && g.dialogWidthExtra <= 1, "dialog fits viewport");
  assert.ok(g.headerTop >= 0 && Math.abs(g.headerBottom - g.paneTop) <= 1);
  assert.ok(Math.abs(g.footerTop - g.paneBottom) <= 1 && Math.abs(g.footerBottom - g.height) <= 1);
  assert.ok(Math.abs(g.columnTop - g.paneTop) <= 1, "column headings stay at the top of the table");
}

async function checkProjector(browser, width, height) {
  const page = await browser.newPage({ viewport: { width, height }, hasTouch: width <= 480 });
  const errors = [];
  page.on("pageerror", err => errors.push(err.message));
  page.setDefaultTimeout(15000);
  try {
    await page.route("**/*", serveFixtures);
    await page.goto(origin + "/tests/my-space-browser.html");
    const menu = button(page, "เปิดเมนู");
    if (await menu.isVisible()) await menu.click();
    await button(page.locator(".app-sidebar"), "ประชุมวันศุกร์").click();
    const launch = button(page, "เริ่มฉาย");
    await launch.scrollIntoViewIfNeeded();
    const outerY = await page.evaluate(() => scrollY);
    await launch.click();
    const dialog = page.getByRole("dialog", { name: "Friday Conference", exact: true });
    const pane = dialog.getByRole("region", { name: "ตารางเคสที่ฉาย" });
    const selected = pane.locator('tr[aria-current="true"] b');
    await selected.waitFor();
    assert.equal(await selected.textContent(), "1");
    const first = await geometry(dialog);
    assertStationary(first, outerY);

    if (width >= 1200) {
      assert.ok(first.paneExtra <= 1, "short cases fit without scrolling");
      await pane.locator("tbody tr").first().hover();
      await page.mouse.wheel(0, 100);
      await page.waitForFunction(() => document.querySelector('.conf-projector-table [aria-current] b').textContent === "2");
    }

    const options = button(dialog, "ตัวเลือกการฉาย");
    const prev = button(dialog, "หน้าก่อน"), next = button(dialog, "หน้าถัดไป");
    assert.equal(await options.getAttribute("aria-expanded"), "false");
    const anchor = await options.boundingBox();
    await options.click();
    const tray = dialog.locator(".conf-stage-optiontray");
    const trayBox = await tray.boundingBox(), triggerBox = await options.boundingBox();
    assert.ok(Math.abs(anchor.x - triggerBox.x) < 1, `trigger stays anchored at ${anchor.x}, got ${triggerBox.x} (tray ${trayBox.x}, width ${trayBox.width})`);
    assert.ok(trayBox.x >= 0 && trayBox.x + trayBox.width <= triggerBox.x);
    assert.ok(Math.abs(trayBox.y + trayBox.height / 2 - triggerBox.y - triggerBox.height / 2) < 1);
    for (const control of await tray.getByRole("button").all()) {
      const box = await control.boundingBox();
      assert.ok(box.width >= 40 && box.height >= 40 && Math.abs(box.width - box.height) <= 1);
    }
    assert.deepEqual(await tray.getByRole("group", { name: "เคสต่อหน้า" }).getByRole("button").allTextContents(), ["3", "5"]);
    assert.equal(await prev.isDisabled(), true);
    assert.equal(await next.textContent(), "");
    await next.click();
    assert.equal(await selected.textContent(), "6");
    const long = await geometry(dialog);
    assert.ok(long.paneExtra > 50, "long synthetic rows overflow the table");
    assertStationary(long, outerY);
    await pane.locator("tbody tr").first().locator("td").first().hover({ position: { x: 7, y: 8 } });
    await page.mouse.wheel(0, 260);
    await page.waitForFunction(() => document.querySelector(".conf-projector-table").scrollTop > 50);
    const scrolled = await geometry(dialog);
    assertStationary(scrolled, outerY);
    assert.equal(scrolled.headerTop, first.headerTop);
    assert.equal(scrolled.footerBottom, first.footerBottom);
    assert.equal(await selected.textContent(), "6");
    if (width === 390) {
      await pane.evaluate(el => { el.scrollTop = 0; });
      const session = await page.context().newCDPSession(page);
      const y = Math.floor((long.paneTop + long.paneBottom) / 2);
      for (const [type, offset] of [["touchStart", 0], ["touchMove", 35], ["touchMove", 100], ["touchEnd", 100]]) {
        await session.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x: 180, y: y - offset }] });
      }
      await session.detach();
      await page.waitForFunction(() => document.querySelector(".conf-projector-table").scrollTop > 10);
      assertStationary(await geometry(dialog), outerY);
    }
    await pane.evaluate(el => { el.scrollTop = el.scrollHeight; });
    await page.mouse.wheel(0, 400);
    await dialog.locator(":scope > header").hover();
    await page.mouse.wheel(0, 360);
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    assertStationary(await geometry(dialog), outerY);
    assert.equal(await selected.textContent(), "6");

    await next.click();
    assert.equal(await next.isDisabled(), true);
    assert.equal(await selected.textContent(), "11");
    await prev.click();
    assert.equal(await selected.textContent(), "6");
    await button(tray, "3 เคส").click();
    assert.equal(await pane.locator("tbody tr").count(), 3);
    assert.equal(await selected.textContent(), "6");
    await button(tray, "5 เคส").click();
    assert.equal(await pane.locator("tbody tr").count(), 5);

    if (width === 1366) {
      await button(tray, "เต็มจอ").click();
      await page.waitForFunction(() => !!document.fullscreenElement);
      assertStationary(await geometry(dialog), outerY);
      await button(tray, "ออกเต็มจอ").click();
      await page.waitForFunction(() => !document.fullscreenElement);
      assertStationary(await geometry(dialog), outerY);
    }

    await page.keyboard.press("Escape");
    assert.equal(await options.getAttribute("aria-expanded"), "false");
    assert.ok(await options.evaluate(el => el === document.activeElement));
    await page.keyboard.press("ArrowDown");
    assert.equal(await selected.textContent(), "7");
    await button(dialog, "เปิด Deck").click();
    await dialog.getByRole("region", { name: "รายละเอียดเคสที่ฉาย" }).waitFor();
    if (width <= 600) await options.click();
    await button(dialog, "กลับตาราง").click();
    assert.equal(await selected.textContent(), "7");
    if (width <= 600) {
      assert.ok(await options.evaluate(el => el === document.activeElement), "focus returns to the visible controls");
    }
    assertStationary(await geometry(dialog), outerY);
    const rowPosition = await pane.locator("tr[aria-current]").boundingBox();
    const headings = await pane.locator("th").first().boundingBox();
    assert.ok(rowPosition.y >= headings.y + headings.height - 1, "selected case is readable after returning from Deck");
    await button(dialog, "ออกจากโหมดฉาย").click();
    assert.equal(await dialog.count(), 0);
    assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).overflowY === "hidden"), false);
    assert.deepEqual(errors, []);
    console.log(`PASS projector ${width}×${height}`);
  } finally {
    await page.close();
  }
}

const browser = await chromium.launch({ headless: true, executablePath: process.env.RC04_CHROME, args: ["--no-sandbox", "--disable-dev-shm-usage"] });
try {
  for (const [width, height] of [[1366, 700], [2048, 1000], [844, 390], [390, 844], [320, 640]]) {
    await checkProjector(browser, width, height);
  }
} finally {
  await browser.close();
}
