// ==UserScript==
// @name         RCST Assistant · Pilot
// @namespace    rc.cmu.pilot.phase1f
// @version      1.2.1
// @description  Private pilot · local CSV review, manual fill, no submission
// @match        https://www.rcst.or.th/logbook/op/op_new.php
// @match        https://www.rcst.or.th/logbook/op/op_input_c.php
// @updateURL    https://raw.githubusercontent.com/residentsurgcmu/Logbook-SurgeryCMU/rcst-install-lab/rcst-lab/pilot.user.js
// @downloadURL  https://raw.githubusercontent.com/residentsurgcmu/Logbook-SurgeryCMU/rcst-install-lab/rcst-lab/pilot.user.js
// @run-at       document-end
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_getTab
// @grant        GM_saveTab
// @sandbox      DOM
// ==/UserScript==
;(()=>{
'use strict'
const origin='https://www.rcst.or.th', base=origin+'/logbook/op/', second=location.pathname.endsWith('/op_input_c.php'), url=base+(second?'op_input_c.php':'op_new.php')
try{if(window!==top && (top.location.origin!==origin||top.location.pathname!=='/logbook/mainmenu.html'||window.name!=='main'))return}catch{return}
const keys='nbday nbmonth nbyear np_age nageunit ncause ndiagnosis nopgr nostatus nteacher_p1 nother noutcome npatho nopdetail noperation nteacher_p2'.split(' ')
const labels='วัน|เดือน|ปี|อายุ|หน่วยอายุ|สาเหตุ|Diagnosis|กลุ่มหัตถการ|บทบาท|อาจารย์ หน้า 1|สถาบันอื่น|Outcome|Pathology|หัตถการ (Procedure)|Procedure เพิ่มเติม|อาจารย์ หน้า 2'.split('|')
function parse(s){
 let a=[],r=[],v='',q=false,end=false
 const push=()=>{r.push(v);v='';end=false}
 s=s.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n')
 for(let i=0;i<s.length;i++){
 let c=s[i]
 if(q){if(c!=='"')v+=c;else if(s[i+1]==='"'){v+='"';i++}else{q=false;end=true}}
 else if(c===','||c==='\n'){push();if(c==='\n'){a.push(r);r=[]}}
 else if(end)throw Error()
 else if(c==='"'){if(v)throw Error();q=true}
 else v+=c
 }
 if(q||s.includes('\uFFFD'))throw Error()
 if(r.length||v||end){push();a.push(r)}
 if(a[0]?.length!==16||a.shift()?.join('|')!==keys.join('|')||!a.length||a.length>10000||a.some(x=>x.length!==16||!x.some(Boolean)))throw Error()
 return a
}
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
function structure(){
 if(location.href!==url)return null
 const fs=[...document.forms].filter(f=>f.action===origin+'/logbook/op/op_input_c.php'&&f.method==='post')
 if(fs.length!==1)return null
 const f=fs[0],cs=names.map(n=>{const a=[...f.elements].filter(e=>e.name===n);return a.length===1?a[0]:null})
 if(cs.some((e,i)=>!e||e.type!==(i===2?'hidden':[0,3,6,12].includes(i)?'text':'select-one')||e.matches(':disabled')||e.readOnly&&i!==2||i!==2&&!e.getClientRects().length))return null
 if(cs[0].maxLength!==2||cs[3].maxLength!==2||cs[6].maxLength!==250)return null
 return cs
}
function initial(c){
 if(c.type!=='select-one')return c.defaultValue
 const opts=[...c.options]
 return (opts.find(o=>o.defaultSelected)||opts[0])?.value??''
}
function check(c,i,r){
 const v=r[i]
 if(!v&&![10,12].includes(i))return 'CSV ว่าง'
 if(i===2)return year(v)===year(c.value)?'':'ปีไม่ตรงหรืออ่านไม่ได้ · ไม่แก้ปีซ่อน'
 if(i===0&&(!/^\d{1,2}$/.test(v)||+v<1||+v>new Date(year(r[2])-543,+r[1],0).getDate()))return 'วันไม่ถูกต้อง'
 if(i===3&&!/^\d{1,2}$/.test(v))return 'อายุต้องมี 1–2 หลัก'
 if(c.type==='text'){
 if(/[\x00-\x1F\x7F]/.test(v)||v.trim()!==v)return 'ตรวจช่องว่างหรือขึ้นบรรทัด'
 if(c.maxLength>=0&&v.length>c.maxLength)return 'ยาวเกิน '+c.maxLength+' ตัวอักษร'
 }else{
 const a=[...c.options].filter(o=>o.value===v&&!o.matches(':disabled'))
 if(a.length!==1)return i===1?'เดือนนี้ไม่มีให้เลือก':a.length?'รหัสซ้ำ':'ไม่พบตัวเลือก'+(/^\d+$/.test(v)?' #'+v:'')
 if(i===1){
 if(!/^(?:[1-9]|1[0-2])$/.test(v)||norm(a[0].text)!=='January February March April May June July August September October November December'.split(' ')[+v-1])return 'ตรวจเดือน'
 }else if(v&&(!Object.hasOwn(reference[c.name],v)||norm(a[0].text)!==norm(reference[c.name][v])))return 'ชื่อหรือรหัสต่างจากรายการอ้างอิง'
 }
 return ''
}
async function signature(salt,values){
 const data=JSON.stringify([salt,values.map((v,i)=>i===2?year(v):v)])
 return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(data)))).join('.')
}

