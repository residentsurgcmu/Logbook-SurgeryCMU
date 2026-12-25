import React, {useEffect, useState} from 'react'
import {supabase} from '../../supabase'
import {prepare} from './prepare.mjs'
import {bangkokMonth} from '../adminHome/model'
import './logbook.css'

export const rcstEnabled = import.meta.env.VITE_SUPABASE_URL?.trim().replace(/\/$/, '') === 'https://dyiiivcyoatgmkmvgcnt.supabase.co'
const number = n => n.toLocaleString('en-US')
const period = m => new Date(m+'T00:00:00').toLocaleDateString('th-TH',{month:'short',year:'numeric'})
const kinds = {monthly:'รายเดือน',baseline:'R1 Baseline',essential:'Essential R3–R4'}
const errors = {
  'stale':'ข้อมูลเดือนนี้มีชุดใหม่กว่าแล้ว กรุณาส่งออกจาก RCST อีกครั้ง',
  'incomplete':'รายงานไม่ครบ กรุณาตรวจไฟล์ทั้งเดือน',
  'monthly scope':'เลือกไฟล์เดือนเดียวให้ครบทั้ง 39 คน',
  'manager denied':'บัญชีนี้ไม่มีสิทธิ์นำเข้า Logbook',
  'check baseline':'ตรวจว่ามี Baseline แล้วหรือยัง แล้วโหลดข้อมูลใหม่',
  'duplicate':'นำเข้าไฟล์นี้แล้ว ไม่มีการนับซ้ำ',
  'old essential':'โปรดเลือก Essential ที่ใหม่กว่าชุดปัจจุบัน',
  'essential incomplete':'ข้อมูล Essential ไม่ครบตามทะเบียน',
  'preview or consent required':'ข้อมูลเปลี่ยนระหว่างตรวจ กรุณาโหลดใหม่แล้วเลือกไฟล์อีกครั้ง'
}
async function request(p_action,p_data={},p_token=null){
  const {data,error}=await supabase.rpc('rcst_fern_import',{p_action,p_data,p_token})
  if(error) throw Error(errors[error.message] || 'ติดต่อฐานข้อมูลไม่สำเร็จ โปรดโหลดใหม่เพื่อตรวจประวัติก่อนทำซ้ำ')
  return data
}

function Review({data,changes,loss,submit,cancel}){
  const base=data.kind!=='essential',monthly=data.kind==='monthly'
  return <section className="rf-review">
    <h3>ตรวจสอบก่อนนำเข้า · {kinds[data.kind]}</h3>
    {monthly&&<div>
      <strong>{period(data.reports[0].month)} · เดิม {changes.reduce((s,c)=>s+(c.old||0),0)} เคส → ใหม่ {changes.reduce((s,c)=>s+c.next,0)} เคส</strong>
      <p>แทนที่รายงานเฉพาะเดือนนี้ · ข้อมูลที่ผูกกับใบประเมินแล้วจะคงเดิม</p>
      {loss>0&&<p role="alert">บันทึกไม่ได้ เพราะข้อมูลทางคลินิกจะหายไป {loss} รายงาน กรุณาตรวจไฟล์และส่งออกพร้อมข้อมูลทางคลินิกอีกครั้ง</p>}
    </div>}
    {base ? <p>{number(data.expected)} รายงาน · ข้ามผู้ลาออก {number(data.skipped)} รายงาน · คงเหลือ {number(data.reports.length)} รายงาน รวม {number(data.reports.reduce((s,r)=>s+r.found,0))} เคส · {data.extra?'รวมข้อมูลทางคลินิก':'ไม่มีข้อมูลทางคลินิก'}</p>
      : <p>{new Set(data.items.map(i=>i.id)).size} คน · {data.items.length} รายการ · ต้องตรวจ {data.items.filter(i=>i.needs_review).length} รายการ</p>}
    <div className="rf-scroll"><table><thead><tr><th>รหัส RCST</th><th>{base?'เดือน':'หัตถการ'}</th><th>เดิม</th><th>ใหม่</th></tr></thead>
      <tbody>{changes.map((x,i)=><tr key={i}><td>{x.id}</td><td>{x.period||period(x.month)}</td><td>{x.old??'—'}</td><td>{x.next} {x.pinned&&' · ผูกกับใบประเมินแล้ว'} {x.changed&&' · รายละเอียดเปลี่ยน'} {x.lost&&' · ข้อมูลหาย'} {x.review&&' · ต้องตรวจ'}</td></tr>)}</tbody>
    </table></div>
    <button type="button" disabled={loss>0} onClick={submit}>ยืนยันนำเข้า</button>
    <button className="rf-alt" type="button" onClick={cancel}>ยกเลิก</button>
  </section>
}

