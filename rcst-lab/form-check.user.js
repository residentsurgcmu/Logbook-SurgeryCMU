// ==UserScript==
// @name         RCST Assistant · Form Check
// @namespace    rc.cmu.local.form-check
// @version      1.0.0
// @match        https://www.rcst.or.th/logbook/op/op_new.php
// @match        https://www.rcst.or.th/logbook/op/op_input_c.php
// @updateURL    https://raw.githubusercontent.com/residentsurgcmu/Logbook-SurgeryCMU/rcst-install-lab/rcst-lab/form-check.user.js
// @downloadURL  https://raw.githubusercontent.com/residentsurgcmu/Logbook-SurgeryCMU/rcst-install-lab/rcst-lab/form-check.user.js
// @description  Read-only · inspect form structure and teacher options only, no case data.
// @run-at       document-end
// @grant        none
// ==/UserScript==
;(async()=>{
'use strict'
const origin='https://www.rcst.or.th', base=origin+'/logbook/op/', second=location.pathname.endsWith('/op_input_c.php'), url=base+(second?'op_input_c.php':'op_new.php')
try{if(window!==top && (top.location.origin!==origin||top.location.pathname!=='/logbook/mainmenu.html'||window.name!=='main'))return}catch{return}

if(location.href!==url||document.getElementById('rcst-form-check'))return
const keys='nbday nbmonth nbyear np_age nageunit ncause ndiagnosis nopgr nostatus nteacher_p1 nother noutcome npatho nopdetail noperation nteacher_p2'.split(' ')

const staffHashes={"main":"63eb8fb71d778e522ce86a313a9a44bca868fe2523a38fdbab0466aa73e11173","other":"d78e89130fd05e93d4d0b856e0a94039dbb53e1836a0b3011029f2f5ef6ee624"}

async function readDropdown(select,expected){
 if(!select||select.type!=='select-one')return null
 const values=Object.create(null)
 for(const item of select.options){
  if(item.value==='')continue
  if(!/^\d+$/.test(item.value)||Object.hasOwn(values,item.value))return null
  values[item.value]=item.text.normalize('NFC').replace(/\s+/gu,' ').trim()
 }
 const bytes=new TextEncoder().encode(JSON.stringify(values))
 const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('')
 return digest===expected?values:null
}

const names=keys.slice(0,13);names[9]='nteacher'

function structure(){
 if(location.href!==url)return null
 const fs=[...document.forms].filter(f=>f.action===origin+'/logbook/op/op_input_c.php'&&f.method==='post')
 if(fs.length!==1)return null
 const f=fs[0],cs=names.map(n=>{const a=[...f.elements].filter(e=>e.name===n);return a.length===1?a[0]:null})
 if(cs.some((e,i)=>!e||e.type!==(i===2?'hidden':[0,3,6,12].includes(i)?'text':'select-one')||e.matches(':disabled')||e.readOnly&&i!==2||i!==2&&!e.getClientRects().length))return null
 if(cs[0].maxLength!==2||cs[3].maxLength!==2||cs[6].maxLength!==250)return null
 return cs
}

const forms=[...document.forms].filter(f=>f.method==='post'&&f.action===base+(second?'op_input.php':'op_input_c.php'))
const f=forms.length===1?forms[0]:null
const controls=[...(f?.elements||[])]
const one=(name,type)=>controls.filter(e=>e.name===name&&e.type===type).length===1
const menus=document.querySelectorAll('form select[name=nteacher]')
const carried=second&&!menus.length&&one('nteacher','hidden')
const map=menus.length===1?await readDropdown(menus[0],second?staffHashes.other:staffHashes.main).catch(()=>null):null
const ok=second?!!f&&one('nopdetail','select-one')&&one('noperation','text')&&controls.find(e=>e.name==='noperation'&&e.type==='text').maxLength===250&&names.every((n,i)=>i===10||(i===9&&!carried?one(n,'select-one'):one(n,'hidden')))&&controls.filter(e=>e.name==='nteacher').length===1:!!structure()
const host=document.createElement('div')
host.id='rcst-form-check'
const root=host.attachShadow({mode:'open'})
const box=document.createElement('section')
box.style.cssText='font:16px/1.65 system-ui;color:#193a33;background:#f5faf8;border:2px solid '+(ok&&(map||carried)?'#107668':'#b47b19')+';padding:14px;border-radius:12px;margin:10px auto;max-width:760px'
const lines=['RCST · ตรวจฟอร์ม 1C  |  อ่านอย่างเดียว', 'หน้า '+(second?'2':'1')+' · โครงสร้าง'+(ok?'ตรงต้นแบบ':'ต้องตรวจ'),carried?'รับรหัสจากหน้าแรก · ไม่มีรายชื่อชุดที่สองให้ตรวจ':(second?'Other department':'อาจารย์ชุดหลัก')+' · '+(map?'ตรง '+Object.keys(map).length+' ตัวเลือก':'ต้องตรวจ · พบ '+(menus.length===1?[...menus[0].options].filter(o=>o.value!=='').length:0)+' ตัวเลือก'), 'ไม่อ่านค่าเคส ไม่กรอก และไม่ส่งแบบฟอร์ม']
for(const [i,s] of lines.entries()){const p=document.createElement(i?'div':'strong');p.textContent=s;box.append(p)}
const close=document.createElement('button');close.type='button';close.textContent='ปิดแผง';close.onclick=()=>host.remove();box.append(close);root.append(box);document.body.prepend(host)
})()
