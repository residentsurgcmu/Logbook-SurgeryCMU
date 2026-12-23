const ok=(v,m)=>{if(!v)throw Error(m)},arr=Array.isArray,integer=n=>Number.isSafeInteger(n)&&n>=0;
const nameKey=n=>n.normalize('NFC').replace(/[\s\u200b]/g,'');
function identity(p){ok(typeof p?.id==='string'&&/^\d+$/.test(p.id)&&typeof p.name==='string'&&nameKey(p.name),'ไม่พบรหัสหรือชื่อ Resident ที่ใช้จับคู่');return {id:p.id,name:p.name.trim()}}
function parse(x,expectedCount=39){
 ok(['RCST-local-0.2','RCST-local-0.3'].includes(x?.format)&&arr(x.done),'เลือก JSON ทั้งชุดจาก Report Local v0.2 หรือ v0.3');
 ok(x.complete===true&&x.processed===x.expected&&x.processed===x.done.length,'ไฟล์ PARTIAL หรือจำนวนชุดไม่ครบ กรุณาส่งออกให้ครบก่อน');
 ok(Number.isFinite(Date.parse(x.updated)),'ไม่พบเวลาส่งออก');
 const people=new Map(),updated=x.updated;
 if(x.mode==='ess'){
  ok(x.expected===2&&new Set(x.done.map(g=>g.year)).size===2,'ต้องมี R3 และ R4 อย่างละหนึ่งชุด');
  for(const g of x.done){
   ok([3,4].includes(g.year)&&integer(g.residents)&&g.residents>0&&arr(g.rows)&&g.rows.length===18*g.residents,'จำนวนคนหรือจำนวนหมวด Essential ผิดรูปแบบ');
   const categories=new Map(),ids=new Set();
   for(const r of g.rows){
    const who=identity(r);ids.add(who.id);
    if(!people.has(who.id))people.set(who.id,{...who,year:g.year,items:[]});
    const p=people.get(who.id);
    ok(p.name===who.name&&r.year===g.year&&p.year===g.year,'รหัสซ้ำต่างชั้นปีหรือชื่อต่างกัน');
    ok(integer(r.category)&&r.category>=1&&r.category<=18&&integer(r.required)&&typeof r.procedure==='string'&&r.procedure.trim()&&typeof r.reported==='string'&&!p.items.some(i=>i.category===r.category),'หมวด Essential ซ้ำหรือข้อมูลเกณฑ์ผิดรูปแบบ');
    const sig=JSON.stringify([r.procedure,r.required]);
    ok(!categories.has(r.category)||categories.get(r.category)===sig,'เกณฑ์ในชั้นปีเดียวกันไม่ตรงกัน');categories.set(r.category,sig);
    const count=/^\d+$/.test(r.reported)&&integer(+r.reported)?+r.reported:null;
    const review=!!r.review||/ERCP/i.test(r.procedure)||count===null;
    p.items.push({category:r.category,procedure:r.procedure,required:r.required,raw:r.reported,count,review,gap:review?null:Math.max(0,r.required-count)});
   }
   ok(ids.size===g.residents&&new Set([...categories.values()].map(v=>JSON.parse(v)[0])).size===18,'จำนวนรายชื่อหรือชื่อหมวดไม่ครบ');
  }
  for(const p of people.values()){ok(p.items.length===18,'รายบุคคลมีหมวดไม่ครบ');p.items.sort((a,b)=>a.category-b.category)}
  return {key:'ess',people,updated};
 }
 ok(x.mode==='all'&&x.expected===expectedCount,'เลือกไฟล์รายเดือนแบบทั้ง 39 คน ไม่ใช่ไฟล์ทดลอง 1 คน');
 const {be,month}=x.period||{};ok(integer(be)&&be>=2500&&be<=2599&&integer(month)&&month>0&&month<=12,'ตรวจเดือนและปี พ.ศ.');
 for(const g of x.done){
  const who=identity(g);
  ok(!people.has(who.id)&&!g.review&&arr(g.rows)&&g.found===g.rows.length&&g.pages===Math.max(1,Math.ceil(g.found/20)),'รหัสซ้ำ ยอด Found หรือจำนวนหน้าไม่ตรง');
  const rows=g.rows.map((r,i)=>{
   ok(r.id===who.id&&r.name===who.name&&r.sequence===i+1,'พบแถวสลับคนหรือลำดับไม่ต่อเนื่อง');
   const d=String(r.date).match(/^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/);
   ok(d&&+d[2]===month&&[be%100,be].includes(+d[3])&&+d[1]>0&&+d[1]<=new Date(be-543,month,0).getDate(),'พบวันที่นอกเดือนที่เลือก');
   const data={...who,day:+d[1],seq:i+1};
   for(const k of ['date','procedure','role','teacher',...(x.extra?['diagnosis','outcome','pathology']:[])]){
    ok(typeof r[k]==='string','คอลัมน์รายเคสไม่ครบตามที่ระบุ');data[k]=r[k].trim()
   }
   return data;
  });
  people.set(who.id,{...who,rows});
 }
 return {key:be+'-'+String(month).padStart(2,'0'),people,updated,extra:!!x.extra};
}
function unpack(x){
 if(x?.format==='RCST-baseline-0.5'){
  const valid=t=>integer(t?.month)&&t.month>=1&&t.month<=12&&integer(t.be)&&t.be>=2500&&t.be<2600;
  const serial=t=>t.be*12+t.month,ym=t=>t.be+'-'+String(t.month).padStart(2,'0');
  ok(x.mode==='range'&&x.complete===true&&arr(x.starts)&&x.starts.length===39&&x.starts.every(valid)&&arr(x.periods)&&x.periods.length&&x.periods.every(valid)&&arr(x.done)&&x.processed===x.done.length&&x.expected===x.processed&&typeof x.extra==='boolean','Baseline ไม่ครบ ให้ทำต่อใน Report Local');
  const start=new Map(x.starts.map(a=>[identity(a).id,ym(a)]));
  ok(start.size===39&&Math.min(...x.starts.map(serial))===serial(x.periods[0])&&Math.max(...x.starts.map(serial))<=serial(x.periods.at(-1)),'เดือนเข้า R1 หรือรายชื่อไม่ครบ');
  let pos=0;
  const data=x.periods.map((t,i)=>{
   ok(!i||serial(t)===serial(x.periods[i-1])+1,'เดือนใน Baseline ไม่ต่อเนื่อง');
   const active=x.starts.filter(a=>serial(a)<=serial(t)),items=x.done.slice(pos,pos+active.length);pos+=active.length;
   ok(items.length===active.length&&items.every((g,j)=>g.periodKey===ym(t)&&g.id===active[j].id&&g.name===active[j].name&&Number.isFinite(Date.parse(g.readAt))),'รายชื่อในเดือนไม่ตรงแผนเข้า R1');
   const count=items.length;
   return {...parse({format:'RCST-local-0.3',mode:'all',period:t,expected:count,processed:count,extra:x.extra,complete:true,updated:items.at(-1).readAt,done:items},count),start}
  });
  ok(pos===x.done.length,'มีรายการเกินแผน');return data;
 }

 if(x?.format!=='RCST-range-0.4')return [parse(x)];
 ok(x.mode==='range'&&x.complete===true&&arr(x.periods)&&x.periods.length&&arr(x.done)&&x.done.length===39*x.periods.length&&x.processed===x.done.length&&x.expected===x.processed&&typeof x.extra==='boolean','ไฟล์ช่วงเดือนยังไม่ครบ ใช้ Report Local ทำต่อก่อน');
 let last=null, rosterKey=null;
 return x.periods.map((t,i)=>{
  const n=t.be*12+t.month;
  ok(last===null||n===last+1,'ช่วงเดือนซ้ำหรือขาดช่วง');last=n;
  const items=x.done.slice(39*i,39*(i+1)),k=t.be+'-'+String(t.month).padStart(2,'0');
  ok(items.every(g=>g.periodKey===k&&Number.isFinite(Date.parse(g.readAt))),'เดือนหรือเวลาของรายงานไม่ตรงกัน');
  const ids=JSON.stringify(items.map(g=>g.id).sort());
  ok(i===0||ids===rosterKey,'รายชื่อในไฟล์รวมไม่ตรงกันระหว่างเดือน');rosterKey=ids;
  return parse({format:'RCST-local-0.3',mode:'all',period:t,expected:39,processed:39,extra:x.extra,complete:true,updated:items.at(-1).readAt,done:items})
 })
}
export {unpack,ok,nameKey}
