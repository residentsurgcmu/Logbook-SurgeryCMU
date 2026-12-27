const {chromium}=require('playwright')
const {randomUUID}=require('node:crypto')
const path=require("node:path")
const button=(p,name)=>p.getByRole('button',{name,exact:true})
async function start(role='staff',width=375,height=812,long=false){
 const {createServer}=await import('vite')
 const server=await createServer({root:path.resolve(__dirname,'../..'),envDir:false,configFile:false,logLevel:'error',optimizeDeps:{entries:['tests/support/communicationsHarness.jsx']},cacheDir:'node_modules/.vite-help-'+process.pid,server:{host:'127.0.0.1',port:0,hmr:false,watch:null},define:Object.fromEntries(Object.entries({VITE_SUPABASE_URL:'https://aaaaaaaaaaaaaaaaaaaa.supabase.co',VITE_ALLOWED_STAGING_PROJECT_REF:'aaaaaaaaaaaaaaaaaaaa',VITE_SUPABASE_PUBLISHABLE_KEY:'test',VITE_RC_SUPPORT_MAILBOX:'true'}).map(([k,v])=>['import.meta.env.'+k,JSON.stringify(v)]))})
 await server.listen()
 const origin=server.resolvedUrls.local[0].replace(/\/$/,'')
 const b=await chromium.launch({executablePath:process.env.RC04_CHROME,args:['--no-sandbox']})
 b.on("disconnected",()=>server.close())
 const p=await b.newPage({viewport:{width,height},isMobile:width<900,hasTouch:width<900})
 p.setDefaultTimeout(9000)
 const name=long?'ผู้ใช้ทดสอบ'.repeat(10):'ผู้ใช้ทดสอบ'
 const user={role,id:randomUUID(),name,pgy:role==='resident'?2:null},calls=[],errors=[]
 const rows=['sent','claimed','closed'].map((state,i)=>({id:randomUUID(),state,subject:long?'ทดสอบ'+('LONG'.repeat(28)):['เปิดตารางเวรไม่ได้','เปิดใบประเมินรายเดือนบนโทรศัพท์ไม่ได้','เปลี่ยนรหัสผ่านไม่ได้'][i],category:['schedule','assessment','access'][i],updated_at:'2026-12-27T03:00:00Z',assignee_name:i?(long?'เจ้าหน้าที่'.repeat(10):'ทีมการศึกษา'):null}))
 const detail=t=>({...t,senderName:name,assigneeName:t.assignee_name,total:1,messages:[{id:randomUUID(),body:long?'ข้อความ'.repeat(120):'ข้อความทดสอบ',from_sender:true,created_at:t.updated_at}]})
 p.on('pageerror',e=>errors.push(e.message))
 if(process.env.DEBUGHELP){p.on('console',m=>console.log(m.text().slice(0,180)));p.on('response',r=>{if(r.status()>=400)console.log(r.status(),r.url())})}
 await p.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url())
  if(u.origin===origin){
   if(u.pathname==='/')return route.fulfill({contentType:'text/html',body:`<!doctype html><html lang="th"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script>window.__fixtureUser=${JSON.stringify(user)}</script><script type="module" src="/tests/support/communicationsHarness.jsx"></script></html>`})
   if(u.pathname.startsWith('/fixture/'))return route.fulfill({json:u.pathname.endsWith('inbox')?[]:{}})
   return route.continue()
  }
  if(u.hostname!=='aaaaaaaaaaaaaaaaaaaa.supabase.co')return route.abort()
  if(!u.pathname.endsWith('/rc_mailbox'))return route.fulfill({json:[]})
  const data=req.postDataJSON();calls.push(data)
  const {p_action:a,p_data:d,p_thread:id}=data
  if(a==='list')return route.fulfill({json:rows.filter(t=>!d.state||t.state===d.state)})
  if(a==='create')rows.unshift({...d,id,state:'sent'})
  const t=rows.find(r=>r.id===id)
  return route.fulfill({json:t?detail(t):{}})
 })
 await p.goto(origin+'/?mailboxThread='+rows[0].id)
 await p.locator('.mb-context').waitFor().catch(async e=>{console.log(errors,(await p.locator('body').innerText()).slice(-500));throw e})
 await button(p,'← เรื่องของฉัน').click()
 await p.locator('.mb-row').first().waitFor()
 const guide=async()=>{if(p.viewportSize().width<=900)await button(p,'เมนูเพิ่มเติม').click();await button(p,'วิธีใช้งาน').first().click();await p.locator('dialog.rc-help').waitFor()}
 return {p,b,guide,rows,calls,errors,button}
}
module.exports={start,button}
