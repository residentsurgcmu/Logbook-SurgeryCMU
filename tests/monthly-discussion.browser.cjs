// Run with node tests/monthly-discussion.browser.cjs. helpQA serves a local
// synthetic workspace and intercepts every request to an external origin.
const assert = require("node:assert/strict");
const { start, button } = require("./support/helpQA.cjs");

async function exercise(width, stage) {
  const { p, b, errors } = await start("staff", width, 812);
  const attempts = [], messages = [];
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  try {
    const round = {
      id: "discussion-fixture", name: "QA staff round", unit: "UGI",
      month: "2026-12-01", stage, rev: 1, accepted: 0, signed: 1, required: 2, messages,
    };
    await p.route("**/rpc/rc_monthly_workspace", route =>
      route.fulfill({ json: { rounds: [round] } }));
    await p.route("**/rpc/rc_monthly_record", async route => {
      const payload = route.request().postDataJSON();
      attempts.push(payload);
      if (attempts.length === 1) {
        return route.fulfill({ status: 504, json: { message: "Synthetic timeout" } });
      }
      await pending;
      messages.push({ id: String(messages.length + 1), name: "QA", message: payload.p_data.message });
      return route.fulfill({ json: {} });
    });

    const monthly = p.locator(".rc-monthly");
    const comment = monthly.locator('textarea[name="message"]');
    const send = button(p, "ส่งความเห็น");
    const dialog = p.getByRole("alertdialog");
    async function visitDiscussion() {
      if (width < 900) await button(p, "เมนูเพิ่มเติม").click();
      const link = p.locator('[data-page="monthly"]');
      if (!await link.isVisible()) await button(p, "การประเมิน").first().click();
      await link.click();
      await monthly.locator("summary").filter({ hasText: "หารือภายในหน่วย" }).click();
    }
    const leave = () => width < 900
      ? p.getByRole("button", { name: /คิว OR ·/ }).click()
      : button(p, "หน้าแรก").first().click();

    await visitDiscussion();
    await comment.fill("Draft to discard");
    await leave();
    await dialog.locator(".secondary-button").click();
    assert.equal(await comment.inputValue(), "Draft to discard");
    await leave();
    await dialog.locator(".danger-button").click();
    await monthly.waitFor({ state: "detached" });
    await visitDiscussion();
    assert.equal(await comment.inputValue(), "");
    assert.equal(attempts.length, 0);

    const message = "Synthetic discussion retry";
    await comment.fill("   ");
    assert.ok(await send.isDisabled());
    await comment.fill(message);
    await send.click();
    await monthly.getByRole("alert").first().waitFor();
    assert.equal(attempts.length, 1);
    assert.equal(await comment.inputValue(), message);
    await leave();
    await dialog.locator(".secondary-button").click();
    assert.equal(await comment.inputValue(), message);

    await comment.fill(message + "  ");
    const retry = p.waitForRequest(req => req.url().endsWith("/rpc/rc_monthly_record"));
    await send.dblclick();
    await retry;
    assert.ok(await comment.isDisabled());
    release();
    await monthly.locator("details p").filter({ hasText: message }).waitFor();
    assert.equal(await comment.inputValue(), "");
    assert.ok(await send.isDisabled());
    await leave();
    await monthly.waitFor({ state: "detached" });
    assert.equal(attempts.length, 2);
    assert.match(attempts[0].p_data.attempt, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
    assert.equal(attempts[1].p_data.attempt, attempts[0].p_data.attempt);
    for (const payload of attempts) {
      assert.equal(payload.p_action, "discuss");
      assert.equal(payload.p_round, round.id);
      assert.equal(payload.p_data.message, message);
      assert.equal(payload.p_data.revision, round.rev);
    }
    assert.equal(messages.length, 1);
    assert.deepEqual(errors, []);
    console.log("PASS monthly discussion", width, stage);
  } finally {
    release();
    await b.close();
  }
}

(async () => {
  await exercise(375, "review");
  await exercise(1366, "sign");
})().catch(error => { console.error(error); process.exitCode = 1; });
