import React,{useState,useEffect,useRef} from 'react';
import {embedAddressProblem} from '../../embedLinkRules';
import {supabase} from '../../supabase';
import {readRotation,unitKey} from './rotation';
import {useDraftGuard} from '../ActionDialog';

function currentMonth(){
 const d=new Date(Date.now()+7*3600000);
 return d.toISOString().slice(0,7);
}
function grouped(rows){
 const groups=new Map();
 for(const row of rows) {
   const key=row.unit||row.id;
   if(!groups.has(key)) groups.set(key,[]);
   groups.get(key).push(row);
 }
 return [...groups.values()];
}
export default function Office({exitState,userId,selectedMonth,onMonthChange}){
 const [link,setLink]=useState('');
 useEffect(()=>{
   let live=true;
   supabase.from('resident_embed_links').select('url').eq('link_key','rota').maybeSingle().then(({data})=>{
      if(live&&data?.url&&!embedAddressProblem(data.url))setLink(data.url);
   }).catch(()=>{});
   return ()=>{live=false};
 },[]);
 const [month,setMonth]=useState(selectedMonth || currentMonth),[data,setData]=useState(null);
 const [error,fail]=useState(''),[notice,tell]=useState(''),[busy,setBusy]=useState(false);
 const [plans,plan]=useState({}),[text,paste]=useState(''),[rotation,assign]=useState(null);
 const [tab,select]=useState('auto'),[team,edit]=useState(null),[review,preview]=useState(false);
 const [education,recipient]=useState(userId),[ack,check]=useState(false);
 const root=useRef(),lock=useRef(false);
 const dirty=!!(text||team||Object.keys(plans).length);
 useDraftGuard(exitState,'monthlyOffice',dirty,busy);
 const top=()=>root.current?.scrollIntoView({block:'start'});
 function reset(){
   plan({});assign(null);paste('');edit(null);preview(false);check(false);select('auto');recipient(userId);
 }
 async function load(batch){
   if(lock.current||!month)return;
   lock.current=true;setBusy(true);fail('');tell('');
   try{
     const {data:result,error}=await supabase.rpc('rc_monthly_office',{p_month:month+'-01',p_batch:batch||null});
     if(error||!Array.isArray(result?.opened)||!Array.isArray(result.people)) throw error||new Error();
     setData(result);
     if(!batch) plan(prev=>Object.fromEntries(Object.entries(prev).filter(([id])=>result.people.some(p=>p.id===id&&p.role==='resident')&&!result.opened.some(o=>o.resident===id))));
     if(batch){
       plan({});preview(false);check(false);select('track');
       tell('เปิดแล้ว '+result.created+' คน · ดูรายชื่อผู้เซ็นได้ด้านล่าง');
     }
   }catch(e){
     fail(batch?'ยังยืนยันผลไม่ได้ กรุณาโหลดสถานะล่าสุดและตรวจรายการก่อนลองใหม่':'โหลดรายชื่อไม่ได้ กรุณาตรวจสิทธิ์และการติดตั้งระบบรายเดือน');
     if(batch){preview(false);check(false);setData(null)}
   }finally{setBusy(false);lock.current=false;if(batch)top()}
 }
 useEffect(()=>{load()},[month]);
 const people=data?.people||[],opened=data?.opened||[],person=id=>people.find(p=>p.id===id)?.name||'บัญชีเดิม';
 const staff=people.filter(p=>p.role==='staff');
 const residents=people.filter(p=>p.role==='resident');
 const openIds=new Set(opened.map(r=>r.resident));
 const waiting=residents.filter(r=>!openIds.has(r.id)).map(r=>{
   const entry=rotation?.find(x=>x.id===r.id);
   return {...r,src:entry?.src,unit:entry?.unit||''};
 });
 const auto=waiting.filter(x=>x.unit),manual=waiting.filter(x=>!x.unit);
 const ready=waiting.filter(x=>plans[x.id]);
 const done=r=>r.roster.every(id=>r.signed.includes(id));
 function prepare(a){
   const unit=a[0].unit||'';
   edit({rows:a,unit,roster:unit?staff.filter(t=>unitKey(t.unit)===unit).map(t=>t.id):[],coordinator:'',...plans[a[0].id]});
   preview(false);check(false);top();
 }
 function apply(remove){
   const copy={...plans};
   const {unit,coordinator,roster}=team;
   for(const row of team.rows){
     if(remove)delete copy[row.id];
     else copy[row.id]={unit:unit.trim(),coordinator,roster};
   }
   plan(copy);edit(null);top();
 }
 function read(){
   try{
     const {rows,skipped}=readRotation(text,month,people);
     assign(rows);paste('');select('auto');fail('');
     tell('อ่านตารางแล้ว · ข้าม '+skipped+' แถวที่จับคู่ไม่ได้หรืออยู่นอกทะเบียน');
   }catch(e){fail(e.message)}
 }
 const staffOption=t=><label key={t.id} className="mv-check"><input type="checkbox" checked={team.roster.includes(t.id)} onChange={e=>edit({...team,
   roster:e.target.checked?[...team.roster,t.id]:team.roster.filter(i=>i!==t.id),coordinator:t.id===team.coordinator?'':team.coordinator})}/>{t.name} · {t.unit}</label>;
 const display=a=>a.map(x=><div className="mv-line" key={x.id}><span>R{x.year} · {x.name}</span><small>{x.src||'จัดเอง'}</small></div>);
 const inputLocked=!!(team||review);
 return <div ref={root} className="mv-office">
 {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
 <fieldset disabled={busy}>
 <div className="mv-line"><input type="month" aria-label="เดือนที่ประเมิน" disabled={inputLocked} value={month} onChange={e=>{
   if(!e.target.value||e.target.value===month||dirty&&!window.confirm('เปลี่ยนเดือนและล้างรายการที่ยังไม่เปิดรอบ?'))return;
   reset();setData(null);setMonth(e.target.value);onMonthChange?.(e.target.value);
 }}/><button disabled={inputLocked} onClick={()=>load()}>โหลดสถานะล่าสุด</button></div>
 {busy&&<p>กำลังตรวจรายการ…</p>}
 {data&&!inputLocked&&<>
 <div className="mv-hero"><div className="mv-line"><b>Resident {residents.length} คน</b><span>เซ็นชื่อครบ {opened.filter(done).length} ใบ</span></div>
 <span>เดือนที่ประเมิน {new Date(month+'-01T00:00:00Z').toLocaleDateString('th-TH',{month:'long',year:'numeric',timeZone:'UTC'})}</span>
 <nav>{[['auto',auto.length,'แยกตามหน่วย'],['manual',manual.length,'จัดเอง'],['track',openIds.size,'เปิดแล้ว']].map(([key,count,title])=>
 <button key={key} aria-pressed={key===tab} onClick={()=>select(key)}><strong>{count}</strong>{title}</button>)}</nav></div>
 {!rotation&&tab==='auto'&&<section className="mv-box">
 <h3>นำตาราง Rotation มาใช้</h3>
 <p>คัดลอกตาราง R1–R4 พร้อมหัวเดือนจาก {link?<a target="_blank" rel="noreferrer" href={link}>Rotation ↗</a>:'Rotation'} เมนูตารางรายชั้นปี แล้ววางด้านล่าง</p>
 <textarea aria-label="ตาราง Rotation" placeholder="แพทย์　 Jul '26　 Aug '26 …" rows={4} value={text} onChange={e=>paste(e.target.value)}/>
 <button disabled={!text.trim()||!!ready.length} onClick={read}>จัดกลุ่มตามเดือนที่เลือก</button>
 <p>หากไม่มีตาราง ให้เลือก “จัดเอง”</p></section>}
 {rotation&&tab==='auto'&&<button onClick={()=>{if(!ready.length||window.confirm('ล้างทีมที่ยังไม่ได้เปิดรอบแล้ววางตารางใหม่?')){reset();tell('')}}}>เปลี่ยนตาราง</button>}
 {tab==='track'?<>
 <h3>ติดตามการเซ็นชื่อ</h3>{!opened.length&&<p>เดือนนี้ยังไม่มีรอบ</p>}
 {opened.map(r=><details key={r.id} className="mv-box"><summary>{person(r.resident)} · {r.unit} · เซ็นชื่อแล้ว {r.signed.length}/{r.roster.length}</summary>
 {r.roster.map(id=><div className="mv-line" key={id}><span>{person(id)} {id===r.coordinator?'· ผู้ประสานงาน':''}</span><b>{r.signed.includes(id)?'เซ็นชื่อแล้ว':'รอเซ็นชื่อ'}</b></div>)}</details>)}</>:<>
 {tab==='manual'&&<p>เลือกทีมเฉพาะคนที่ต้องการเปิดรอบ ที่เหลือเว้นไว้ได้</p>}
 {grouped(tab==='auto'?auto:manual).map(a=>{
  const x=a[0],p=plans[x.id];
  return <div className="mv-box mv-line" key={x.id}><div><b>{x.unit?x.unit+' · '+a.length+' คน':x.name}</b>
  <small>{[...new Set(a.map(t=>t.src).filter(Boolean))].join(' / ')} {p?'✓ '+person(p.coordinator):x.unit?'· อาจารย์ '+staff.filter(t=>unitKey(t.unit)===x.unit).length+' คน':'· จัดเอง'}</small></div>
  <button onClick={()=>prepare(a)}>{p?'แก้ไขทีม':x.unit?'ตรวจทีม':'เลือกทีม'}</button></div>})}
 <button className="primary-button mv-wide" disabled={!ready.length} onClick={()=>{preview(true);check(false);top()}}>ตรวจทานก่อนเปิด {ready.length} คน</button>
 </>}
 </>}
 {team&&<>
 <button onClick={()=>{edit(null);top()}}>‹ กลับภาพรวม</button>
 <section className="mv-box">{display(team.rows)}</section>
 {team.rows[0].unit?<h3>{team.unit}</h3>:<label>หน่วยที่ประเมิน<input maxLength={80} value={team.unit} onChange={e=>edit({...team,unit:e.target.value})}/></label>}
 <h3>อาจารย์ที่ต้องเซ็นชื่อ</h3>
 {team.rows[0].unit?<>
   {staff.filter(t=>unitKey(t.unit)===team.unit).map(staffOption)}
   <details><summary>อาจารย์หน่วยอื่น ({staff.filter(t=>unitKey(t.unit)!==team.unit&&team.roster.includes(t.id)).length} คนที่เลือก)</summary>
   {staff.filter(t=>unitKey(t.unit)!==team.unit).map(staffOption)}</details>
 </>:staff.map(staffOption)}
 <label>ผู้ประสานงาน<select value={team.coordinator} onChange={e=>edit({...team,coordinator:e.target.value})}><option value="">เลือกจากผู้เซ็นชื่อ</option>
 {team.roster.map(id=><option key={id} value={id}>{person(id)}</option>)}</select></label>
 <button className="primary-button mv-wide" disabled={!team.unit.trim()||!team.roster.includes(team.coordinator)} onClick={()=>apply(false)}>ยืนยันทีมสำหรับ {team.rows.length} คน</button>
 <button onClick={()=>apply(true)}>พักไว้ก่อน</button>
 </>}
 {review&&<>
 <button onClick={()=>{preview(false);top()}}>‹ กลับไปแก้ไข</button><h3>ตรวจทาน {ready.length} คน</h3>
 <label>ผู้รับแจ้งฝ่ายการศึกษา<select value={education||''} onChange={e=>{recipient(e.target.value);check(false)}}><option value="">เลือกผู้รับแจ้ง</option>
 {people.filter(p=>p.role!=='resident').map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
 {grouped(ready).map(a=>{const p=plans[a[0].id];return <section className="mv-box" key={a[0].id}><h3>{p.unit}</h3>{display(a)}
 <p>ผู้เซ็นชื่อ {p.roster.map(person).join(' · ')}</p><small>ผู้ประสานงาน {person(p.coordinator)}</small></section>})}
 <label className="mv-check"><input type="checkbox" checked={ack} onChange={e=>check(e.target.checked)}/>ตรวจรายชื่อและทีมอาจารย์แล้ว</label>
 <button className="primary-button mv-wide" disabled={!ack||!education||!ready.length} onClick={()=>load(ready.map(x=>({...plans[x.id],resident:x.id,education})))}>เปิดพร้อมกัน {ready.length} คน</button>
 </>}
 </fieldset></div>
}
