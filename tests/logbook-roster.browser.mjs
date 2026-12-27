import {build} from 'vite'
import {createRequire} from 'node:module'
import {readFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
import {resolve} from 'node:path'
const {chromium}=createRequire(import.meta.url)('playwright')
const payload=await readFile(process.env.RC_ROSTER_FILE,'utf8')
const reference=JSON.parse(payload)
const [{output}]=await build({configFile:false,envDir:false,publicDir:false,define:{'process.env.NODE_ENV':'"production"'},plugins:[{
 name:'local-only',enforce:'pre',
 resolveId(id){if(id===resolve('test.jsx'))return id;if(id.endsWith('/supabase'))return 'mock-api'},
 load(id){
 if(id==='mock-api')return `export const supabase={rpc(name,...args){if(name!=='rc_my_logbook_roster'||args.length)throw Error('unexpected request');return {abortSignal:()=>window.getRoster()}}}`
 if(id===resolve('test.jsx'))return `import React from 'react';import {createRoot} from 'react-dom/client';import Assistant from './src/features/residentBook/Assistant.jsx';
 const root=createRoot(document.getElementById('app'));root.render(<React.StrictMode><Assistant accountId="pilot" reveal={()=>{}} bookPause={{current:null}} /></React.StrictMode>)`
 }}],build:{write:false,lib:{entry:'test.jsx',formats:['iife'],name:'Test'}}})
const js=output.find(x=>x.type==='chunk').code
assert.ok(!js.includes(reference.main['695']))
const browser=await chromium.launch({executablePath:process.env.RC04_CHROME,args:['--no-sandbox','--disable-gpu']})
try{
for(const width of [390,1440,320]){
 const p=await browser.newPage({viewport:{width,height:860}})
 const errors=[]
 p.on('pageerror',e=>errors.push(e.message))
 p.setDefaultTimeout(6500)
 let calls=0
 await p.exposeFunction('getRoster',async()=>{
  calls++
  if(calls===1)return {data:null,error:true}
  if(calls===2)return {data:{owner:'other',payload}}
  if(calls===3)return {data:{owner:'pilot',payload:payload+' '}}
  await new Promise(done=>setTimeout(done,250))
  return {data:{owner:'pilot',payload}}
 })
 await p.route('**/*',route=>{
  const path=route.request().url()
  if(path==='http://localhost/')return route.fulfill({contentType:'text/html',body:'<!doctype html><meta charset=utf-8><style>body{margin:0}</style><div id="app"></div><script src="/app.js"></script>'})
  if(path==='http://localhost/app.js')return route.fulfill({contentType:'text/javascript',body:js})
  errors.push('external request');return route.abort()
 })
 await p.goto('http://localhost/')
 const f=p.frameLocator('iframe'),retry=f.locator('#retryStaff'),prepare=f.locator('[data-prepare]')
 await retry.waitFor()
 for(let i=1;i<=3;i++){
  assert.ok(await prepare.isDisabled())
  assert.equal(await f.locator('#home16 input[type=file]').count(),0)
  assert.equal(calls,i)
  await retry.click()
  if(i<3)await retry.waitFor()
 }
 await f.locator('.path').first().click()
 await f.getByText('ประวัติจาก RCST',{exact:true}).waitFor()
 await f.locator('#staffState').getByText(/พร้อมใช้/).waitFor({state:'attached'})
 await f.getByText('ประวัติจาก RCST',{exact:true}).waitFor()
 await f.getByText('‹ Logbook ของฉัน',{exact:true}).click()
 await f.getByText(/รายชื่ออาจารย์พร้อมใช้/).waitFor()
 assert.ok(await prepare.isEnabled())
 assert.ok(await f.locator('#clear15').isHidden())
 assert.ok(await f.locator('body').evaluate(n=>n.scrollWidth<=innerWidth+1))
 await prepare.click()
 const frame=p.frames().find(x=>x!==p.mainFrame())
 const result=await frame.evaluate(()=>{
  settings11()
  const check=v=>{const r={i:v,mentor:v,decision:1};draft13(r).second='4087';const values=values13(r);edits13.delete(v);return [values.length,values[9],values[15]]}
  return {main:faculty11.map(t=>[t.code,t.name]),other:legacy61.map(t=>[t.code,t.name]),codes:[1,2,3,73].map(check),labels:document.querySelectorAll('.pinRow').length,duplicate:name11(faculty11.find(t=>t.code===712).id).includes('#712')}
 })
 assert.deepEqual(result.codes,[[16,'695',''],[16,'286',''],[16,'289',''],[16,'0','4087']])
 assert.equal(result.labels,73);assert.ok(result.duplicate)
 for(const [key,n] of [['main',73],['other',68]]){
  assert.equal(new Set(result[key].map(x=>x[0])).size,n)
  assert.ok(result[key].every(([code,name])=>name===reference[key][code].normalize('NFC').replace(/\s+/gu,' ').trim()))
 }
 // Round-trip an empty encrypted workspace with only a rotation pin, entirely in memory.
 const paused=await frame.evaluate(async()=>{
  modalBox.close();V.open(0);pins11[units11[rot11]]=[695];V.pause()
  document.getElementById('pw15').value='test-only-passphrase'
  let bytes
  const original=HTMLAnchorElement.prototype.click
  const create=URL.createObjectURL
  URL.createObjectURL=blob=>{bytes=blob.arrayBuffer();return create(blob)}
  HTMLAnchorElement.prototype.click=function(){}
  try{await V.save();return Array.from(new Uint8Array(await bytes))}
  finally{HTMLAnchorElement.prototype.click=original;URL.createObjectURL=create}
 })
 assert.ok(paused.length>44)
 await p.reload();await f.getByText(/รายชื่ออาจารย์พร้อมใช้/).waitFor()
 await f.getByText('พักงาน / เปิดต่อ',{exact:true}).click()
 await f.locator('#pw15').fill('test-only-passphrase')
 await f.locator('#file15').setInputFiles({name:'empty.rc15',mimeType:'application/octet-stream',buffer:Buffer.from(paused)})
 await f.getByText('เปิดงานที่เลือก',{exact:true}).click()
 await f.locator('#choice button[value=yes]').click()
 await f.locator('#msg15').getByText(/เปิดงานแล้ว/).waitFor()
 assert.ok(await p.frames().find(x=>x!==p.mainFrame()).evaluate(()=>pins11[units11[rot11]][0]===teacher11(1).code))
 assert.equal(calls,5)
 assert.deepEqual(errors,[])
 console.log(width,'PASS')
 await p.close()
}
}finally{await browser.close()}
