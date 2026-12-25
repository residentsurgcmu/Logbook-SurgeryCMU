import PriorityCards from './PriorityCards'
import React,{useEffect,useRef,useState} from 'react'
import {BookIcon,CalendarIcon,ChartIcon,ChevronIcon,ClipboardIcon,FileIcon,BellIcon,XIcon} from '../../components/Icons'
import {filters,stageNames,bangkokMonth} from './model'

const colors=['var(--av-series-0)','var(--av-series-1)','var(--av-series-2)','var(--av-series-3)','var(--av-series-4)']
const formatMonth=month=>new Date(month+'-01T00:00:00Z').toLocaleDateString('th-TH',{month:'long',year:'numeric',timeZone:'UTC'})
function months(){
  const date=new Date(bangkokMonth()+'-01T00:00:00Z'),result=[]
  do{
    result.push(date.toISOString().slice(0,7))
    date.setUTCMonth(date.getUTCMonth()-1)
  }while(date.getUTCFullYear()>=2023)
  return result
}
const logText=p=>p.mapped==null?'—':!p.mapped?'นอก Mapping':p.found==null?'ไม่มีรายงาน':p.found+' เคส'
const essentialText=p=>p.essential?p.essential.met+'/'+p.essential.total+(p.essential.review?' · ตรวจ '+p.essential.review:''):'—'
const assessmentText=p=>p.submitted?'ส่ง '+p.submitted+' ใบ · รอ '+p.pending+' ใบ':'ยังไม่ส่ง'
const examText=p=>p.exam==='pending'?'รอผล':p.exam==='recorded'?'บันทึกแล้ว':'—'
function Profile({person:p,close,navigate,period,logAccess}){
  const ref=useRef()
  useEffect(()=>{const d=ref.current;d.showModal();return ()=>d.close()},[])
  const rows=[
    ['ประเมินรายเดือน',p.rounds.map(r=>r.unit+' · '+stageNames[r.stage]).join(' / ')||'ไม่มีรอบเดือนนี้','monthly'],
    ...(logAccess?[['RCST Logbook',logText(p),'rcst'],['Essential สะสมล่าสุด',essentialText(p),'rcst']]:[]),
    ['EPA / PBA',assessmentText(p),'dashboard'],
    ['การเข้าเรียน','เช็กชื่อ '+p.attendance+' ครั้ง','round-admin'],
    ['การสอบ',examText(p),'exams']
  ]
  return <dialog ref={ref} className="av-profile" aria-labelledby="av-person" onCancel={close}>
    <div className="av-between"><div><small>{formatMonth(period)} · R{p.pgy||'—'}</small><h2 id="av-person">{p.name}</h2></div>
      <button type="button" aria-label="ปิด" onClick={close}><XIcon/></button></div>
    <p>เลือกหัวข้อเพื่อเปิดหน้าจัดการเดิมของ RC</p>
    {rows.map(([title,value,target])=><button type="button" className="av-task" key={title} onClick={()=>{close();navigate(target)}}>
      <span><b>{title}</b><small>{value}</small></span><ChevronIcon/></button>)}
  </dialog>
}
function Roster({rows,counts,period,selected,select,navigate,logAccess}){
  const [query,search]=useState(''),[page,setPage]=useState(0),[who,pick]=useState(null)
  const keys=['all','monthly',...(logAccess?['cases','zero','log','essential','unmapped']:[]),'submitted','unsent','pending','attendance','exam']
  if(!keys.includes(selected))keys.splice(1,0,selected)
  const filtered=rows.filter(p=>filters[selected][1](p)&&[p.name,...p.rounds.map(r=>r.unit)].join(' ').toLowerCase().includes(query.trim().toLowerCase()))
  const pages=Math.max(1,Math.ceil(filtered.length/10)),current=Math.min(page,pages-1)
  const person=rows.find(p=>p.id===who)
  return <section className="av-box" id="av-roster">
    <div className="av-between"><h2>ติดตาม Resident รายคน <em>{filtered.length} คน</em></h2>
      <input type="search" aria-label="ค้นหาชื่อหรือหน่วย" placeholder="ค้นหาชื่อหรือหน่วย" value={query} onChange={e=>{search(e.target.value);setPage(0)}}/></div>
    <div className="av-tabs">{keys.map(k=><button type="button" key={k} aria-pressed={selected===k} onClick={()=>{select(k);setPage(0)}}>{filters[k][0]} {counts[k]}</button>)}</div>
    <div className="av-scroll"><table><thead><tr><th>Resident</th><th>ประเมินรายเดือน</th>{logAccess&&<><th>Logbook</th><th>Essential ล่าสุด</th></>}<th>EPA / PBA</th><th>เช็กชื่อ</th><th>ผลสอบ</th></tr></thead>
      <tbody>{filtered.slice(current*10,current*10+10).map(p=><tr key={p.id}>
        <td><button type="button" className="av-name-link" onClick={()=>pick(p.id)}><em>R{p.pgy||'—'}</em> {p.name}</button></td>
        <td>{p.rounds.map(r=><div key={r.unit}>{r.unit} · {stageNames[r.stage]}</div>)}{!p.rounds.length&&'—'}</td>
        {logAccess&&<><td className={filters.log[1](p)?'av-missing':''}>{logText(p)}</td><td>{essentialText(p)}</td></>}
        <td>{assessmentText(p)}</td><td>{p.attendance} ครั้ง</td><td>{examText(p)}</td>
      </tr>)}</tbody></table></div>
    {!filtered.length&&<p>ไม่พบรายชื่อตามเงื่อนไข</p>}
    <div className="av-between av-pages"><small>— ไม่มีข้อมูลในหมวดนี้ · เลือกชื่อเพื่อดูรายละเอียด</small>
      <div><button type="button" disabled={!current} onClick={()=>setPage(current-1)}>ก่อนหน้า</button> {current+1} / {pages} <button type="button" disabled={current+1>=pages} onClick={()=>setPage(current+1)}>ถัดไป</button></div></div>
    {person&&<Profile person={person} period={period} navigate={navigate} close={()=>pick(null)} logAccess={logAccess}/>}
  </section>
}
function Summary({overview:o,worklist,navigate,canImport}){
  const [selected,select]=useState('all'),[reset,bump]=useState(0)
  const {counts:c,rows,stages,rounds,mapped,exams}=o
  const log=canImport&&o.data.logAccess
  function show(k){
    select(k);bump(i=>i+1)
    requestAnimationFrame(()=>document.getElementById('av-roster')?.scrollIntoView({block:'start'}))
  }
  const metrics=[
    ...(log?[[BookIcon,'RCST Logbook',c.cases,mapped,'มีเคส · 0 เคส '+c.zero+' คน · ไม่มีรายงาน '+c.log+' คน','rcst']]:[]),
    [ChartIcon,'EPA / PBA',c.submitted,rows.length,'ส่งแล้ว · รอประเมิน '+o.pendingForms+' ใบ · ยังไม่ส่ง '+c.unsent+' คน','dashboard'],
    [CalendarIcon,'การเข้าเรียน',c.attendance,rows.length,'เช็กชื่ออย่างน้อย 1 ครั้ง · '+o.data.sessions+' กิจกรรม','round-admin'],
    [FileIcon,'ผลสอบ',exams-c.exam,exams,'บันทึกครบในกลุ่มที่มีรายชื่อสอบ','exams']
  ]
  const jobs=[
    [ClipboardIcon,'ติดตามรอบประเมิน','ดูหน่วยและสถานะที่ยังไม่ประกาศ','monthly',c.monthly],
    ...(log?[[BookIcon,'ตรวจรายงาน Logbook ที่ขาด','ตรวจไฟล์ก่อนติดต่อ Resident','log',c.log],
      [BookIcon,'ทบทวน Essential ที่ยังไม่ครบ','ยอดสะสมล่าสุดของ R3–R4 รวมหมวดที่ต้องตรวจ','essential',c.essential]]:[]),
    [ChartIcon,'ติดตามใบ EPA / PBA','ส่งในเดือนที่เลือกและยังรอประเมิน','pending',c.pending],
    [FileIcon,'ตรวจผลสอบที่รอบันทึก','รายชื่อที่ยังมีผลไม่ครบ','exam',c.exam]
  ].filter(j=>j[4]>0)
  let start=0
  const gradient=stages.map(({n},i)=>{const a=start;start+=n;return colors[i]+' '+100*a/rounds.length+'% '+100*start/rounds.length+'%'}).join(',')
  return <>
    {!o.tests && rows.length>0 && <PriorityCards o={o} log={log} navigate={navigate} show={show}/>}
    <div className="av-grid">{metrics.map(([Icon,title,n,total,caption,route],i)=>
      <button className="av-box av-metric" data-metric={route} key={title} style={{'--av-accent':colors[[0,2,3,1][i]]}} onClick={()=>navigate(route)}>
        <span><i><Icon/></i>{title}<ChevronIcon size={16}/></span>
        <strong>{total?n:'—'} <small>/ {total} คน</small></strong>
        <span className="av-track"><span style={{width:(total?n/total*100:0)+'%'}}/></span><small>{caption}</small>
      </button>)}</div>
    <div className="av-breakdown">
      {log&&<section aria-label="แยกรายงาน Logbook"><b>Logbook</b>
        {['cases','zero','log'].map(k=><button key={k} data-filter={k} onClick={()=>show(k)}>{filters[k][0]} <b>{c[k]} คน</b></button>)}
      </section>}
      <section aria-label="แยกใบประเมิน"><b>EPA / PBA</b>
        {['submitted','pending','unsent'].map(k=><button key={k} data-filter={k} onClick={()=>show(k)}>{filters[k][0]} <b>{k==='pending'?o.pendingForms+' ใบ':c[k]+' คน'}</b></button>)}
      </section>
    </div>
    <div className="av-columns">
      <section className="av-box"><h2>งานที่ต้องติดตาม <em>{jobs.length} เรื่องในตัวกรอง</em></h2>
        {jobs.map(([Icon,t,s,k,n])=><button key={k} data-job={k} className="av-task" onClick={()=>show(k)}>
          <i><Icon size={18}/></i><span><b>{t}</b><small>{s}</small></span><em>{n} คน</em><ChevronIcon size={16}/></button>)}
        {!jobs.length&&<p>ไม่มีรายการค้างในข้อมูลที่มีของเดือนนี้</p>}
        <button className="av-task" onClick={()=>navigate('notifications')}><i><BellIcon size={18}/></i>
          <span><b>การแจ้งเตือนของ Admin</b><small>คำเชิญและคำขอค้างทั้งระบบ · ทุกเดือน</small></span>
          <em>{worklist.count==null?'เปิดดู':worklist.count+' รายการ'}</em><ChevronIcon size={16}/></button>
      </section>
      <section className="av-box"><div className="av-between"><h2>การประเมินรายเดือน</h2><button className="av-link" onClick={()=>navigate('monthly')}>เปิดหน้าประเมิน ›</button></div>
        <small>{rounds.length} รอบ · {new Set(rounds.map(r=>r.unit)).size} หน่วย</small>
        {rounds.length?<div className="av-chart">
          <button className="av-ring" aria-label="ดูรายชื่อที่ประกาศแล้ว" style={{background:'conic-gradient('+gradient+')'}} onClick={()=>show('published')}>
            <span><b>{Math.round(100*stages[0].n/rounds.length)}%</b><small>ประกาศแล้ว</small></span></button>
          <div>{stages.map(({id,n},i)=><button className="av-key" key={id} onClick={()=>show(id)}><i style={{background:colors[i]}}/>{stageNames[id]}<b>{n}</b></button>)}</div>
        </div>:<p>ยังไม่มีรอบประเมินในเดือนที่เลือก</p>}
        <p className="av-note">นับแยกตามรอบและหน่วย คนเดียวอาจมีหลายรอบ เลือกสถานะเพื่อดูรายชื่อ</p>
      </section>
    </div>
    <Roster key={reset} rows={rows} counts={c} period={o.period} selected={selected} select={select} navigate={navigate} logAccess={log}/>
  </>
}
export default function AdminHome({overview:o,worklist,navigate,refreshFollowup,canImport}){
  const retry=()=>{o.retry();refreshFollowup()}
  return <div className="av-home">
    <div className="av-between"><div><h1>ภาพรวมฝ่ายการศึกษา</h1>
      <small>{formatMonth(o.period)}{o.data?(o.tests?' · บัญชีทดสอบ ':' · Resident ')+o.rows.length+' คน':''}</small></div>
      <div className="av-controls">
        <select aria-label="เดือน" value={o.period} onChange={e=>o.setPeriod(e.target.value)}>{months().map(m=><option key={m} value={m}>{formatMonth(m)}</option>)}</select>
        <select aria-label="ชั้นปี" value={o.year} onChange={e=>o.setYear(e.target.value)}><option value="">ทุกชั้นปี</option>{[1,2,3,4].map(y=><option value={y} key={y}>R{y}</option>)}</select>
        {o.data&&<select aria-label="กลุ่มบัญชี" value={o.tests?'test':'real'} onChange={e=>o.setTests(e.target.value==='test')}>
          <option value="real">Resident จริง</option><option value="test">บัญชีทดสอบ ({o.testCount})</option>
        </select>}
        <button onClick={retry}>โหลดใหม่</button>
        {!o.tests&&canImport&&o.data?.logAccess&&<button className="av-primary" onClick={()=>navigate('rcst')}>นำเข้า Logbook</button>}
      </div>
    </div>
    {o.tests&&<p role="status" className="av-box">กำลังดูบัญชีทดสอบ · ดูได้อย่างเดียว <button className="av-link" onClick={()=>o.setTests(false)}>กลับไปดู Resident จริง</button></p>}
    {o.data?<Summary key={o.period+o.year+o.tests} overview={o} worklist={worklist} navigate={navigate} canImport={canImport}/>:
      <section className="av-box"><p role="status">{o.error?'โหลดภาพรวมไม่ได้ กรุณาลองอีกครั้ง หรือเปิดเมนูเดิมด้านล่าง':'กำลังโหลดภาพรวม…'}</p>
        <div className="av-controls">{[['notifications','งานที่ต้องติดตาม'],['admin','จัดการระบบ'],['monthly','ประเมินรายเดือน'],['dashboard','EPA / PBA'],['round-admin','MM & Grand Round'],['exams','การสอบ'],...(canImport?[['rcst','RCST Logbook']]:[])].map(([id,title])=><button key={id} onClick={()=>navigate(id)}>{title}</button>)}</div>
      </section>}
  </div>
}
