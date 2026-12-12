import React,{useEffect,useState} from 'react';
import {bangkokHm} from '../seatMap.js';
import {loadMySeatEvents} from '../seatMapApi.js';
import {room,shortZone,seatLine,slots,actionFor,seatSearch} from './model.js';
import {closest,draftExport,movements,shift,tones} from './live.js';
import {download} from './exports.js';
import {Btn} from './Icons.jsx';

export function SelectSeat({title,seat,pick,exclude}) {
  return <label className="r4-select">{title}
    <select value={seat} onChange={e=>pick(e.target.value)}>
      {!seat&&<option value="">เลือกที่นั่ง</option>}
      {slots.map(({seat_code:k,zone})=><option key={k} value={k} disabled={exclude===k}>{k} · {shortZone[zone]}</option>)}
    </select>
  </label>
}

export function SeatInfo({map,focus,cells,last,pick,onSeat,manage,busy}) {
  const seat=map.seats.find(s=>s.seat_code===focus);
  if(!seat)return <small>แตะที่นั่งบนผัง หรือเลือกจากรายการเพื่อดูรายละเอียด</small>;
  const cell=cells[focus],action=onSeat&&actionFor(map,seat,manage);
  const nearby=!action&&!manage&&['held','taken','free'].includes(cell.state)?closest(map,focus):[];
  return <>
    {last===focus && !map.me.seat && <small>ครั้งก่อนคุณนั่ง {last}</small>}
    <div className="r4-seat" aria-live="polite">
      <b>{focus}</b>
      <div><strong>{shortZone[seat.zone]} · {seatLine(seat)}</strong>
        <small>{cell.symbol} {cell.label}{seat.occupant?' · '+seat.occupant.name:''}</small>
      </div>
    </div>
    {action&&<Btn className="r4-main" icon="chair" disabled={busy} onClick={()=>onSeat(seat)}>
      {{manage:'จัดที่นั่ง',hold:'เลือกที่นั่ง',resume:'ยืนยันการเลือก'}[action]} {focus}
    </Btn>}
    {nearby.length>0&&<div><small>ที่ว่างใกล้เคียง</small><div className="r4-line">
      {nearby.map(({seat_code:k})=><Btn key={k} onClick={()=>pick(k)}>{k}</Btn>)}
    </div></div>}
  </>;
}

export function Find({map,choose}) {
  const [query,set]=useState('');
  const results=seatSearch(map,query);
  return <>
    <input type="search" autoComplete="off" autoFocus value={query} onChange={e=>set(e.target.value)}
      placeholder="ชื่อผู้เข้าร่วม โซน หรือรหัส" aria-label="ค้นหาในผัง"/>
    <section className="r4-list" aria-label="ผลการค้นหา">
      {results.map(s=><Btn key={s.seat_code} onClick={()=>choose(s.seat_code)}>
        <b>{s.seat_code}</b> {s.occupant?.name||shortZone[s.zone]}
      </Btn>)}
      {!results.length&&<small>ไม่พบที่นั่งที่ตรงกันในผังนี้</small>}
    </section>
  </>;
}

export function Pulse({data,choose}) {
  const {taken,free,held,present,zones}=data;
  const waiting=present.filter(p=>!p.seat_code);
  return <>
    <div className="r4-ring" style={{'--portion':(taken/64*100)+'%'}}><div>
      <small>ยืนยันที่นั่ง</small><strong>{taken} / 64</strong><small>ว่าง {free} · รอยืนยัน {held}</small>
    </div></div>
    <div className="r4-zones">
      {Object.entries(zones).map(([k,z])=><div key={k}>
        <span>{z.name}</span><b>{z.count}/{z.total}</b>
        <progress value={z.count} max={z.total} aria-label={z.name}/>
      </div>)}
    </div>
    <div className="r4-stats">{[[present.length,'เช็กอิน'],[taken,'มีที่นั่ง'],[waiting.length,'ยังไม่มีที่']].map(([n,t])=><div key={t}><b>{n}</b><small>{t}</small></div>)}</div>
    <small>เช็กอินแล้ว ยังไม่มีที่นั่ง</small>
    <div className="r4-list">{waiting.length?waiting.map(p=><span key={p.user_id}>{p.name}</span>):'ไม่มีรายการ'}</div>
    <small>เช็กอินล่าสุด</small>
    <div className="r4-list">{[...present].sort((a,b)=>Date.parse(b.checked_in_at)-Date.parse(a.checked_in_at)).slice(0,4).map(p=>
      <Btn key={p.user_id} disabled={!p.seat_code} onClick={()=>choose(p.seat_code)}>
        <b>{bangkokHm(p.checked_in_at)}</b> {p.name} {p.seat_code}
      </Btn>)}</div>
  </>;
}

