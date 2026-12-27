// Run with RC04_CHROME=/path/to/chromium node tests/help-layout.browser.cjs
const {start,button}=require('./support/helpQA.cjs')
const assert=require('node:assert/strict')
const {mkdirSync}=require('node:fs')
const shots=process.env.RC_SCREENSHOT_DIR
if(shots)mkdirSync(shots,{recursive:true})
let count=0
async function check(p,role,view,long){
 for(const width of [320,375,390,430,844,1440]){
  await p.setViewportSize({width,height:width===844?390:width===320?640:850})
  for(const size of [100,130]){
   const problems=await p.evaluate(async size=>{
    document.documentElement.style.fontSize=size+'%'
    await document.fonts.ready
    let failures=[]
    if(document.documentElement.scrollWidth>innerWidth+1)failures.push('overflow')
    const panel=document.querySelector('.mb-personal')
    if(panel.scrollWidth>panel.clientWidth+1)failures.push('panel')
    for(const badge of panel.querySelectorAll('b[data-state]')){
     const rect=badge.getBoundingClientRect()
     if(rect.height<31||badge.scrollWidth>badge.clientWidth+1||badge.scrollHeight>badge.clientHeight+1)failures.push('clipped '+badge.dataset.state)
     const it=document.createTreeWalker(badge.closest('.mb-row')||panel,NodeFilter.SHOW_TEXT)
     while(it.nextNode()){
      const t=it.currentNode
      if(!t.data.trim()||badge.contains(t)||t.parentElement.closest('option,select,textarea'))continue
      const range=new Range();range.selectNodeContents(t)
      for(const r of range.getClientRects()){
       const dx=Math.max(rect.left,r.left)-Math.min(rect.right,r.right)
       const dy=Math.max(rect.top,r.top)-Math.min(rect.bottom,r.bottom)
       if(dx<3&&dy<3)failures.push([badge.dataset.state,t.data.slice(0,12),dx,dy])
      }
     }
    }
    return failures
   },size)
   assert.deepEqual(problems,[],[role,view,width,size,long,JSON.stringify(problems)].join(' '))
   count++
   if(shots&&!long&&size===100&&[375,1440].includes(width)){
    await p.evaluate(()=>scrollTo(0,0))
    await p.screenshot({path:shots+'/'+role+'-'+view+'-'+width+'.png',fullPage:true})
   }
  }
 }
 await p.evaluate(()=>document.documentElement.style.removeProperty('font-size'))
 await p.setViewportSize({width:375,height:812})
}
async function run(role,long){
 const {b,p,errors}=await start(role,375,812,long)
 try{
  await check(p,role,'list',long)
  for(const state of ['sent','claimed','closed']){
   await p.locator('.mb-row:has([data-state='+state+'])').click()
   await p.locator('.mb-context [data-state='+state+']').waitFor()
   assert.equal(await p.locator('textarea').count(),state==='closed'?0:1)
   assert.equal(await p.locator('.mb-resolved').count(),state==='closed'?1:0)
   await check(p,role,state,long)
   await button(p,'← เรื่องของฉัน').click()
   await p.locator('.mb-row').first().waitFor()
  }
  await button(p,'แจ้งเรื่องใหม่').click()
  await check(p,role,'compose',long)
  assert.deepEqual(errors,[])
  console.log(role,long?'long':'normal',count)
 }finally{await b.close()}
}
;(async()=>{for(const role of ['staff','resident'])for(const long of [false,true])await run(role,long)})().catch(e=>{console.error(e);process.exit(1)})
