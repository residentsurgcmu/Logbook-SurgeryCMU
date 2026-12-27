const assert = require("node:assert/strict");
const {start} = require("./support/helpQA.cjs");

async function exercise(role, width) {
  const {p,b,guide,errors,calls} = await start(role,width,812);
  let release;
  try {
    const box=p.locator(".rc-mailbox"), form=box.locator("form");
    const field=form.locator("textarea"), send=form.locator(".primary-button");
    const attempts={create:[],reply:[]};

    const gate=()=>new Promise(resolve=>{release=resolve});
    await p.route("**/rpc/rc_mailbox",async route=>{
      const data=route.request().postDataJSON();
      const list=attempts[data.p_action];
      if(!list)return route.fallback();
      list.push(data);
      if(list.length<3)return route.fulfill({status:504,json:{message:"timeout"}});
      await gate();
      return route.fallback();
    });
    await box.getByText("แจ้งเรื่องใหม่").click();
    await form.locator("select").selectOption("other");
    await form.locator("input").fill("   ");
    await field.fill("A");
    await send.click();
    await box.getByRole("alert").waitFor();
    assert.equal(attempts.create.length,0);
    await form.locator("input").fill("ทดสอบ");
    await guide();
    await p.locator('[data-tour="'+(role==="staff"?"pending":"request")+'"]').click();
    await p.locator(".rc-frame button").dblclick({delay:35});
    assert.match(await p.locator(".rc-practice").innerText(),/ขั้นที่ 2 จาก 4/);
    await p.keyboard.press("Escape");
    assert.equal(await field.inputValue(),"A");
    for (const action of ["create","reply"]) {
      const key=r=>action==="create"?r.p_thread:r.p_data.messageId;
      const list=attempts[action];
      await field.fill("A");
      for(let i=0;i<2;i++){
        await send.click();
        await box.getByRole("alert").waitFor();
        assert.equal(await field.inputValue(),"A");
      }
      assert.equal(list.length,2);
      assert.equal(key(list[0]),key(list[1]));
      await field.fill("B");
      const req=p.waitForRequest(r=>r.url().endsWith("/rpc/rc_mailbox")&&r.postDataJSON().p_action===action);
      await send.dblclick({delay:35});
      await req;
      assert.ok(await field.isDisabled());
      assert.ok(await box.locator(".mb-back").isDisabled());
      const opens=calls.filter(r=>r.p_action==="open").length;
      await p.evaluate(()=>document.dispatchEvent(new Event("visibilitychange")));
      await form.evaluate(el=>el.dispatchEvent(new Event("submit",{bubbles:true,cancelable:true})));
      assert.equal(list.length,3);
      assert.notEqual(key(list[0]),key(list[2]));
      assert.equal(list[2].p_data.body,"B");
      release();
      await box.locator(".mb-chat").waitFor();
      await p.waitForFunction(()=>document.querySelector(".mb-form textarea:enabled")?.value==="");
      assert.equal(calls.filter(r=>r.p_action===action).length,1);
      assert.equal(calls.filter(r=>r.p_action==="open").length,opens+(action==="create"?1:0));
    }
    assert.deepEqual(errors,[]);
    console.log(role,width,"PASS · whitespace, rapid taps, draft, create/reply retry, edited payload, visibility");
  } finally {release?.();await b.close()}
}
(async()=>{for(const [role,width] of [["staff",375],["resident",320]])await exercise(role,width)})().catch(e=>{console.error(e);process.exitCode=1});
