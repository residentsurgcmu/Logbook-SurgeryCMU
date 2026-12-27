const assert=require('node:assert/strict')
const {start,button}=require('./support/helpQA.cjs')
const shots=process.env.RC_SCREENSHOT_DIR
if(shots)require('node:fs').mkdirSync(shots,{recursive:true})

async function run(role,width){
 const {p,b,guide,errors}=await start(role,width,width===320?620:850)
 try{
  await button(p,'แจ้งเรื่องใหม่').click()
  const draft=p.locator('.mb-form textarea')
  await draft.fill('ร่างทดสอบ')
  await guide()
  const calls=[]
  p.on('request',r=>{if(r.url().includes('/rpc/')||r.method()==='POST')calls.push(r.method())})
  const dialog=p.locator('dialog.rc-help')
  const ids=role==='staff'?['pending','monthly']:['request']
  assert.deepEqual(await dialog.locator('.rc-tour-link').evaluateAll(nodes=>nodes.map(n=>n.dataset.tour)),ids)
  const search=dialog.locator('input[type=search]')
  await search.fill('zzzz404')
  await button(dialog,'ดูทุกหัวข้อ').click()
  assert.equal(await search.inputValue(),'')
  assert.ok(await dialog.locator('.rc-help-topic').count()>0)
  await button(dialog,'กลับไปที่โหมดฝึก').click()
  for(const id of ids){
   const trigger=dialog.locator('[data-tour="'+id+'"]')
   await trigger.click()
   const panel=dialog.locator('.rc-practice')
   const n=id==='monthly'?8:4
   for(let i=1;i<=n;i++){
    await panel.getByText('ขั้นที่ '+i+' จาก '+n,{exact:true}).waitFor()
    const next=panel.locator('.rc-frame button')
    if(id==='monthly'&&i===2)assert.equal(await next.innerText(),'ไปหมวด 5 · Logbook')
    if(id==='monthly'&&i===4)assert.equal(await next.innerText(),'กลับไปประเมินหมวด 5')
    assert.ok(await panel.evaluate(e=>e.scrollWidth<=e.clientWidth+1))
    if(shots&&width===375&&(i===2||id==='monthly'&&i===4))
     await p.screenshot({path:shots+'/'+role+'-'+id+'-'+i+'.png'})
    await next.click()
   }
   await panel.getByText('ฝึกครบแล้ว').waitFor()
   await button(panel,'ฝึกอีกครั้ง').click()
   await panel.getByText('ขั้นที่ 1 จาก '+n,{exact:true}).waitFor()
   await button(panel,'กลับไปเลือกหัวข้อ').click()
   assert.ok(await trigger.evaluate(e=>e===document.activeElement))
  }
  await p.keyboard.press('Escape')
  assert.equal(await draft.inputValue(),'ร่างทดสอบ')
  assert.deepEqual(calls,[])
  assert.deepEqual(errors,[])
  console.log(role,width,ids,'PASS')
 }finally{await b.close()}
}
;(async()=>{for(const width of [375,320,1440])for(const role of ['staff','resident'])await run(role,width)})().catch(e=>{console.error(e);process.exit(1)})
