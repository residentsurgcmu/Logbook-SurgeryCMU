import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import ConferenceProjector from "../src/features/ConferenceProjector";
import ConferenceToolbar from "../src/features/ConferenceToolbar";
import { thaiDate } from "../src/residentAssessmentRules";
import { cases, groups, stages, people, personName } from "./model";
import { openRoom } from "./store";
import "../src/tokens.css";
import "../src/features/conferenceDesk.css";
import "./style.css";

const dates = ["03","03","04","04","05","06","06","07","08","09"];
const rows = cases.map((c, i) => ({
  id: c.id, diagnosis: c.diagnosis, age_years: c.age, sex: c.sex === "ชาย" ? "male" : "female",
  admit_date: "2026-12-" + dates[i], treatment_type: c.kind === "Operation" ? "operative" : "conservative",
  operation: c.kind === "Operation" ? c.actual : "", management: c.kind === "Management" ? c.actual : "", media_count: c.media.length,
}));
const audience = new URLSearchParams(location.search).get("screen") === "room";
const roomUrl = new URL(location.href);
roomUrl.searchParams.set("screen","room");
const guestFaculty = people.filter(p => p.role === "staff");
const speaker = (card, slot) => personName(card.speakers?.[slot]) || stages[slot]?.mic || "Moderator";
const icons = {
  mic: <><rect x="8" y="2" width="8" height="13" rx="4"/><path d="M5 11a7 7 0 0 0 14 0m-7 7v4m-3 0h6"/></>,
  screen: <><rect x="2" y="3" width="20" height="14" rx="2"/><path d="M12 17v4m-5 0h10"/></>,
  arrow: <path d="M4 12h16m-6-6 6 6-6 6"/>, pause: <path d="M8 5v14m8-14v14"/>,
  people: <><circle cx="9" cy="7" r="3"/><path d="M3 20v-3a6 6 0 0 1 12 0v3m1-16a3 3 0 0 1 0 6m2 4q4 0 4 5"/></>,
};
function Icon({ name }) {
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{icons[name]}</svg>;
}
function TrainingImage({index}) {
  return <svg className="training" viewBox="0 0 320 116" aria-hidden="true">
    <rect width="320" height="116" fill="#253f40"/><g transform={index % 2 ? "translate(-25,-28) scale(1.3)" : undefined}>
      <rect x="58" y="15" width="205" height="86" rx="18" fill="#b98572"/><rect x="64" y="21" width="193" height="74" rx="14" fill="#d7a48e"/>
      <path d="M80 59Q140 67 235 56" fill="none" stroke="#955f54" strokeWidth="4"/>
      {[96,119,142,165,188,211].map(x=><path key={x} d={`M${x} 47q-5 12 3 24m-5-1q8 4 12-2`} fill="none" stroke="#345957" strokeWidth="2.5" strokeLinecap="round"/>)}
    </g>
  </svg>;
}
function Board({item, card, paused}) {
  const step = stages[card.stage], count = `เคส ${cases.indexOf(item)+1} / ${cases.length}`;
  const mic = card.guest ? personName(card.guest) : speaker(card,card.stage);
  if (paused) return <section className="stage pause-board"><span className="eyebrow">{count} · พักการนำเสนอ</span><div className="pause-icon"><Icon name="pause"/></div>
    <h2>พักดู X-ray / CT</h2><p>{item.diagnosis}</p><div className="cue"><strong>กลับมาที่ช่วง{step.name}</strong><span>{mic}</span></div></section>;
  return <section className="stage">
    <div className="stage-top"><span className="eyebrow">New Case Admission</span><span>{count}</span></div>
    <ol className="step-strip" aria-label="ขั้นการอภิปราย">{stages.map((s,i)=><li key={s.name} className={i===card.stage?"now":i<card.stage?"past":""} aria-current={i===card.stage?"step":undefined}><i/>{s.name}</li>)}</ol>
    <div className="diagnosis"><span>Diagnosis</span><h2>{item.diagnosis}</h2><p>{item.age} ปี · {item.sex}</p></div>
    <div className="cue"><span>{card.stage===2 ? item.kind : "ประเด็นในช่วงนี้"}</span><strong>{card.stage===2 ? item.actual : step.prompt}</strong></div>
    {card.image!=null && card.stage>=2 && <figure className="photo"><TrainingImage index={card.image}/><figcaption>ภาพสาธิต {card.image+1}/{item.media.length} · {item.media[card.image]}</figcaption></figure>}
    <div className="microphones"><div><Icon name="mic"/><span>กำลังพูด<strong>{mic}</strong></span></div>
      <div><span>{card.guest?"คืนไมค์ให้":"ถัดไป"}<strong>{speaker(card,card.guest?card.stage:card.stage+1)}</strong></span></div></div>
  </section>;
}
function Controls({item, card, paused, send}) {
  const [guests,setGuests] = useState(false), [speakers,setSpeakers] = useState(false);
  const act = (type, more={}) => send({type,caseId:item.id,stage:card.stage,...more});
  if (paused) return <div className="controls"><button type="button" className="primary" onClick={()=>act("pause",{value:false})}><Icon name="arrow"/>กลับเข้าเคสเดิม</button></div>;
  return <div className="controls">
    <button className="primary" type="button" onClick={()=>card.guest?act("guest",{person:null}):act("next")}><Icon name={card.guest?"mic":"arrow"}/>
      {card.guest?"คืนไมค์ให้"+speaker(card,card.stage):stages[card.stage].action}</button>
    <div className="actions"><button className="secondary" type="button" onClick={()=>act("pause",{value:true})}><Icon name="pause"/>พักดู X-ray / CT</button>
      {!card.guest && <button className="secondary" type="button" aria-expanded={guests} onClick={()=>setGuests(!guests)}><Icon name="mic"/>เชิญอาจารย์</button>}
      <button className="link" type="button" aria-expanded={speakers} onClick={()=>setSpeakers(!speakers)}>ระบุผู้ถือไมค์</button></div>
    {speakers && <div className="speaker-settings">{[card.stage,card.stage+1].filter(i=>stages[i]).map(i=><label key={i} className="select-label">{i===card.stage?"ผู้พูดในช่วงนี้":"ผู้พูดถัดไป"}
      <select value={card.speakers?.[i]||""} onChange={e=>act("speaker",{slot:i,person:e.target.value})}><option value="">{stages[i].mic}</option>
        {people.filter(p=>p.role===(i===3?"staff":"resident")).map(p=><option key={p.id} value={p.id}>{personName(p.id)}</option>)}</select></label>)}</div>}
    {guests && !card.guest && <div className="options" aria-label="เชิญอาจารย์ชั่วคราว">{guestFaculty.map(p=><button key={p.id} className="secondary" type="button" onClick={()=>{setGuests(false);act("guest",{person:p.id});}}>{personName(p.id)}</button>)}</div>}
    {card.stage>=2 && item.media.length>0 && <div className="media-actions">{card.image==null
      ? <button className="secondary" type="button" onClick={()=>act("media",{index:0})}>เปิดภาพ intraoperative findings</button>
      : <>{item.media.map((_,i)=><button key={i} className="secondary" type="button" aria-pressed={card.image===i} onClick={()=>act("media",{index:i})}>ภาพ {i+1}</button>)}
        <button type="button" className="link" onClick={()=>act("media",{index:null})}>ปิดภาพ</button></>}</div>}
  </div>;
}
function Moderators({room,actor,chooseActor,send}) {
  const [edit,setEdit] = useState(false);
  return <section className="panel"><div className="panel-head"><h2>Moderator ประจำรอบ</h2><button type="button" className="link" aria-expanded={edit} onClick={()=>setEdit(!edit)}>{edit?"เสร็จ":"จัดรายชื่อ"}</button></div>
    <div className="person-strip">{room.moderators.map(id=><span className="person-pill" key={id}>{personName(id)}</span>)}</div>
    {edit && <><p className="hint">เลือก 1–2 คนสำหรับรอบนี้</p><div className="checks">{people.map(p=>{
      const checked=room.moderators.includes(p.id);
      return <label key={p.id}><input type="checkbox" checked={checked} disabled={checked?room.moderators.length===1:room.moderators.length===2}
        onChange={e=>send({type:"moderator",person:p.id,checked:e.target.checked})}/>{personName(p.id)}</label>;
    })}</div></>}
    {room.moderators.length===2 && <label className="select-label">ทดลองคุมจอในชื่อ<select value={actor} onChange={e=>chooseActor(e.target.value)}>
      {room.moderators.map(id=><option key={id} value={id}>{personName(id)}</option>)}</select></label>}
  </section>;
}
function Participants({room,send}) {
  const [pinned,setPinned] = useState("");
  const [expanded,setExpanded] = useState(["presenter"]);
  const id = pinned || room.active || room.table.selected, card = room.cards[id];
  const total = groups.reduce((n,g)=>n+card.members[g.id].length,0);
  return <section className="panel participants"><div className="panel-head"><h2>ผู้ร่วมอภิปรายรายเคส</h2><span className="count">{total} รายการ</span></div>
    <label className="select-label">ลงรายชื่อในเคส<select value={id} onChange={e=>setPinned(e.target.value===room.active?"":e.target.value)}>
      {cases.map((c,i)=><option key={c.id} value={c.id}>{i+1}. {c.diagnosis}</option>)}</select></label>
    {pinned && room.active && pinned!==room.active && <button className="link" type="button" onClick={()=>setPinned("")}>กลับไปลงชื่อเคสปัจจุบัน</button>}
    {groups.map(g=><div className="group" key={g.id}><button className="group-head" type="button" aria-expanded={expanded.includes(g.id)}
      onClick={()=>setExpanded(v=>v.includes(g.id)?v.filter(k=>k!==g.id):[...v,g.id])}><span>{g.name}</span><span>{card.members[g.id].length} &nbsp; {expanded.includes(g.id)?"−":"+"}</span></button>
      {expanded.includes(g.id) && <div className="checks">{people.filter(p=>p.role===g.role).map(p=><label key={p.id}><input type="checkbox"
        checked={card.members[g.id].includes(p.id)} onChange={e=>send({type:"member",caseId:id,group:g.id,person:p.id,checked:e.target.checked})}/>{personName(p.id)}</label>)}</div>}
    </div>)}
  </section>;
}
function RosterDialog({onClose,children}) {
  const ref=useRef(null);
  useLayoutEffect(()=>{const node=ref.current;node.showModal();return ()=>node.close();},[]);
  return <dialog className="roster-dialog" aria-label="รายชื่อในรอบประชุม" ref={ref} onCancel={e=>{e.preventDefault();e.stopPropagation();onClose();}}>
    <div className="roster-head"><h2>รายชื่อในรอบประชุม</h2><button type="button" className="secondary" onClick={onClose}>ปิด</button></div>{children}</dialog>;
}
function App(){
  const [room,setRoom]=useState(null), [error,setError]=useState(""), [roster,setRoster]=useState(false);
  const [actorId,setActorId]=useState(()=>{try{return sessionStorage.getItem("rc-friday-actor");}catch{return null;}});
  const connection=useRef(null);
  useEffect(()=>{
    let alive=true, sequence=0, adapter;
    async function refresh() {
      if (!adapter || !alive) return;
      const n=++sequence;
      try {const latest=await adapter.read();if(alive && n===sequence)setRoom(latest);}
      catch(e){if(alive)setError(e.message);}
    }
    openRoom(refresh).then(async value=>{
      adapter=value;
      if (!alive) {adapter.close?.();return;}
      connection.current={adapter,refresh};await refresh();
    }).catch(e=>{if(alive)setError(e.message);});
    return ()=>{alive=false;connection.current=null;adapter?.close?.();};
  },[]);
  const actor=room?.moderators.includes(actorId)?actorId:room?.moderators[0];
  const send=useCallback(async action=>{
    const conn=connection.current;
    if (!conn || !actor || audience) return;
    try { await conn.adapter.act(action,actor);setError(""); }
    catch(e){setError(e.message);}
    await conn.refresh();
  },[actor]);
  const selected=rows.findIndex(r=>r.id===room?.table.selected);
  const setIndex=useCallback(n=>{
    const i=typeof n==="function"?n(selected):n;
    if (rows[i]) void send({type:"table",selected:rows[i].id});
  },[selected,send]);
  function chooseActor(id){setActorId(id);try{sessionStorage.setItem("rc-friday-actor",id);}catch{}}
  const item=cases.find(c=>c.id===room?.active), card=item && room.cards[item.id];
  const exit=()=>{setRoster(false);void send({type:"exit"});};
  const back=()=>{if(item)void send({type:"queue",caseId:item.id,stage:card.stage});};
  const rosterPanels=room && <><Moderators room={room} actor={actor} chooseActor={chooseActor} send={send}/><Participants room={room} send={send}/></>;
  const alert=error && <p role="alert" className="room-error">{error}</p>;
  return <><header className="bar"><div className="brand"><img src="/rc-relay-v1-180.png" width="38" height="38" alt=""/><span>Resident Corner</span></div><span className="preview">Preview · ข้อมูลสมมติ</span></header>
    <main className="rehearsal-home conference-control"><div className="title-row"><div><span className="eyebrow">ประชุมวันศุกร์</span><h1>Friday Conference</h1></div>
      {!audience && <a className="secondary open-room" href={roomUrl.href} target="_blank" rel="noopener"><Icon name="screen"/>เปิดจอห้อง</a>}</div>
      {!room && <p role="status">กำลังโหลดรอบสาธิต…</p>}{!room?.presenting && alert}
      {room && !room.presenting && (audience ? <p role="status">รอ Moderator กดเริ่มการนำเสนอ</p>
        : <><ConferenceToolbar label={`ประชุมวันศุกร์ที่ ${thaiDate("2026-12-11")}`} detail={`${cases.length} เคส`} onPresent={()=>send({type:"start"})}/>
          <div className="setup-roster">{rosterPanels}</div><p className="foot">รอบสาธิต · {connection.current?.adapter.persistent?"บันทึกในเบราว์เซอร์นี้ เปิดสองแท็บเพื่อทดลองคุมจอร่วมกัน":"บันทึกได้ขณะเปิดหน้านี้"}</p></>)}
    </main>
    {room?.presenting && <ConferenceProjector rows={rows} index={Math.max(selected,0)} setIndex={setIndex} size={room.table.size}
      setSize={size=>send({type:"table",size})} discussion audience={audience} onExit={exit} onBack={back}
      onDeck={i=>send({type:"open",caseId:rows[i].id})} showingDeck={Boolean(item)}
      tableTools={!audience && <button type="button" title="รายชื่อในรอบประชุม" aria-label="รายชื่อในรอบประชุม" onClick={()=>setRoster(true)}><Icon name="people"/></button>}
      overlay={<>{alert}{roster && <RosterDialog onClose={()=>setRoster(false)}>{rosterPanels}</RosterDialog>}</>}>
      {item && <div className={audience?"discussion-workspace room-display":"discussion-workspace layout"}><div className="lead">
        <Board item={item} card={card} paused={room.paused}/>
        {!audience && <Controls key={item.id+card.stage} item={item} card={card} paused={room.paused} send={send}/>}</div>
        {!audience && <aside>{rosterPanels}</aside>}
      </div>}
    </ConferenceProjector>}
  </>;
}
createRoot(document.getElementById("rehearsal")).render(<App/>);
