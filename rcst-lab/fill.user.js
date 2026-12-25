// ==UserScript==
// @name         RCST Assistant · Fill Lab
// @namespace    rc.cmu.local.fill-lab
// @version      1.0.1
// @match        https://example.com/?rcst-fill-lab=1
// @updateURL    https://raw.githubusercontent.com/residentsurgcmu/Logbook-SurgeryCMU/rcst-install-lab/rcst-lab/fill.user.js
// @downloadURL  https://raw.githubusercontent.com/residentsurgcmu/Logbook-SurgeryCMU/rcst-install-lab/rcst-lab/fill.user.js
// @description  Two fixed G2 examples only. No RCST access, uploads or submission.
// @grant        GM_getTab
// @grant        GM_saveTab
// @run-at       document-end
// @noframes
// @sandbox      DOM
// ==/UserScript==
;(()=>{
'use strict'
if(self!==top||location.origin+location.pathname+location.search!=='https://example.com/?rcst-fill-lab=1'||document.getElementById('rcst-fill-lab'))return
const version="1.0.1", cases=[["1","10","69","45","1","1","TEST ONLY - DO NOT SAVE","9","2","1","","1","","67","",""],["2","10","69","45","1","1","TEST ONLY - DO NOT SAVE","9","1","0","","2","","68","","2"]]
const shell=document.createElement('div');shell.id='rcst-fill-lab'
const view=shell.attachShadow({mode:'open'})
view.innerHTML=`<style>
:host{display:block;color-scheme:light;font:16px/1.5 system-ui;color:#153c35;position:fixed;inset:0;z-index:2147483647;background:#eff5f2;overflow:auto;text-align:left}
main{max-width:960px;margin:auto;padding:15px}header{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap}
h2{margin:5px 0;font-size:21px}small{color:#49605a}nav{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0}
button{font:inherit;cursor:pointer;padding:8px 14px;border:1px solid #aec7bf;border-radius:10px;color:#174838;background:white}
button:disabled{opacity:.45;cursor:default}button.primary{background:#046858;color:white;border-color:#046858}
iframe{display:block;width:100%;border:0;background:white;border-radius:14px}#note{font-weight:600;margin:12px 0}
</style><main><header><b>RC · ตัวกรอกทดลอง &nbsp; ${version}</b><button id="reset">เริ่มใหม่</button></header>
<small>แบบฝึก 2 เคสของ G2 · ไม่เชื่อม RCST · ไม่มีการส่งข้อมูล</small>
<h2 id="title"></h2><div id="note" role="status"></div><nav></nav><div id="slot"></div></main>`
document.body.prepend(shell)
const q=x=>view.querySelector(x),nav=q('nav'),note=q('#note')
let seq=0,dispose=()=>{}
const caption=(id,n)=>'เคส '+(id?'B · Other department':'A · อาจารย์ชุดหลัก')+'  /  หน้า '+n
function button(label,fn,primary=false){
 const el=document.createElement('button');el.textContent=label;el.className=primary?'primary':'';el.onclick=fn;nav.append(el);return el
}
function run(id=0,n=1,bad=false){
 dispose();const epoch=++seq;nav.replaceChildren()
 q('#title').textContent=caption(id,n)
 const frame=document.createElement('iframe');frame.setAttribute('sandbox','allow-same-origin');frame.title='แบบฟอร์มฝึก';frame.style.height='640px'
 q('#slot').replaceChildren(frame)
 const d=frame.contentDocument
 d.head.innerHTML='<meta charset="utf-8"><style>body{margin:10px;background:white;color:#153c35;font:15px/1.55 system-ui}form{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,230px),1fr));gap:10px}label{display:block;min-width:0;font-size:14px;color:#395750}select,input{display:block;box-sizing:border-box;width:100%;padding:8px;border-radius:8px;border:1px solid #adc5bd;font:inherit;background:white;color:#143635}</style>'
 const observer=new ResizeObserver(()=>{frame.style.height=Math.max(200,d.body.scrollHeight+26)+'px'})
 observer.observe(d.body)
 const f=d.createElement('form');d.body.append(f)
 f.method='post';f.action='https://rc-lab.invalid/logbook/op/'+(n===1?'op_input_c.php':'op_input.php')
 f.addEventListener('submit',event=>event.preventDefault())
 const row=cases[id],src=bad?cases[1-id]:row
 const start=engine(d,frame.contentWindow,n,id,epoch,src)
 dispose=()=>{observer.disconnect();start.stop()}
 if(n===1){
 note.textContent='กดกรอกเคส แล้วตรวจว่าขึ้น 13/13 ก่อนเปิดหน้า 2'
 const fill=button('กรอกเคส '+(id?'B':'A'),()=>{fill.disabled=true;start.load()},true)
 const next=button('เปิดหน้า 2',()=>run(id,2),true)
 const wrong=button('ลองหน้า 2 ผิดเคส',()=>run(id,2,true))
 fill.disabled=next.disabled=wrong.disabled=true
 start.watch((status,ready)=>{
  fill.disabled=!ready
  next.disabled=wrong.disabled=!status.includes('จำเคสแล้ว')
  if(!next.disabled)note.textContent='ตรวจข้อมูลด้านล่าง แล้วกดเปิดหน้า 2 หรือทดลองผิดเคส'
 })
 }else{
 note.textContent=bad?'ระบบควรหยุดและเว้นช่องว่างไว้':'ตรวจผลด้านล่าง ไม่มีปุ่มบันทึกจริง'
 const next=button(bad?'กลับไปลองเคสเดิม':id?'จบการทดลอง':'ลองเคส B',()=>{
 if(bad)return run(id)
 if(!id)return run(1)
 dispose();seq++;nav.replaceChildren();q('#slot').replaceChildren();q('#title').textContent='จบการทดลอง';note.textContent='ตรวจเคส B ครบแล้ว · ไม่มีการส่งข้อมูลเข้า RCST';GM_saveTab({})
 },true)
 next.disabled=true
 start.watch(status=>{next.disabled=bad?!status.includes('ไม่ตรงกับหน้า 1'):!status.includes('ช่องหน้า 2 · ตรวจด้วยตนเอง')})
 }
 view.host.scrollTop=0
}
q('#reset').onclick=()=>run()
function engine(document,window,n,idx,epoch,src){
 const origin='https://rc-lab.invalid',base=origin+'/logbook/op/',second=n===2,url=base+(second?'op_input_c.php':'op_new.php'),location={href:url}
 const discard=()=>{},bridge=()=>null
 const form=document.forms[0]
 const refA={'0':'Other department','1':'อาจารย์ A'},refB={'2':'อาจารย์ B'}
 const row=cases[idx],fmt=values=>values.map(x=>'"'+x.replaceAll('"','""')+'"').join(',')
 let watcher,upload=()=>{},stopper=()=>{}
 const report=(msg,ready)=>{if(epoch===seq)watcher?.(msg,ready)}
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
const reference={"nageunit":{"1":"years","2":"months","3":"days"},"ncause":{"1":"Disease","2":"Trauma"},"nopgr":{"0":"N/A","1":"Skin and subcutaneous tissue","2":"Breast & endocrine","3":"Esophagus & diaphragm","4":"Stomach","5":"Small intestine","6":"Colon, rectum, anus","7":"Hepatobiliary & pancreas","8":"Spleen","9":"Abdominal wall","10":"Abdominal cavity","11":"Vascular","12":"Amputation","13":"Endoscopy","14":"Pediatric surgery","15":"Urology","16":"Plastic surgery","17":"Orthopaedics","18":"Neuro surgery","19":"Thoracic surgery","20":"Gynecology","21":"Head & neck","22":"Appendix","23":"Laparoscopy","24":"Transplantation"},"nostatus":{"1":"Assistant","2":"Surgeon"},"nteacher":{},"nother":{"1":"ม.ขอนแก่น","2":"รพ.จุฬาลงกรณ์","3":"รพ.ชลบุรี","5":"รพ.ตำรวจ","6":"รพ.พระมงกุฎเกล้า","7":"รพ.พุทธชินราช","8":"รพ.ภูมิพล","10":"รพ.รามาธิบดี","12":"วชิรพยาบาล","13":"ม.สงขลานครินทร์","14":"รพ.สมเด็จพระปิ่นเกล้า","15":"ศิริราชพยาบาล","16":"รพ.มหาราชนครราชสีมา","17":"รพ.ขอนแก่น","18":"รพ.หาดใหญ่","20":"ม.ธรรมศาสตร์","21":"รพ.สรรพสิทธิประสงค์","22":"รพ.เชียงราย","23":"รพ.พระปกเกล้า","24":"รพ.ราชวิถึ","25":"รพ.เลิดสิน","26":"สำนักการแพทย์ กทม.","27":"รพ.ลำปาง","28":"รพ.สุราษฎร์ธานี","29":"รพ.สุรินทร์","30":"รพ.ร้อยเอ็ด","31":"รพ.บุรีรัมย์","32":"รพ.นครปฐม","33":"ม.นเรศวร","34":"รพ. สวรรค์ประชารักษ์","35":"รพ. นครพิงค์","36":"ม. ศรีนครินทรวิโรฒ","37":"รพ. สมเด็จ ณ ศรีราชา","39":"รพ. อุดรธานี","40":"รพ. ชลประทาน","":"—"},"noutcome":{"1":"Complete Recovery","2":"Improved","3":"Not Improved","4":"Against Advice","5":"Death"}}
const catalog=[{"0":"N/A","1":"Excision skin / subcutaneous tumor","2":"Revision scar","3":"Skin graft","4":"Branchial cleft, operation","5":"Thyroglossal duct, operation","6":"Parotidectomy","7":"*Thyroid lobectomy","8":"Parathyroidectomy","9":"Radical neck dissection","10":"Excision benign tumor","11":"*Partial mastectomy","12":"*Simple mastectomy","13":"*Radical mastectomy","14":"*Modified radical mastectomy","15":"Adrenalectomy","16":"Pancreatic endocrine tumor, enucleation / resection","17":"Esophageal myotomy","18":"Excision leiomyoma","19":"Esophagectomy","20":"Esophageal dilatation","21":"Esophageal perforation, operation","22":"Anti-reflux procedure","23":"Diaphragmatic hernia, operation","24":"*Closure perforation","25":"*Gastrectomy","26":"*Radical gastrectomy","27":"*Gastrojejunostomy bypass","28":"*Gastrostomy","29":"*Vagotomy & pyloroplasty","30":"*Vagotomy & antrectomy","31":"*Parietal cell vagotomy","32":"Lysis adhesion","33":"*Entero-enterostomy","34":"*Enterostomy","35":"*Small bowel resection","36":"*Partial/segmental colectomy","37":"*Colostomy","38":"*Anterior / low anterior resection","39":"*Abdomino-perineal resection","40":"*Other sphincter saving operation","41":"Appendectomy","42":"*Prolapsed rectum, operation","43":"*Hemorrhoidectomy","44":"*Fistulotomy / fistulectomy","45":"*Lateral internal sphincterotomy","46":"*Ano-rectal abscess, I & D","47":"*Liver cyst, operation","48":"*Partial hepatectomy","49":"*Hepatic lobectomy","50":"Cholecystostomy","51":"*Open cholecystectomy","52":"CBD exploration","53":"Cholecysto-jejunostomy","54":"Choledocho-enterostomy","55":"Excision, choledochal cyst","56":"*Resection hilar cholangiocarcinoma","57":"Porta-systemic shunt","58":"Pancreatic necrosectomy","59":"Pancreatic pseudocyst drainage","60":"Distal pancreatectomy","61":"Subtotal pancreatectomy","62":"Pancreaticoduodenectomy","63":"Pancreaticojejunostomy","64":"Splenectomy","65":"Splenorrhaphy","66":"Tumor excision","67":"*Indirect inguinal hernia, operation","68":"Ventral / incisional hernia, operation","69":"Umbilical hernia, operation","70":"Laparotomy staging","71":"Laparotomy for trauma","72":"Laparotomy for abscess, drainage","73":"*Embolectomy","74":"*Thrombectomy","75":"*A-V fistula, operation","76":"*A-V shunt","77":"Cervical sympathectomy","78":"Lumbar sympathectomy","79":"First rib resection","80":"*Visceral Aneurysm, operation","81":"*Abdominal aortic aneurysm, operation","82":"*Vascular bypass graft","83":"*Renovascular disease, operation","84":"*Carotid endarterectomy","85":"*Vascular trauma, operation","86":"*Varicose vein, operation","87":"*Below knee (BK)","88":"*Above knee (AK)","89":"Upper extremity","90":"Upper GI scopy","91":"Sigmoidoscopy","92":"Colonoscopy","93":"Laparoscopy","94":"Cystoscopy","95":"Retrograde pyelography","96":"ERCP","97":"Endoscopic sclerosing injection","98":"Endoscopic variceal ligation","99":"PEG","100":"*Laparoscopic cholecystectomy","101":"Ladd's operation","102":"Pyloromyotomy","103":"Circumcision","104":"Anoplasty","105":"Rectal polypectomy","106":"Testicular exploration","107":"Intussusception, operation","108":"Drainage renal / perirenal abscess","109":"Exploration & repair KUB injury","110":"Nephrostomy","111":"Suprapubic cystostomy","112":"Vasectomy","113":"High ligation spermatic vessels","114":"Circumcision","115":"Hydrocelectomy","116":"Orchidectomy","117":"Revision scar","118":"Care of major burn wound","119":"Skin graft","120":"Closed reduction, fracture / dislocation","121":"Skin traction","122":"Skeletal traction","123":"Application plaster cast","124":"Hand infection, operation","125":"Fixation simple finger fracture","126":"Simple repair tendon injury","127":"Carpal tunnel release","128":"Fasciotomy","129":"Skull traction","130":"Burr hole craniotomy","131":"Intracranial hematoma, operation","132":"Thoracostomy","133":"Thoracotomy","134":"Tracheostomy","135":"Median sternotomy","136":"Rib resection","137":"Repair injury","138":"Drainage Bartholin abscess","139":"Salphingo-oophorectomy","140":"Hysterectomy","141":"*Subtotal thyroidectomy","142":"*Near / total thyroidectomy","143":"Benign lesion of lip, oral mucosa, tongue; operation","144":"Salivary gland, operation","145":"Laparoscopic appendectomy","146":"*Laparoscopic inguinal herniorrhaphy","147":"*Axillary surgery (ALND/SLN)","148":"*Gastro-intestinal anastomosis","149":"*Anal fissure, operation","150":"*Hepatic segmentectomy","151":"*Hepatic wedge resection","152":"*Jejunostomy","153":"*Ileostomy","154":"*Right hemicolectomy","155":"*Left hemicolectomy","156":"*Extended right hemicolectomy","157":"*Extended left hemicolectomy","158":"*Subtotal colectomy","159":"*Total colectomy","160":"*Sigmoidectomy","161":"*Cecectomy","162":"*Cecostomy","163":"*Direct inguinal hernia, operation","164":"Laparoscopic herniorrhaphy, other than inguinal type","165":"Liver transplantation (OLT)","166":"Liver transplantation (living)","167":"Kidney transplantation (cadaveric)","168":"Kidney transplantation (living)","169":"Endovascular aneurysm repair (EVAR)","170":"Thoracic endovascular aortic repair (TEVAR)","171":"Peripheral angioplasty & stenting"},{"0":[75,76,81,39,88,149,46,38,147,87,84,161,162,24,37,163,73,33,34,157,156,44,25,148,27,28,43,49,150,151,153,67,152,100,146,45,155,47,14,142,51,40,31,48,11,36,42,26,13,83,56,154,160,12,35,158,141,74,7,159,30,29,86,82,85,80,15,104,22,41,123,143,4,130,118,127,52,77,53,50,54,103,114,120,92,94,23,60,138,108,97,98,169,96,20,17,21,19,10,18,1,55,109,128,79,125,124,113,115,140,131,107,167,168,101,145,164,93,72,71,70,166,165,78,32,135,110,116,16,58,59,62,63,8,6,99,171,57,102,9,105,137,95,117,2,136,144,139,91,126,122,119,3,121,129,64,65,61,111,106,170,132,133,5,134,66,69,89,90,112,68,0],"1":[1,2,3,0],"2":[147,14,11,13,12,15,10,16,0],"3":[22,23,20,17,21,19,18,0],"4":[24,25,148,27,28,31,26,30,29,0],"5":[33,34,153,152,35,32,0],"6":[39,149,46,38,161,162,37,157,156,44,43,45,155,40,36,42,154,160,158,159,0],"7":[49,150,151,47,51,48,56,52,53,50,54,60,55,58,59,62,63,57,61,0],"8":[64,65,0],"9":[163,67,66,69,68,0],"10":[72,71,70,0],"11":[75,76,81,84,73,83,74,86,82,85,80,77,169,79,78,171,170,0],"12":[88,87,89,0],"13":[92,94,97,98,96,99,95,91,90,0],"14":[104,103,107,101,102,105,106,0],"15":[114,108,109,113,115,110,116,111,112,0],"16":[118,117,119,0],"17":[123,127,120,128,125,124,126,122,121,0],"18":[130,131,129,0],"19":[135,137,136,132,133,134,0],"20":[138,140,139,0],"21":[142,141,7,143,4,8,6,9,144,5,0],"22":[41,0],"23":[100,146,145,164,93,0],"24":[167,168,166,165,0]},{}]
const [details,groups,otherStaff]=catalog
const staffHashes={"main":"2fc9b6d8b4e3dadf26afec09d851c9a9fcc9cc98f695f7b776e599cba9c55b33","other":"90b72e5b1009df0d7b9b1b621f5ee4dea3cf7c6159e0f8e55c6bc9085d395a65"}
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
async function trustedBoot(){
 const selectors=document.querySelectorAll('form select[name=nteacher]')
 // Normal page 2 carries the confirmed main teacher as a hidden field.
 const carried=second&&selectors.length===0&&document.querySelectorAll('form input[type=hidden][name=nteacher]').length===1
 if(!carried){
  const found=selectors.length===1?await readDropdown(selectors[0],second?staffHashes.other:staffHashes.main).catch(()=>null):null
  if(!found){
    const warning=document.createElement('p')
    warning.setAttribute('role','alert')
    warning.textContent='หยุดกรอก · ตรวจรายชื่อหรือรหัสอาจารย์ไม่ได้ กรุณาตรวจฟอร์มและติดต่อผู้ดูแล'
    document.body.prepend(warning)
    return
  }
  Object.assign(second?otherStaff:reference.nteacher,found)
 }
 if(location.href===url&&!document.getElementById('rc-fill-v10'))boot()
}
function boot(){
const names=keys.slice(0,13);names[9]='nteacher'
const host=document.createElement('div')
host.id='rc-fill-v10'
const ui=host.attachShadow({mode:'open'}), q=s=>ui.querySelector(s)
ui.innerHTML=`<style>
:host{all:initial;display:block;font:14px/1.5 system-ui,sans-serif;color:#143653}
section{background:#f3f9fa;border:1px solid #b4d7d9;border-radius:12px;padding:12px;margin:8px auto;max-width:920px;text-align:left}
header,nav{display:flex;gap:8px;flex-wrap:wrap;align-items:center}header{justify-content:space-between}b{font-size:16px}
button,select,.pick{font:inherit;background:white;color:#144565;border:1px solid #adc6ce;border-radius:7px;padding:6px 10px;cursor:pointer}
button:disabled,select:disabled{opacity:.48;cursor:default}#fill{background:#006f63;color:white;font-weight:600}
#status{margin:8px 0;font-weight:600;color:#955009}#status.ok{color:#006451}#issues{max-height:160px;overflow:auto}#issues button{margin:3px;color:#9a3615;border-color:#deaa89}
small{display:block;color:#456074;margin-top:6px}nav{margin-top:8px}select{max-width:100%}input{max-width:210px}
progress{width:100%;accent-color:#007766;height:8px}#progress{font-weight:600;margin-top:5px}#summary{margin:5px 0;color:#125773}#done{background:#144565;color:white}#clear{color:#953b31}</style><section><header><b>RCST · หน้า ${second?2:1} / 2　 Fill Lab</b><span>ฝึกกรอกเท่านั้น</span></header>
<div id=receipt role=status></div>
<small>ตรวจค่าในแบบฝึกก่อนเปลี่ยนหน้า · ห้ามกรอกข้อมูลจริง</small>
<div id=progress></div><progress id=bar hidden></progress><div id="summary"></div><nav><input type=hidden id=file aria-label="เลือก CSV"><select id=row aria-label="เลือกเคส"></select>
<button type=button id=fill>Fill & Verify</button><button type=button id=verify>ตรวจซ้ำ</button>
<button type=button id=undo>คืนค่าก่อนกรอก</button><button type=button id=hold hidden>พักเคส · ไปต่อ</button>
<button type=button id=resume hidden>เปิดให้กรอกใหม่</button>
<button type=button id=later hidden>ยังไม่แน่ใจ · ไปเคสถัดไป</button>
<button type=button id=done hidden>ตรวจว่าลงแล้ว · ไปต่อ</button>
<button type=button id=clear>ล้างคิว</button></nav>
<div id=status role=status></div><div id=issues></div>
<small>ตัวอย่างจาก G2 · ตรวจค่าได้โดยไม่ต้องยืนยันการส่ง</small></section>`
document.body.prepend(host);q('#clear').style.display='none'
let rows=[],id=0,undo=null,timer,token=0,loading=false
const info=(msg,ok=false)=>{report(msg,msg.startsWith('พบฟอร์มหน้า 1'));q('#status').textContent=msg;q('#status').className=ok?'ok':''}
const norm=s=>s.trim().replace(/\s+/g,' ')
const year=v=>/^\d{2}$/.test(v)?2500+Number(v):/^\d{4}$/.test(v)?(+v>=2400?+v:+v+543):NaN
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
// One batch in Tampermonkey's tab object only. No persistent GM values or site storage.
const states={notice:'RCST แจ้งสำเร็จ',ready:'รอกรอก',hold:'พักไว้',review:'ตรวจผลก่อนทำซ้ำ',done:'ผู้ใช้ตรวจว่าลงแล้ว',dup:'ซ้ำในไฟล์'}
let batch,deadline,closed=false
function render(){
 const total=rows.length,counts={}
 for(const state of batch?.states||[])counts[state]=(counts[state]||0)+1
 q('#progress').hidden=true;q('#bar').style.display='none';q('#progress').textContent=total?'คิว '+total+' เคส  ·  รอกรอก '+(counts.ready||0)+'  ·  รอตรวจผล '+(counts.review||0)+'  ·  พัก '+(counts.hold||0)+'  ·  ซ้ำ '+(counts.dup||0)+'  ·  RCST แจ้งสำเร็จ '+(counts.notice||0)+'  ·  ผู้ใช้ตรวจว่าลงแล้ว '+(counts.done||0):''
 q('#bar').hidden=!total
 q('#bar').max=total||1;q('#bar').value=(counts.notice||0)+(counts.done||0)
 if(second)return
 const list=q('#row')
 list.replaceChildren()
 rows.forEach((r,i)=>{
 const date=r.slice(0,3).every(v=>/^\d{1,4}$/.test(v))?r.slice(0,3).join('/'):'ตรวจวันที่'
 list.add(new Option('#'+(i+1)+' · '+date+' · '+(reference.nostatus[r[8]]||'?')+' · '+states[batch.states[i]],String(i)))
 })
 list.value=String(id)
 q('#file').hidden=true
 list.hidden=true
}
function endBatch(message){
 closed=true;generation++;token++
 clearTimeout(deadline);clearTimeout(expiry);clearTimeout(timer)
 discard();q('#receipt').textContent=''
 delete tab.batch11;delete tab.link11;GM_saveTab(tab)
 rows=[];batch=undo=active=null
 ui.querySelectorAll('button,select,input').forEach(c=>c.disabled=true)
 q('#summary').textContent='';q('#issues').replaceChildren();render();info(message)
}
function valid(){
 if(closed)return false
 if(batch&&Date.now()>=batch.until){
 endBatch('หมดเวลาคิว · เปิด New ใหม่แล้วตรวจรายการที่ลงไปแล้วก่อนโหลดไฟล์');return false
 }
 return true
}
function schedule(){
 clearTimeout(deadline)
 deadline=setTimeout(valid,Math.max(1,batch.until-Date.now()+10))
}
function saveQueue(){
 if(!valid()||!batch)return
 batch.id=id
 tab.batch11=batch
 GM_saveTab(tab)
 render()
}
function markReview(){
 if(!batch||!valid())return
 batch.stage[id]='หน้า 1 ตรง CSV';batch.states[id]='review'
 saveQueue()
}
function erase(){
 if(!window.confirm('ล้างคิวและประวัติในแท็บนี้ทั้งหมด? ข้อมูลบนฟอร์ม RCST ยังอยู่'))return
 endBatch('ล้างคิวแล้ว · เปิด New ใหม่เพื่อเริ่มชุดถัดไป')
}
window.addEventListener('pagehide',()=>{
 closed=true;generation++;token++
 clearTimeout(deadline);clearTimeout(expiry);clearTimeout(timer)
 rows=[];batch=active=undo=tab=null
})
window.addEventListener('pageshow',e=>{
 if(e.persisted){
 ui.querySelectorAll('button,select,input').forEach(c=>c.disabled=true)
 info('หน้านี้เปิดจากประวัติ · เปิด New จากเมนูในแท็บเดิมเพื่อเรียกคิว')
 }
})
const ttl=600000
let generation=0,expiry,tab,active;stopper=()=>{closed=true;generation++;clearTimeout(timer);clearTimeout(deadline);clearTimeout(expiry)}
function validateNext(r){
 const issues=[],g=r[7],d=r[13],a=r[15]
 if(!Object.hasOwn(groups,g)||!groups[g].some(n=>String(n)===d))issues.push([13,'ไม่พบรหัสในกลุ่มนี้'])
 if(r[14].trim()!==r[14]||/[\x00-\x1F\x7F]/.test(r[14])||r[14].length>250)issues.push([14,'ตรวจข้อความและความยาว 250 ตัวอักษร'])
 if(r[9]==='0'?(!/^[1-9][0-9]*$/.test(a)||(second&&!Object.hasOwn(otherStaff,a))):a&&a!==r[9])issues.push([15,r[9]==='0'?'ต้องระบุรหัส Other department':'ไม่ตรงกับหน้า 1'])
 q('#summary').textContent=issues.length?'':details[d]+' · '+(r[9]==='0'?'Other department → '+(otherStaff[a]||'#'+a+' · ตรวจชื่อหน้า 2'):reference.nteacher[r[9]]||'อาจารย์ #'+r[9]+' · ตรวจแล้วในหน้า 1')
 return issues
}
function forget(){
 generation++;clearTimeout(expiry);active=null
 if(tab&&!closed&&tab.link11){delete tab.link11;GM_saveTab(tab)}
}
async function signature(salt,values){
 const data=JSON.stringify([salt,values.map((v,i)=>i===2?year(v):v)])
 return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(data)))).join('.')
}
function arm(r){
 if(!valid())return
 if(active){info('ตรง 13/13 · จำเคสแล้ว กด Next page เองในแท็บนี้',true);return}
 const seq=++generation
 info('ตรวจ 13/13 แล้ว · กำลังเชื่อมเคส…')
 ;(async()=>{
 const salt=crypto.randomUUID()
 const proof=await signature(salt,r.slice(0,13).map((v,i)=>i===10?'':v))
 if(seq!==generation||!valid())return
 const cs=structure()
 if(!valid()||!undo||!cs||cs.some((c,i)=>c!==undo.cs[i]||check(c,i,r)||(i!==2&&c.value!==r[i])))return info('ฟอร์มเปลี่ยน · ตรวจซ้ำ')
 const payload={salt,proof,until:Date.now()+ttl,row:id+1,group:r[7],teacher:r[9],next:r.slice(13)}
 tab.link11=payload;markReview()
 GM_getTab(t=>{
 if(seq!==generation||!valid())return
 if(t?.link11?.salt!==salt)return info('จำเคสไม่ได้ · กดตรวจซ้ำก่อน Next')
 active=payload
 expiry=setTimeout(()=>{forget();info('ครบ 10 นาที · กดตรวจซ้ำเพื่อจำเคสใหม่')},ttl)
 info('ตรง 13/13 · จำเคสแล้ว กด Next page เองในแท็บนี้',true)
 })
 })().catch(()=>{if(seq===generation)info('จำเคสไม่ได้ · ตรวจสิทธิ์ Tampermonkey')})
}
function pageTwo(p){
 q('#file').remove();q('#row').remove()
 const fill=q('#fill'),verify=q('#verify'),back=q('#undo'),box=q('#issues')
 let snapshot,original,after,form,fields
 const lock=()=>{report('',false);fill.disabled=verify.disabled=back.disabled=true}
 function stop(msg){
 lock();box.replaceChildren();q('#summary').textContent=''
 p=snapshot=original=after=null;clearTimeout(expiry);clearTimeout(timer);info(msg)
 }
 lock()
 q('#clear').onclick=()=>{erase();if(closed)stop('ล้างคิวแล้ว · ค่าในฟอร์มยังอยู่')}
 window.addEventListener('pagehide',()=>stop('เปิดหน้า 1 แล้วกรอกใหม่'))
 const missing='ไม่มีเคสที่ยืนยันจากหน้า 1 หรือหมดเวลา · เริ่มจากหน้า 1 ในแท็บเดียวกัน'
 if(!p||!(p.until>Date.now())||p.until>Date.now()+ttl)return stop(missing)
 expiry=setTimeout(()=>stop(missing),p.until-Date.now())
 const other=p.teacher==='0', [detail,add,teacher]=p.next
 const expected=other?[detail,add,teacher]:[detail,add]
 const titles=labels.slice(13)
 function inspect(){
 const fs=[...document.forms].filter(f=>f.method==='post'&&f.action===base+'op_input.php')
 if(location.href!==url||fs.length!==1)return
 const f=fs[0],all=[...f.elements]
 function one(n,t){
 const matches=all.filter(c=>c.name===n&&c.type===t)
 return matches.length===1?matches[0]:null
 }
 const hidden=names.map((n,i)=>i===10||i===9&&other?null:one(n,'hidden'))
 if(hidden.some((c,i)=>i!==10&&!(i===9&&other)&&!c)||all.filter(c=>c.name==='nteacher').length!==1)return
 const values=hidden.map((c,i)=>c?c.value:i===9?'0':'')
 if(values[7]!==p.group||values[9]!==p.teacher)return
 const cs=[one('nopdetail','select-one'),one('noperation','text')]
 if(other)cs.push(one('nteacher','select-one'))
 if(cs.some(c=>!c||c.readOnly||c.matches(':disabled')||!c.getClientRects().length)||cs[1].maxLength!==250)return
 return {f,cs,values}
 }
 function scan2(){
 lock();box.replaceChildren()
 if(!valid()||!p||Date.now()>=p.until)return stop(missing)
 const x=inspect()
 if(!x||x.f!==form||x.cs.some((c,i)=>c!==fields[i])||JSON.stringify(x.values)!==snapshot)return stop('หยุด · ฟอร์มหรือเคสเปลี่ยน ให้กลับไปตรวจหน้า 1')
 const errors=[]
 fields.forEach((c,i)=>{
 const v=expected[i]
 let reason=''
 if(i!==1){
 const opts=[...c.options].filter(o=>o.value===v&&!o.matches(':disabled'))
 const label=i===0?details[v]:otherStaff[v]
 if(opts.length!==1||!label||norm(opts[0].text)!==norm(label))reason='ไม่พบตัวเลือกที่ตรงทั้งรหัสและชื่อ'
 }
 if(!reason&&after&&(c.value!==v||!c.validity.valid))reason='ค่าไม่ตรงกับ CSV'
 if(!reason&&!after&&(c.value!==initial(c)||i===1&&c.value))reason='มีข้อมูลอยู่แล้ว · ไม่เขียนทับ'
 if(reason)errors.push([i,reason])
 })
 back.disabled=!after;verify.disabled=false
 for(const [i,msg] of errors){
 const b=document.createElement('button');b.type='button';b.textContent=titles[i]+' · '+msg
 b.onclick=()=>fields[i].focus();box.append(b)
 }
 const stage=after&&!errors.length?'หน้า 2 ตรง CSV':'หน้า 2 ยังไม่ผ่านการตรวจ'
 if(stage!==batch.stage[id]){batch.stage[id]=stage;saveQueue()}
 if(errors.length){info('ตรวจ '+errors.length+' ช่อง · ยังไม่ยืนยัน');return}
 fill.disabled=!!after
 info(after?'ตรง '+expected.length+'/'+expected.length+' ช่องหน้า 2 · ตรวจด้วยตนเอง ยังไม่ได้กด Confirm':'เคสตรงกับหน้า 1 · พร้อมกรอก '+expected.length+' ช่อง',true)
 return true
 }
 fill.onclick=()=>{
 if(after||!scan2())return
 original=fields.map(c=>[c.value,c.selectedIndex])
 fields.forEach((c,i)=>c.value=expected[i])
 after=fields.map(c=>c.value);scan2();timer=setTimeout(scan2,450)
 }
 back.onclick=()=>{
 scan2()
 if(!after||fields.some((c,i)=>c.value!==after[i]||i!==1&&c.options[original[i][1]]?.value!==original[i][0]))return info('คืนค่าไม่ได้ · ไม่ทับการแก้เอง')
 fields.forEach((c,i)=>{if(i===1)c.value=original[i][0];else c.selectedIndex=original[i][1]})
 after=null;scan2()
 }
 verify.onclick=scan2
 const x=inspect()
 if(!x)return stop('หยุด · ตรวจโครงสร้างหน้า 2 กลุ่มหัตถการ และช่องอาจารย์')
 signature(p.salt,x.values).then(value=>{
 if(!p||!valid())return
 if(value!==p.proof)return stop('ข้อมูลเคสไม่ตรงกับหน้า 1 · ไม่กรอก')
 snapshot=JSON.stringify(x.values);form=x.f;fields=x.cs
 const r=x.values.concat(p.next)
 if(validateNext(r).length)return stop('ตรวจรหัสหัตถการและอาจารย์ใหม่ที่หน้า 1')
 q('#summary').prepend('เคส '+(idx?'B':'A')+' · '+x.values.slice(0,3).join('/')+' · '+reference.nostatus[r[8]]+' · ')
 for(const type of ['input','change','reset'])form.addEventListener(type,()=>{if(p){lock();clearTimeout(timer);timer=setTimeout(scan2,100)}},true)
 if(scan2())fill.onclick()
 }).catch(()=>stop('ตรวจเคสไม่ได้ · กลับหน้า 1'))
}
for(const b of ui.querySelectorAll('button,input,select'))b.disabled=true
info('กำลังตรวจแท็บ…')
if(typeof GM_getTab!=='function'||typeof GM_saveTab!=='function')return info('ต้องใช้ Tampermonkey ที่รองรับ GM_getTab และ GM_saveTab')
GM_getTab(t=>{
 tab=t||{}
 if(closed)return
 batch=tab.batch11
 if(batch){
 if(!valid())return
 rows=batch.rows;id=batch.id;schedule()
 }
 render()
 const pending=batch&&batch.states[id]==='review'&&tab.link11?.row===id+1?tab.link11:null
 forget()
 q('#clear').disabled=false
 if(second){discard();return pageTwo(pending)}
 beginQueue()
})
function acceptNotice(){
 batch.states[id]='notice'
 batch.stage[id]='RCST แจ้งสำเร็จ · ยังไม่ได้เทียบประวัติ'
 const before=id
 for(let n=1;n<rows.length;n++){
 const j=(before+n)%rows.length
 if(batch.states[j]==='ready'){id=j;break}
 }
 saveQueue()
 q('#receipt').textContent='เคส #'+(before+1)+' · complete · RCST แจ้งสำเร็จ · '+(before===id?'ไม่มีเคสรอกรอก':'เลือกเคส #'+(id+1)+' ให้แล้ว')
}
function beginQueue(){
 const a=bridge();discard()
 if(!batch)return start()
 const t=batch.attempt
 delete batch.attempt
 if(t)saveQueue()
 if(t&&t.id===id&&batch.states[id]==='review'&&a?.nonce===t.nonce&&a.time===t.time&&a.phase==='notice'){
 acceptNotice()
 return start(true)
 }
 if(batch.states[id]==='review'){
 const why=!t?'P1 · ไม่พบการส่งจากปุ่ม Confirm ที่ตรวจได้':!a?'P2 · ไม่พบสัญญาณตอบกลับหรือเกิน 2 นาที':a.phase==='pending'?'P3 · ไม่พบหน้ารับผล':a.phase==='blocked'?'P5 · ไม่พบผล Complete ที่ตรงรูปแบบ':'P6 · สัญญาณไม่ตรงเคส'
 q('#receipt').textContent=why+' · คิวไม่เลื่อน กรุณาตรวจผลก่อนทำซ้ำ'
 }
 start()
}
function start(advance=false){

function scan(mode='pre'){
 clearTimeout(timer)
 const cs=structure(),r=rows[id],box=q('#issues')
 box.replaceChildren()
 if(!valid())return
 const state=batch?.states[id]
 q('#file').disabled=loading||!!batch
 q('#row').disabled=loading||!!undo
 q('#clear').disabled=loading||!batch
 for(const [name,show] of [['hold',state==='ready'],['later',state==='review'&&batch.states.includes('ready')],['done',state==='review'],['resume',!!state&&state!=='ready']]){
 const b=q('#'+name);b.style.display='none';b.hidden=b.disabled=!!undo||loading||!show
 }
 q('#undo').disabled=!undo
 q('#verify').disabled=!cs||!r||!undo
 q('#fill').disabled=true
 if(!cs){info('หยุดกรอก · โครงสร้างฟอร์มหน้า 1 ไม่ตรงกับที่ตรวจไว้');return}
 if(!r){info(loading?'กำลังอ่าน CSV…':'พบฟอร์มหน้า 1 · เลือก CSV จาก V18.1');return}
 const issues=validateNext(r)
 if(loading)return info('กำลังจำคิวในแท็บนี้…')
 if(mode==='pre'&&state!=='ready'){
 info((state==='review'?batch.stage[id]+' · ':'')+({notice:'RCST แจ้งสำเร็จ · ยังไม่ได้ตรวจประวัติรายเดือน',review:'ตรวจผลใน RCST ก่อน · ถ้ายังไม่ได้บันทึก ให้เปิดกรอกใหม่',done:'ผู้ใช้ระบุว่าลงแล้ว · ป้องกันกรอกซ้ำ',hold:'พักเคสไว้ · เลือกเคสอื่นหรือเปิดกรอกใหม่',dup:'ข้อมูลตรงกับแถวก่อนหน้าครบ 16 ช่อง · ตรวจว่าเป็นคนละเคสก่อนเปิดกรอก'})[state])
 return
 }
 cs.forEach((c,i)=>{
 let msg=check(c,i,r)
 if(i!==2&&!msg){
 if(mode==='verify'&&(c.value!==r[i]||!c.validity.valid))msg='ไม่ตรงกับ CSV หรือไม่ผ่านเงื่อนไข'
 if(mode==='pre'&&(c.value!==initial(c)||c.type==='text'&&c.value))msg='มีข้อมูลอยู่แล้ว · ไม่เขียนทับ'
 }
 if(msg)issues.push([i,msg])
 })
 for(const [i,msg] of issues){
 const b=document.createElement('button');b.type='button';b.textContent=labels[i]+' · '+msg
 if(i!==2&&cs[i])b.onclick=()=>{cs[i].scrollIntoView({block:'center'});cs[i].focus()}
 box.append(b)
 }
 if(issues.length){forget();info((mode==='pre'?'ยังไม่กรอก · ':'ตรวจซ้ำ · ')+issues.length+' ช่องต้องตรวจ');return}
 if(mode==='pre'){
 q('#fill').disabled=!!undo
 info('พร้อมกรอก 12 ช่อง · ปีตรงกัน (อ่านอย่างเดียว)',true)
 }else arm(r)
 return cs
}
function restore(){
 const cs=structure()
 if(!valid()||!undo||!cs||cs.some((c,i)=>c!==undo.cs[i]||c.value!==undo.after[i]||c.type==='select-one'&&c.options[undo.indices[i]]?.value!==undo.before[i])){
 info('คืนค่าไม่ได้ · ฟอร์มเปลี่ยนหลังกรอก จึงไม่ทับการแก้เอง');return
 }
 cs.forEach((c,i)=>{if(i!==2){if(c.type==='select-one')c.selectedIndex=undo.indices[i];else c.value=undo.before[i]}})
 forget();undo=null;batch.states[id]='ready';saveQueue();scan()
}
q('#undo').onclick=restore
q('#fill').onclick=()=>{
 if(!valid()||undo||loading)return
 const cs=scan()
 if(!cs)return
 undo={cs,before:cs.map(c=>c.value),indices:cs.map(c=>c.selectedIndex)}
 try{
 cs.forEach((c,i)=>{if(i!==2)c.value=rows[id][i]})
 }finally{
 undo.after=cs.map(c=>c.value)
 scan('verify')
 timer=setTimeout(()=>scan('verify'),450)
 }
}
function autoFill(){
 if(scan()&&!undo&&!loading)q('#fill').onclick()
}
q('#verify').onclick=()=>scan('verify')
function pick(i){
 q('#receipt').textContent=''
 if(!valid()||undo||!batch||!rows[i])return
 id=i;generation++;clearTimeout(expiry);active=null;delete tab.link11;saveQueue();scan()
}
function transition(state,advance){
 if(!valid()||undo||!batch)return
 batch.states[id]=state
 const n=rows.length
 if(advance)for(let offset=1;offset<n;offset++){
 const next=(id+offset)%n
 if(batch.states[next]==='ready'){id=next;break}
 }
 pick(id)
 if(advance||state==='ready')autoFill()
}
q('#row').onchange=e=>{pick(Number(e.target.value));if(!undo)autoFill()}
q('#later').onclick=()=>transition('review',true)
q('#hold').onclick=()=>transition('hold',true)
q('#resume').onclick=()=>{
 if(batch.states[id]==='hold'||window.confirm('ตรวจแล้วว่าเคส #'+(id+1)+' ยังไม่ได้ลงใน RCST และต้องการเปิดให้กรอกอีกครั้ง?'))transition('ready',false)
}
q('#done').onclick=()=>{
 if(batch.states[id]==='review'&&window.confirm('ตรวจใน RCST แล้วว่าเคส #'+(id+1)+' บันทึกสำเร็จจริง? ปุ่มนี้เปลี่ยนเฉพาะคิวในแท็บ'))transition('done',true)
}
q('#clear').onclick=erase
upload=async()=>{
 const file={size:1,text:async()=>keys.join(',')+'\n'+fmt(row)};if(!file||undo||loading||batch||closed)return
 loading=true;scan();const t=++token
 try{
 if(file.size>10000000)throw Error()
 const data=parse(await file.text())
 if(t!==token)return
 const seen=new Set()
 const flags=data.map(r=>{
 const key=JSON.stringify(r)
 if(seen.has(key))return 'dup'
 seen.add(key);return 'ready'
 })
 batch={key:crypto.randomUUID(),states:flags,stage:data.map(()=>''),rows:data,id:0,until:Date.now()+3600000}
 rows=data;id=0
 saveQueue();schedule()
 const saved=await new Promise(resolve=>GM_getTab(resolve))
 if(t!==token)return
 if(saved?.batch11?.key!==batch.key||saved.batch11.rows.length!==rows.length)throw Error()
 loading=false;autoFill()
 }catch{
 if(t!==token)return
 if(batch)return endBatch('จำคิวไม่ได้ · เปิด New แล้วลองไฟล์ขนาดเล็กลง')
 loading=false;scan();info('อ่านไม่ได้ · ใช้ UTF-8 หัว 16 ช่อง V18.1 ไม่เกิน 10 MB / 10,000 เคส')
 }finally{q('#file').value=''}
}
function refresh(e){
 if(closed||!rows.length||!e.target.form)return
 report('',false);forget();clearTimeout(timer);q('#fill').disabled=true;info('ตรวจค่าที่เปลี่ยน…')
 timer=setTimeout(()=>scan(undo?'verify':'pre'),150)
}
for(const type of ['input','change'])document.addEventListener(type,refresh,true)
document.addEventListener('reset',()=>{if(rows.length)setTimeout(()=>{forget();undo=null;scan()},0)},true)
if(advance)autoFill();else scan()
}
}

 function add(i,key,opts,hidden=null,max){
 const el=document.createElement(opts?'select':'input');el.name=key
 if(opts){el.add(new Option('',''));for(const [k,v] of Object.entries(opts))if(k)el.add(new Option(v,k))}
 else if(hidden!==null){el.type='hidden';el.defaultValue=hidden;form.append(el);return}
 else if(max)el.maxLength=max
 const label=document.createElement('label');label.textContent=labels[i];label.append(el);form.append(label)
 }
 const names=keys.slice(0,13);names[9]='nteacher'
 const maps={...reference,nteacher:refA,nbmonth:Object.fromEntries('January February March April May June July August September October November December'.split(' ').map((m,i)=>[i+1,m]))}
 names.forEach((key,i)=>{
 if(!second)add(i,key,maps[key],i===2?src[2]:null,({0:2,3:2,6:250})[i])
 else if(i===9&&row[9]==='0')add(15,key,refB)
 else if(i!==10)add(i,key,null,i===9?row[i]:src[i])
 })
 if(second){add(13,'nopdetail',details);add(14,'noperation',null,null,250)}
 const begin=()=>{if(epoch===seq)trustedBoot().catch(()=>report('เปิดฟอร์มไม่ได้',false))}
 if(second)begin()
 else{GM_saveTab({});GM_getTab(t=>{if(!t?.batch11)begin();else report('กรุณาเริ่มใหม่',false)})}
 return {watch(fn){watcher=fn},stop(){stopper()},load(){upload()}}
}
run()
})()