function Summary({people,reports,items}){
  const [query,search]=useState(''),[id,pick]=useState('')
  const person=people.find(p=>p.id===id)
  const cases=reports.filter(r=>r.id===id)
  const essential=items.filter(i=>i.rcst_id===id)
  return <>
    <h3>ตรวจยอดรายบุคคล</h3>
    <input type="search" value={query} onChange={e=>search(e.target.value)} aria-label="ค้นหา Resident" placeholder="ค้นหาชื่อหรือรหัส"/>
    {person&&<section className="rf-review">
      <button type="button" className="rf-alt" onClick={()=>pick('')}>ปิดรายละเอียด</button>
      <strong>R{person.pgy} · {person.name}</strong>
      {essential.length>0&&<details open><summary>Essential สะสม</summary>
        {essential.map(i=><p key={i.category}>{i.procedure_name} · {i.reported_raw} / {i.required} · {i.needs_review?'ต้องตรวจ':i.reported<i.required?'ขาด '+(i.required-i.reported):'ครบ'}</p>)}
      </details>}
      <div className="rf-scroll"><table><thead><tr><th>เดือน</th><th>รวม</th><th>Surgeon</th><th>Assistant</th></tr></thead>
        <tbody>{cases.map(r=><tr key={r.month}><td>{period(r.month)}</td><td>{r.found}</td><td>{r.surgeon}</td><td>{r.assistant}</td></tr>)}</tbody>
      </table></div>
    </section>}
    <div className="rf-scroll"><table><thead><tr><th>Resident</th><th>รายงาน</th><th>เคส</th><th>Essential</th></tr></thead>
      <tbody>{people.filter(p=>(p.name+p.id).toLowerCase().includes(query.toLowerCase())).map(p=>{
        const rows=reports.filter(r=>r.id===p.id)
        return <tr key={p.id}><td><button type="button" className="rf-link" onClick={()=>pick(p.id)}>R{p.pgy} · {p.name} ({p.id})</button></td>
          <td>{rows.length}</td><td>{rows.length?number(rows.reduce((s,r)=>s+r.found,0)):'—'}</td>
          <td>{p.pgy>=3?items.filter(i=>i.rcst_id===p.id).length+' / 18':'—'}</td></tr>
      })}</tbody>
    </table></div>
  </>
}