if(location.href!==url||document.getElementById('rc-pilot-f'))return
const names=keys.slice(0,13);names[9]='nteacher'
const norm=s=>s.normalize('NFC').trim().replace(/\s+/gu,' ')
const year=v=>/^\d{2}$/.test(v)?2500+Number(v):/^\d{4}$/.test(v)?(+v>=2400?+v:+v+543):NaN
const host=document.createElement('div')
host.id='rc-pilot-f'
const root=host.attachShadow({mode:'closed'}),q=id=>root.getElementById(id)
root.innerHTML=`<style>
:host{all:initial;display:block;color-scheme:light;font:15px/1.55 system-ui,sans-serif;color:#163d35}
section{border:1px solid #a4c9bd;border-radius:14px;background:#f6fbf9;max-width:880px;margin:10px auto;padding:15px}
header,nav{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}b{font-size:17px}small{color:#45625c}
button,input,select{font:inherit;max-width:100%;box-sizing:border-box;color:#154e42;background:white;padding:7px 10px;border:1px solid #aac3bd;border-radius:8px}
button{cursor:pointer}button:disabled{opacity:.48;cursor:default}button#fill{color:white;background:#006653}
label{display:block;margin:8px 0}nav{justify-content:flex-start;margin-top:10px}
#msg{font-weight:600;margin-top:10px;color:#8c440b}#msg.ok{color:#04634c}#detail{overflow-wrap:anywhere;margin-top:6px}
[hidden]{display:none!important}</style>
<section><header><b>RCST · Pilot 1.2.1　/　หน้า ${second?2:1}</b><button id="clear">ล้างและปิด</button></header>
<small>ใช้เฉพาะบัญชีและรายการที่ได้รับอนุญาต · ตรวจค่าก่อนกด Next หรือ Confirm เอง</small>
<div id="device" style="overflow-wrap:anywhere;user-select:all"></div><label id="unlock" hidden>เปิดใช้ด้วยไฟล์ Pilot　<input id="permit" type="file" accept=".json"></label>
<label id="choose" hidden>เลือก CSV 16 ช่อง　<input id="csv" type="file" accept=".csv"></label>
<select id="pick" aria-label="เลือกเคส" hidden></select><div id="detail"></div>
<nav><button id="inspect" hidden>ตรวจฟอร์มเปล่า</button><button id="fill" hidden>กรอกเคสนี้</button><button id="verify" hidden>ตรวจซ้ำ</button><button id="undo" hidden>คืนค่าเดิม</button></nav>
<div role="status" id="msg">กำลังตรวจฟอร์ม…</div>
<small>เลือกไฟล์แล้วระบบยังไม่กรอก · ล้างและปิดจะไม่ลบค่าในฟอร์ม RCST</small></section>`
document.body.prepend(host)
const say=(text,ok=false)=>{q('msg').className=ok?'ok':'';q('msg').textContent=text}
const guard=(value,message='ตรวจโครงสร้างฟอร์มไม่ได้')=>{if(!value)throw new Error(message)}
let reference,details,groups,rows=[],selected,applied,ticket,dead=false,busy=false,timer,deadline
const expired='หมดเวลาหรือเปลี่ยนเคส · เริ่มที่หน้า 1 ใหม่'
const get=()=>new Promise(resolve=>GM_getTab(t=>resolve(t?.pilotF)))
const clear=()=>GM_saveTab({})
const digest=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),x=>x.toString(16).padStart(2,'0')).join('')
const decode64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0))
const encode=s=>new TextEncoder().encode(s)
let device,authorization
const invalidPermit='ไฟล์เปิดใช้ไม่ตรงรุ่น หรือไม่ได้ออกให้เครื่องนี้'
function validTime(){
 const c=authorization?.claims
 guard(c&&Date.now()>=c.issued&&Date.now()<c.expires,'สิทธิ์หมดอายุหรือเวลาเครื่องไม่ตรง · ขอไฟล์ใหม่')
}
async function authorize(proof){
 const {claims:c,signature:s}=proof||{}
 guard(c?.scope==='rcst-1g'&&c.device===device&&c.configHash==='034d06d4e86b3c6c01188ebb90cad17f78eeb74e1d8f56f77905b66e40218e73'&&
   Number.isSafeInteger(c.issued)&&Number.isSafeInteger(c.expires)&&
   [86400000,2592000000].includes(c.expires-c.issued)&&typeof s==='string',invalidPermit)
 const key=await crypto.subtle.importKey('spki',decode64('MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAE7XxQalrPdiq2GahmI589LOFN5+CwGRKk1cKGPXnKdSJ84b082qx9/QWpyvuaSrKCFGwTBzgJtRR661bh3PpRcw=='),{name:'ECDSA',namedCurve:'P-256'},false,['verify'])
 guard(await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},key,decode64(s),encode(JSON.stringify(c))),invalidPermit)
 authorization={claims:c,signature:s}
 validTime()
}
function close(){
 dead=true;clearTimeout(timer);clearTimeout(deadline);clear()
 rows=[];selected=applied=ticket=reference=details=groups=null;root.replaceChildren();host.remove()
}
q('clear').onclick=close
window.addEventListener('pagehide',()=>{dead=true;clearTimeout(timer);clearTimeout(deadline);rows=[];selected=applied=ticket=null;root.replaceChildren();host.remove()},{once:true})
function task(fn){return async e=>{
 if(dead||busy||!e.isTrusted)return
 busy=true;q('pick').disabled=true
 try{await fn(e)}catch(err){
 if(!dead){if(!second)clear();say(err instanceof Error&&/[ก-๙]/.test(err.message)?err.message:'หยุดกรอก · ตรวจไฟล์หรือโหลดหน้าใหม่')}
 }finally{busy=false;if(!dead)q('pick').disabled=!!applied}
}}
const conflict=()=>document.getElementById('rc-fill-v10')
function checkPage(){
 guard(!dead&&location.href===url&&!conflict(),'พบตัวกรอกเดิมหรือหน้าเปลี่ยน · ปิดตัวกรอกเดิมแล้วโหลดใหม่')
}
async function roster(secondMenu=false){
 checkPage()
 const sel=document.querySelectorAll('form select[name=nteacher]')
 const found=sel.length===1?await readDropdown(sel[0],secondMenu?staffHashes.other:staffHashes.main):null
 guard(found,'หยุดกรอก · รายชื่อหรือรหัสอาจารย์ไม่ตรงต้นแบบ')
 checkPage()
 return found
}
function inspectOne(){
 checkPage()
 const cs=structure();guard(cs)
 guard(cs.every(c=>c.form===cs[0].form&&c.isConnected))
 guard(!cs[0].form.querySelector('[formaction],[formmethod]'),'ฟอร์มมีปลายทางอื่น กรุณาตรวจสอบ')
 return cs
}
function inspectTwo(){
 checkPage()
 guard(ticket&&Date.now()<ticket.until,expired)
 const fs=[...document.forms].filter(f=>f.method==='post'&&f.action===base+'op_input.php')
 guard(fs.length===1&&!fs[0].querySelector('[formaction],[formmethod]'))
 const all=[...fs[0].elements]
 const one=(name,type)=>{const a=all.filter(e=>e.name===name);guard(a.length===1&&a[0].type===type&&!a[0].matches(':disabled'));return a[0]}
 const hidden=names.map((key,i)=>i===10?'':i===9&&ticket.other?'0':one(key,'hidden').value)
 const cs=[one('nopdetail','select-one'),one('noperation','text')]
 if(ticket.other)cs.push(one('nteacher','select-one'))
 guard(cs.every(c=>!c.readOnly&&c.getClientRects().length)&&cs[1].maxLength===250)
 return {cs,hidden}
}
function validateOne(cs,r){
 const problems=[]
 cs.forEach((c,i)=>{if(check(c,i,r))problems.push(labels[i])})
 guard(!problems.length,'ต้องตรวจ · '+problems.join(' / '))
 guard(Object.hasOwn(groups,r[7])&&groups[r[7]].some(k=>String(k)===r[13])&&Object.hasOwn(details,r[13]),'หัตถการไม่ตรงกลุ่ม')
 guard(r[9]==='0'?/^[1-9]\d*$/.test(r[15]):!r[15]||r[15]===r[9],'รหัสอาจารย์หน้า 2 ไม่ตรง')
 guard(r[14].length<=250&&r[14].trim()===r[14]&&!/[\x00-\x1f\x7f]/.test(r[14]),'ตรวจรายละเอียดเพิ่มเติม')
 guard(!r.some(v=>/TEST ONLY|DO NOT SAVE/i.test(v)),'ไฟล์ตัวอย่าง G2 ใช้ได้เฉพาะ Fill Lab')
}
function fieldsOk(c,v,label){
 const opts=[...c.options].filter(o=>o.value===v&&!o.matches(':disabled'))
 guard(opts.length===1&&label&&norm(opts[0].text)===norm(label),'ตัวเลือกหน้า 2 ไม่ตรงชื่อหรือรหัส')
}
async function prepare(){
 validTime()
 checkPage()
 if(second){
  const staff=ticket?.other?await roster(true):null
  const a=inspectTwo()
  guard(await signature(ticket.salt,a.hidden)===ticket.proof,'ข้อมูลไม่ตรงหน้า 1 · หยุดกรอก')
  const b=inspectTwo()
  guard(JSON.stringify(a.hidden)===JSON.stringify(b.hidden)&&a.cs.every((c,i)=>c===b.cs[i]),expired)
  fieldsOk(b.cs[0],ticket.next[0],ticket.operation)
  if(staff)fieldsOk(b.cs[2],ticket.next[2],staff[ticket.next[2]])
  return [b.cs,ticket.next.slice(0,b.cs.length)]
 }
 guard(selected,'เลือกเคสก่อน')
 reference.nteacher=await roster()
 const cs=inspectOne()
 validateOne(cs,selected)
 return [cs,selected.slice(0,13)]
}
function snapshot(cs){return cs.map(c=>[c.value,c.selectedIndex])}
function same(cs,old){return cs.every((c,i)=>c===old.cs[i]&&c.value===old.after[i][0]&&c.selectedIndex===old.after[i][1])}
function restore(cs,old){cs.forEach((c,i)=>{if(c.type==='select-one')c.selectedIndex=old[i][1];else if(c.type!=='hidden')c.value=old[i][0]})}
async function verify(){
 const [cs,vs]=await prepare()
 guard(applied&&same(cs,applied)&&cs.every((c,i)=>c.type==='hidden'||(c.value===vs[i]&&c.validity.valid)),'ค่าถูกแก้ไข · กรุณาตรวจด้วยตนเอง')
 if(!second){
  const salt=crypto.randomUUID(),until=Math.min(authorization.claims.expires,Date.now()+600000)
  const proof=await signature(salt,vs.map((v,i)=>i===10?'':v))
  guard(!dead&&applied&&same(inspectOne(),applied),'ฟอร์มเปลี่ยน · หยุด')
  validTime()
  const link={authorization,salt,proof,until,next:selected.slice(13),other:selected[9]==='0',operation:details[selected[13]],index:q('pick').selectedIndex}
  GM_saveTab({pilotF:link})
  const saved=await get()
  guard(saved?.salt===salt&&same(inspectOne(),applied),'จำเคสไม่ได้ กรุณาตรวจแท็บ')
  clearTimeout(timer);timer=setTimeout(()=>{if(!dead){clear();say(expired)}},until-Date.now())
 }
 say('ตรง '+cs.length+'/'+cs.length+' ช่อง · ยังไม่ได้ส่ง'+(second?' · ตรวจอีกครั้งก่อน Confirm':' · ไปหน้า 2 ในแท็บเดิมภายใน 10 นาที'),true)
}
q('fill').onclick=task(async()=>{
 guard(!applied)
 const [cs,vs]=await prepare()
 checkPage()
 validTime()
 guard(second||rows[Number(q('pick').value)]===selected,'แถวเปลี่ยน · โปรดเลือกใหม่')
 guard(cs.every(c=>c.value===initial(c)&&(c.type!=='text'||!c.value)),'มีข้อมูลอยู่แล้ว · ไม่เขียนทับ')
 const before=snapshot(cs)
 try{
  cs.forEach((c,i)=>{if(c.type!=='hidden')c.value=vs[i]})
  guard(cs.every((c,i)=>c.type==='hidden'||(c.value===vs[i]&&c.validity.valid)),'กรอกไม่ครบ · คืนค่าเดิมแล้ว')
 }catch(e){restore(cs,before);throw e}
 applied={cs,before,after:snapshot(cs)}
 q('fill').hidden=true;q('pick').disabled=true;q('undo').hidden=q('verify').hidden=false
 await verify()
})
q('undo').onclick=task(async()=>{
 const cs=second?inspectTwo().cs:inspectOne()
 guard(applied&&same(cs,applied)&&cs.every((c,i)=>c.type!=='select-one'||c.options[applied.before[i][1]]?.value===applied.before[i][0]),'ฟอร์มเปลี่ยน · ไม่ทับค่าที่แก้เอง')
 restore(cs,applied.before);applied=null;clear();clearTimeout(timer)
 q('verify').hidden=q('undo').hidden=true;q('pick').disabled=false;q('fill').hidden=false
 say('คืนค่าแล้ว',true)
})
q('verify').onclick=task(verify)
function invalidate(e){
 if(!dead&&applied&&e.target.form===applied.cs[0].form){clear();say('มีการแก้ไข · ตรวจซ้ำก่อนดำเนินการต่อ')}
}
for(const type of ['change','input'])document.addEventListener(type,invalidate,true)
document.addEventListener('reset',()=>{if(!dead&&applied){clear();say('ฟอร์มถูกรีเซ็ต · เริ่มใหม่')}})
q('inspect').onclick=task(async()=>{await roster();inspectOne();say('หน้า 1 โครงสร้างตรง · อาจารย์ 73 ตัวเลือก · ไม่ได้กรอกข้อมูล',true)})
q('permit').onchange=task(async e=>{
 const file=e.target.files[0];e.target.value=''
 if(!file)return
 const invalid='ไฟล์เปิดใช้ไม่ตรงรุ่น'
 guard(file.size<=100000,invalid)
 const bytes=await file.arrayBuffer()
 let fileData
 try{fileData=JSON.parse(new TextDecoder().decode(bytes))}catch{throw Error(invalid)}
 await authorize(fileData)
 const cfg=fileData.config
 guard(await digest(encode(JSON.stringify(cfg)))===fileData.claims.configHash,invalid)
 reference=cfg.reference;details=cfg.details;groups=cfg.groups
 reference.nteacher=await roster();inspectOne()
 validTime()
 q('device').textContent='ใช้ได้ถึง '+new Date(authorization.claims.expires).toLocaleString('th-TH',{timeZone:'Asia/Bangkok'})+' น. (เวลาไทย)'
 q('unlock').hidden=true;q('choose').hidden=false
 say('เปิดใช้ Pilot แล้ว · เลือก CSV เมื่อพร้อม',true)
})
q('csv').onchange=task(async e=>{
 const file=e.target.files[0];e.target.value=''
 if(!file||applied)return
 validTime()
 guard(file.size>0&&file.size<=10000000,'ใช้ไฟล์ CSV ไม่เกิน 10 MB')
 rows=parse(await file.text());checkPage()
 const list=q('pick');list.replaceChildren(new Option('เลือกเคสจาก '+rows.length+' รายการ',''))
 rows.forEach((r,i)=>list.add(new Option('#'+(i+1)+' · '+r.slice(0,3).map(x=>/^\d{1,4}$/.test(x)?x:'?').join('/')+' · '+(reference.nostatus[r[8]]||'ตรวจบทบาท'),String(i))))
 list.hidden=false;q('choose').hidden=true
 say('เลือกแถวเพื่อตรวจ ยังไม่กรอกจนกว่าจะกดปุ่ม')
})
q('pick').onchange=task(async e=>{
 selected=null;clear();q('fill').hidden=true;q('detail').textContent=''
 if(!e.target.value)return say('เลือกเคส')
 const i=Number(e.target.value),r=rows[i]
 guard(rows.findIndex(x=>JSON.stringify(x)===JSON.stringify(r))===i,'แถวซ้ำ · ตรวจสอบก่อนทำต่อ')
 reference.nteacher=await roster()
 validateOne(inspectOne(),r)
 selected=r
 q('detail').textContent=details[r[13]]+' · '+reference.nteacher[r[9]]+(r[9]==='0'?' #'+r[15]:'')
 q('fill').hidden=false;say('ตรวจวันที่ หัตถการ และอาจารย์ก่อนกรอก',true)
})
async function begin(){
 checkPage()
 const storage='rcstInstallV1'
 if(!GM_getValue(storage))GM_setValue(storage,crypto.randomUUID())
 const seed=GM_getValue(storage)
 guard(typeof seed==='string'&&seed.length===36,'บันทึกรหัสติดตั้งไม่ได้')
 device=(await digest(encode(seed))).slice(0,32)
 guard(![].includes(await digest(encode(device))),'ยกเลิกสิทธิ์ติดตั้งนี้แล้ว')
 if(second){
  ticket=await get();clear()
  guard(ticket&&ticket.until<=Date.now()+600000,expired)
  await authorize(ticket.authorization)
  await prepare()
  q('detail').textContent='แถว #'+ticket.index+' · '+ticket.operation
  q('fill').hidden=false;say('ข้อมูลตรงกับหน้า 1 · รอกดกรอก',true)
  timer=setTimeout(()=>{if(!dead){ticket=null;q('fill').hidden=true;say(expired)}},Math.max(1,ticket.until-Date.now()))
 }else{
  clear();await roster();inspectOne()
  q('device').textContent='รหัสติดตั้ง · '+device
  q('unlock').hidden=q('inspect').hidden=false
  say('หน้า 1 โครงสร้างตรง · อาจารย์ 73 ตัวเลือก',true)
 }
 deadline=setTimeout(close,1800000)
}
begin().catch(err=>{if(!dead)say(/[ก-๙]/.test(err.message)?err.message:'ตรวจฟอร์มไม่ได้ · ลองโหลดใหม่')})
})()