const roles={Moderator:'Moderator',Chairman:'Chairman',Presenter:'ผู้นำเสนอ',Discussant:'ผู้ร่วมอภิปราย'};
export function Spotlight({focus,pick,occ,setRole}) {
  return <>
    <strong>เน้นตำแหน่งผู้ทำหน้าที่</strong>
    <small>เลือกผู้นั่งและบทบาทเพื่อไฮไลต์บนเครื่องนี้ชั่วคราว การเข้าร่วมของแต่ละเคสยังบันทึกในหน้าประชุมวันศุกร์</small>
    <SelectSeat title="ตำแหน่ง" seat={focus} pick={pick}/>
    {occ[focus]?<>
      <strong>{occ[focus].name}</strong>
      <select value={occ[focus].role} onChange={e=>setRole(e.target.value)} aria-label="ไฮไลต์บทบาท">
        <option value="">ไม่เน้นตำแหน่งนี้</option>
        {Object.entries(roles).map(([k,v])=><option key={k} value={k}>{v}</option>)}
      </select>
    </>:<small>เลือกที่นั่งที่มีผู้ยืนยันแล้ว</small>}
    <div className="r4-list">
      {Object.entries(occ).filter(([,p])=>p.role).map(([k,p])=><Btn key={k} onClick={()=>pick(k)}>
        <b style={{background:tones[p.role],color:'white'}}>{k}</b>{roles[p.role]} · {p.name}
      </Btn>)}
    </div>
  </>;
}

export function useTimeline(sessionId,enabled,admin,report) {
  const [state,setState]=useState(null);
  useEffect(()=>{
    if(!enabled){setState(null);return;}
    let cancelled=false;
    const source=admin ? Promise.resolve(report?.session?.id===sessionId?report.events:[]) : loadMySeatEvents(sessionId);
    source.then(rows=>{
      if(!cancelled) {
        const moves=movements(rows);
        setState({moves,index:moves.length-1});
      }
    }).catch(()=>{if(!cancelled)setState({error:true})});
    return ()=>{cancelled=true};
  },[enabled,sessionId,admin,report]);
  return [state,index=>setState(prev=>({...prev,index}))];
}

export function Timeline({state,seek,admin}) {
  const steps=state?.moves, index=state?.index, step=steps?.[index];
  return <>
    <strong>{admin?'ประวัติการใช้ที่นั่งทั้งห้อง':'ประวัติการใช้ที่นั่งของฉัน'}</strong>
    {!admin&&<small>แสดงเฉพาะการย้ายของคุณ ตำแหน่งอื่นในภาพย้อนหลังไม่ได้บอกว่าที่นั่งว่าง</small>}
    {!state?<small>กำลังอ่านประวัติ…</small>:state.error?<small role="alert">โหลดประวัติไม่ได้</small>:!step?<small>ยังไม่มีประวัติที่นั่ง</small>:<>
      <div className="r4-seat"><b>{step.to||step.from}</b>
        <div><strong>{step.to?(step.from?'ย้ายจาก '+step.from+' ไป '+step.to:'นั่งที่ '+step.to):'คืนที่นั่ง '+step.from}</strong>
          <small>{bangkokHm(step.at)} น. · เหตุการณ์ {index+1} / {steps.length}</small></div>
      </div>
      <input type="range" min="0" max={steps.length-1} disabled={steps.length<2} value={index} aria-label="ลำดับเหตุการณ์" onChange={e=>seek(Number(e.target.value))}/>
      <div className="r4-line">
        <Btn icon="back" disabled={index===0} onClick={()=>seek(index-1)}>ก่อนหน้า</Btn>
        <Btn icon="next" disabled={index===steps.length-1} onClick={()=>seek(index+1)}>ถัดไป</Btn>
      </div>
    </>}
  </>;
}

export function Draft({layout,setLayout,item,setItem,move,message}) {
  return <>
    <strong>จัดผังฉบับร่าง</strong>
    <small>ลากโต๊ะหรือเก้าอี้บนผัง 2D หรือขยับด้วยปุ่ม ร่างนี้อยู่บนหน้าจอนี้เท่านั้น ใช้ไฟล์ JSON ส่งตรวจตามขั้นตอนเดิม</small>
    <select aria-label="รายการที่จัดวาง" value={item} onChange={e=>setItem(e.target.value)}>
      {layout.chairs.map(q=><option value={q.seat_code} key={q.seat_code}>เก้าอี้ {q.seat_code}</option>)}
      {layout.desks.map((d,i)=><option value={d.id} key={d.id}>โต๊ะ {i+1} · {shortZone[d.zone]||'โต๊ะกลาง'}</option>)}
    </select>
    <div className="r4-line">
      {[[0,-.1,'ขึ้น','↑'],[-.1,0,'ซ้าย','←'],[.1,0,'ขวา','→'],[0,.1,'ลง','↓']].map(([dx,dz,label,arrow])=>
        <Btn key={label} label={'ขยับ'+label} onClick={()=>move('',item,dx,dz)}>{arrow}</Btn>)}
    </div>
    {message&&<small role="status">{message}</small>}
    <Btn className="r4-main" onClick={()=>download('RC-Room-v4-draft.json',JSON.stringify(draftExport(layout),null,2),'application/json')}>ดาวน์โหลดร่าง JSON</Btn>
    <Btn disabled={layout===room} onClick={()=>setLayout(room)}>คืนค่าผังเดิม</Btn>
  </>;
}

export function useDraft() {
  const [layout,setLayout]=useState(room),[item,setItem]=useState('L1'),[message,tell]=useState('');
  function move(kind,k,x,z) {
    setItem(k);
    if(Math.abs(x)<.05&&Math.abs(z)<.05)return;
    const next=shift(layout,k,x,z);
    if(!next){tell('ตำแหน่งทับกันหรืออยู่นอกห้อง');return;}
    tell('ย้ายแล้วในฉบับร่าง');setLayout(next);
  }
  return {layout,item,move,message,setItem,setLayout:l=>{tell('');setLayout(l)}};
}
