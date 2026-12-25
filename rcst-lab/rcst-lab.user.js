// ==UserScript==
// @name         RCST Assistant · Installation Lab
// @namespace    rc.cmu.local.install-lab
// @version      11.1.4
// @description  Version check only. No file access. No RCST access.
// @match        https://example.com/?rcst-install-lab=1
// @updateURL    https://raw.githubusercontent.com/residentsurgcmu/Logbook-SurgeryCMU/rcst-install-lab/rcst-lab/rcst-lab.user.js
// @downloadURL  https://raw.githubusercontent.com/residentsurgcmu/Logbook-SurgeryCMU/rcst-install-lab/rcst-lab/rcst-lab.user.js
// @run-at       document-end
// @noframes
// @grant        GM_getTab
// @grant        GM_saveTab
// ==/UserScript==
(()=>{
'use strict'
if(top!==self||location.origin+location.pathname+location.search!=="https://example.com/?rcst-install-lab=1"||document.getElementById('rcst-install-lab'))return
const version="11.1.4"

const host=document.createElement('div')
host.id='rcst-install-lab'
const root=host.attachShadow({mode:'closed'})
root.innerHTML=`<style>
:host{display:block;background:#f0f5f2;color:#193b32;font:16px/1.65 system-ui,sans-serif;padding:4vw;min-height:90vh}article{max-width:640px;margin:auto;background:white;border:1px solid #cfe1d6;border-radius:20px;overflow:hidden}header{background:#174937;color:white;padding:24px}h1{margin:6px 0}section{padding:20px}p{margin:5px 0 12px}small{color:#49665a}input,button{font:inherit;max-width:100%;margin:6px 0}button{background:#e2f1ea;padding:9px 15px;border:none;border-radius:10px;cursor:pointer;color:#164531}output{display:block;font-weight:600;margin:8px 0}
</style><article><header>RESIDENT CORNER　/　TEST ONLY<h1>RCST Assistant</h1><b id="version"></b></header>
<section><b id="tab"></b><p id="next"></p><small>ทดสอบในหน้านี้เท่านั้น ไม่มีการเข้า RCST หรือส่งข้อมูล</small><hr>
</article>`
const q=s=>root.querySelector(s)
document.body.prepend(host)
q('#version').textContent='รุ่นที่กำลังทำงาน  '+version
q('#next').textContent=version==='11.1.3'?'ใน Tampermonkey ให้ตรวจหาอัปเดต แล้วโหลดหน้านี้ใหม่ รุ่นเป้าหมายคือ 11.1.4':'กำลังใช้รุ่นเป้าหมาย 11.1.4 ตรวจใน Dashboard ว่ามี Installation Lab เพียงรายการเดียว'
q('#tab').textContent='กำลังตรวจสิทธิ์ชั่วคราวในแท็บ…'
try{
 GM_getTab(t=>{
  t=t||{};const token=crypto.randomUUID()
  t.rcLab=token;GM_saveTab(t)
  GM_getTab(v=>{q('#tab').textContent=v?.rcLab===token?'อ่านและเขียนสถานะชั่วคราวของแท็บได้':'ยังยืนยันสิทธิ์ของแท็บไม่ได้'
   if(v?.rcLab===token){delete v.rcLab;GM_saveTab(v)}})
 })
}catch{q('#tab').textContent='ตรวจสิทธิ์ Tampermonkey อีกครั้ง'}
})()