export function RcstFern({selectedMonth=bangkokMonth(),onMonthChange}){
  const [month,chooseMonth]=useState(selectedMonth)
  const [state,set]=useState(null),[busy,lock]=useState(true),[message,say]=useState('')
  const [preview,show]=useState(null)
  async function task(fn){
    lock(true);say('')
    try{await fn()}catch(e){say(e.message)}finally{lock(false)}
  }
  async function refresh(){show(null);set(null);set(await request('overview'))}
  useEffect(()=>{let live=true
    request('overview').then(x=>{if(live)set(x)}).catch(e=>{if(live)say(e.message)}).finally(()=>{if(live)lock(false)})
    return ()=>{live=false}
  },[])
  const reports=state?.reports||[],items=state?.items||[],history=state?.history||[]
  const people=state?.mapping?.filter(p=>p.mode!=='withdrawn')||[]
  const ready=history.some(h=>h.live&&h.kind==='baseline')
  async function load(file){
    show(null)
    if(!file)return
    if(file.size>16*1024*1024)throw Error('ไฟล์เกิน 16 MB')
    let raw
    try{raw=JSON.parse((await file.text()).replace(/^\uFEFF/,''))}catch{throw Error('อ่าน JSON ไม่ได้')}
    if(!ready&&raw?.format!=='RCST-baseline-0.5')throw Error('กรุณาเริ่มด้วย R1 Baseline v0.5')
    if(ready&&raw?.format==='RCST-baseline-0.5')throw Error('มีข้อมูลตั้งต้นแล้ว กรุณาเลือกไฟล์รายเดือนหรือ Essential')
    const data=prepare(raw,state.mapping||[])
    if(data.kind==='monthly'){
      if(data.reports.length!==37||data.expected!==39||data.skipped!==2)throw Error('กรุณาเลือกไฟล์เดือนเดียวแบบทั้ง 39 คน')
      if(!month||data.reports.some(r=>r.month!==month+'-01'))throw Error('เดือนในไฟล์ไม่ตรงกับเดือนที่เลือก กรุณาตรวจเดือนก่อนนำเข้า')
    }
    const result=await request('preview',data)
    if(!result?.token||!Array.isArray(result.changes)||result.changes.length!==(data.kind==='essential'?data.items:data.reports).length)throw Error('ตรวจยอดไม่สำเร็จ กรุณาโหลดใหม่')
    show({...result,data})
  }
  async function submit(){
    const {data,token}=preview
    show(null)
    await request('apply',data,token)
    await refresh()
    say('นำเข้า '+kinds[data.kind]+' แล้ว')
  }
  const counts=[['Resident ที่มีรายงาน',new Set(reports.map(r=>r.id)).size],['รายงานรายเดือน',reports.length],['รายการผ่าตัด',reports.reduce((s,r)=>s+r.found,0)],['รายการ Essential',items.length]]
  return <section className="ms-card rcst-fern">
    <h2>นำเข้า Logbook</h2>
    <p role="status">{busy?'กำลังตรวจสอบ…':message}</p>
    <fieldset disabled={busy}>
      {!preview&&<button type="button" className="rf-alt" onClick={()=>task(refresh)}>โหลดใหม่</button>}
      {state&&<>
        <div className="rf-grid">{counts.map(([title,value])=><div key={title}>{title}<strong>{number(value)}</strong></div>)}</div>
        <p>ทะเบียน {people.length} คน · แยกผู้ลาออก {state.mapping?.filter(p=>p.mode==='withdrawn').length||0} คน</p>
        {preview?<Review {...preview} submit={()=>task(submit)} cancel={()=>show(null)}/>:<section className="rf-review">
          <h3>{ready?'รายเดือน หรือ Essential R3–R4':'1 · R1 Baseline v0.5'}</h3>
          {ready&&<><label>เดือนของรายงาน <input type="month" value={month} onChange={e=>{chooseMonth(e.target.value);if(e.target.value)onMonthChange?.(e.target.value)}}/></label>
          <p>ใช้ไฟล์รายเดือนทั้ง 39 คน ระบบจะแยกผู้ลาออก 2 คนให้ · Essential เป็นยอดสะสม ไม่ขึ้นกับเดือนที่เลือก</p></>}
          <p>เลือกไฟล์ JSON ทั้งชุดจาก RCST ระบบจะส่งข้อมูลที่คัดแล้วไปตรวจบนฐานจริง และบันทึกเมื่อกดยืนยันเท่านั้น</p>
          <label>เลือก JSON <input disabled={people.length!==37} type="file" accept=".json,application/json" onChange={e=>{const f=e.target.files[0];e.target.value='';task(()=>load(f))}}/></label>
        </section>}
        {history.length>0&&<details><summary>ประวัตินำเข้า ({history.length})</summary>
          {history.map(h=><p key={h.revision}>{new Date(h.time).toLocaleString('th-TH',{timeZone:'Asia/Bangkok'})} · {kinds[h.kind]} · {h.tag}</p>)}</details>}
        {ready&&<Summary people={people} reports={reports} items={items}/>}
      </>}
    </fieldset>
  </section>
}
