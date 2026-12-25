// ==UserScript==
// @name         RCST Assistant · Installation Lab
// @namespace    rc.cmu.local.install-lab
// @version      11.1.1
// @description  Installation and local staff mapping test only. No RCST access.
// @match        https://raw.githubusercontent.com/residentsurgcmu/Logbook-SurgeryCMU/rcst-install-lab/rcst-lab/check.txt
// @updateURL    https://raw.githubusercontent.com/residentsurgcmu/Logbook-SurgeryCMU/rcst-install-lab/rcst-lab/rcst-lab.user.js
// @downloadURL  https://raw.githubusercontent.com/residentsurgcmu/Logbook-SurgeryCMU/rcst-install-lab/rcst-lab/rcst-lab.user.js
// @run-at       document-end
// @noframes
// @grant        GM_getTab
// @grant        GM_saveTab
// ==/UserScript==
(()=>{
'use strict'
if(top!==self||location.origin+location.pathname!=="https://raw.githubusercontent.com/residentsurgcmu/Logbook-SurgeryCMU/rcst-install-lab/rcst-lab/check.txt"||document.getElementById('rcst-install-lab'))return
const version="11.1.1"
// Lab-only local reference. Read two JSON literals from the approved bytes, never execute the file.
async function readStaffReference(file){
 if(!file || file.size>250000 || file.size<1) throw Error('reference size')
 const bytes=await file.arrayBuffer()
 const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('')
 if(digest!=='5b664fba353c6c60c2796c979b2f5f2e89976e74a26853640eaf48fcdd938f50')throw Error('reference version')
 const lines=new TextDecoder('utf-8',{fatal:true}).decode(bytes).split(/\r?\n/)
 function literal(prefix){
   const found=lines.filter(line=>line.startsWith(prefix))
   if(found.length!==1)throw Error('reference missing')
   return JSON.parse(found[0].slice(prefix.length))
 }
 const main=literal('const reference=').nteacher,other=literal('const catalog=')[2]
 delete main['']
 const normalize=s=>s.normalize('NFC').replace(/\s+/gu,' ').trim()
 function entries(group,size){
   if(Object.keys(group).length!==size)throw Error('reference count')
   return Object.entries(group).map(([id,label])=>{
     if(!/^(0|[1-9]\d*)$/.test(id)||typeof label!=='string'||!normalize(label))throw Error('invalid option')
     const name=normalize(label)
     const repeated=group===other||Object.values(group).filter(v=>normalize(v)===name).length>1
     return {code:Number(id),name,display:repeated?name+' · #'+id:name}
   })
 }
 return {main:entries(main,73),other:entries(other,68)}
}

const host=document.createElement('div')
host.id='rcst-install-lab'
const root=host.attachShadow({mode:'closed'})
root.innerHTML=`<style>
:host{display:block;background:#f0f5f2;color:#193b32;font:16px/1.65 system-ui,sans-serif;padding:4vw;min-height:90vh}article{max-width:640px;margin:auto;background:white;border:1px solid #cfe1d6;border-radius:20px;overflow:hidden}header{background:#174937;color:white;padding:24px}h1{margin:6px 0}section{padding:20px}p{margin:5px 0 12px}small{color:#49665a}input,button{font:inherit;max-width:100%;margin:6px 0}button{background:#e2f1ea;padding:9px 15px;border:none;border-radius:10px;cursor:pointer;color:#164531}output{display:block;font-weight:600;margin:8px 0}
</style><article><header>RESIDENT CORNER　/　TEST ONLY<h1>RCST Assistant</h1><b id="version"></b></header>
<section><b id="tab"></b><p id="next"></p><small>ทดสอบในหน้านี้เท่านั้น ไม่มีการเข้า RCST หรือส่งข้อมูล</small><hr>
<h3>ตรวจชุดรายชื่อในเครื่อง (เลือกทำได้)</h3><p>เลือก RCST-Batch-V11.1.txt จากโฟลเดอร์ optional ใน ZIP เดิมของ G2 ใช้ไฟล์เดิมโดยไม่แก้ไข ไม่ต้องเลือกไฟล์เคส</p>
<input type="file" accept=".txt" aria-label="เลือกไฟล์อ้างอิง"><output role="status"></output>
<button>ล้างผลตรวจ</button></section></article>`
const q=s=>root.querySelector(s)
document.body.replaceChildren(host)
q('#version').textContent='รุ่นที่กำลังทำงาน  '+version
q('#next').textContent=version==='11.1.1'?'ใน Tampermonkey ให้ตรวจหาอัปเดต แล้วโหลดหน้านี้ใหม่ รุ่นเป้าหมายคือ 11.1.2':'กำลังใช้รุ่นเป้าหมาย 11.1.2 ตรวจใน Dashboard ว่ามี Installation Lab เพียงรายการเดียว'
q('#tab').textContent='กำลังตรวจสิทธิ์ชั่วคราวในแท็บ…'
try{
 GM_getTab(t=>{
  t=t||{};const token=crypto.randomUUID()
  t.rcLab=token;GM_saveTab(t)
  GM_getTab(v=>{q('#tab').textContent=v?.rcLab===token?'อ่านและเขียนสถานะชั่วคราวของแท็บได้':'ยังยืนยันสิทธิ์ของแท็บไม่ได้'
   if(v?.rcLab===token){delete v.rcLab;GM_saveTab(v)}})
 })
}catch{q('#tab').textContent='ตรวจสิทธิ์ Tampermonkey อีกครั้ง'}
let ticket=0
const input=q('input'),out=q('output')
input.onchange=async()=>{
 const id=++ticket,file=input.files[0];input.value='';out.textContent=''
 if(!file)return
 try{
  const {main,other}=await readStaffReference(file)
  if(id===ticket)out.textContent='ตรวจไฟล์ผ่าน · ชุดหลัก '+main.length+' ตัวเลือก · Other department '+other.length+' ตัวเลือก · ป้ายแสดงรหัสแยกจากชื่อ '+other.filter(v=>v.display!==v.name).length+' รายการ'
 }catch{if(id===ticket)out.textContent='ไฟล์ไม่ตรงรุ่น กรุณาเลือกต้นฉบับจาก ZIP'}
}
q('button').onclick=()=>{ticket++;input.value='';out.textContent=''}
})()
