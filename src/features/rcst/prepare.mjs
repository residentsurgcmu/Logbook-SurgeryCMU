import {unpack,ok,nameKey} from './parse.mjs'
export function prepare(x,mapping){
 const packs=unpack(x)
 const kind=x.mode==='ess'?'essential':x.format==='RCST-baseline-0.5'?'baseline':'monthly'
 ok(Number.isFinite(Date.parse(x.updated)),'เวลา Export ไม่ถูกต้อง')
 if(kind!=='essential')ok(typeof x.extra==='boolean','ไม่พบสถานะข้อมูลคลินิก')
  const ids=new Map(mapping.map(p=>[p.id,p]))
 const reports=[],items=[],seen=new Set()
 let skipped=0
 for(const pack of packs)for(const p of pack.people.values()){
 const m=ids.get(p.id)
 ok(m&&nameKey(m.name)===nameKey(p.name),'ตรวจ Mapping รหัส '+p.id)

 if(m.mode==='withdrawn'){skipped++;continue}
 if(kind==='essential'){
 ok(p.year===m.pgy,'ชั้นปี Essential ไม่ตรงทะเบียน RC · '+p.id)
 seen.add(p.id)
 for(const r of p.items)items.push({id:p.id,name:m.name,pgy:p.year,category:r.category,procedure_name:r.procedure,required:r.required,reported_raw:r.raw,reported:r.count,needs_review:r.review})
 }else{
 const month=(Number(pack.key.slice(0,4))-543)+pack.key.slice(4)+'-01'
 const ops=p.rows.map(r=>({seq:r.seq,operated_on:month.slice(0,8)+String(r.day).padStart(2,'0'),procedure_name:r.procedure,role_label:r.role,teacher:r.teacher,diagnosis:r.diagnosis??null,outcome:r.outcome??null,pathology:r.pathology??null}))
 const read_at=x.mode==='range'?x.done[reports.length+skipped].readAt:pack.updated
 reports.push({id:p.id,name:m.name,month,read_at,found:ops.length,surgeon:ops.filter(o=>/^surgeon$/i.test(o.role_label)).length,assistant:ops.filter(o=>/^assistant$/i.test(o.role_label)).length,missing_fields:ops.filter(o=>!o.procedure_name||!o.role_label||!o.teacher).length,ops})
 }
 }
 if(kind==='essential')ok(mapping.filter(m=>m.pgy>=3&&m.mode!=='withdrawn').every(m=>seen.has(m.id))&&seen.size>0,'Essential ขาดรายชื่อ R3–R4')
 ok(items.length||reports.length,'ไม่มีรายงานที่ผูกได้')
 return {kind,reports,items,skipped,expected:x.expected,updated:x.updated,extra:!!x.extra}
}
