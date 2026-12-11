import React, {useCallback,useEffect,useLayoutEffect,useMemo,useRef,useState} from "react";
import {fridayCommand,fridayError,fridayTableCases} from "../fridayDiscussion";
import {loadCasePeople} from "../residentCasesApi";
import {thaiDate} from "../residentAssessmentRules";
import {UserIcon} from "../components/Icons";
import ConferenceProjector from "./ConferenceProjector";
import FridayDiscussionBoard from "./FridayDiscussionBoard";
import {FridayParticipants,FridayRoomLink,FridayRoundSettings} from "./FridayRoster";
import "./conferenceDesk.css";
import "./fridayDiscussion.css";

const EMPTY=[];
function Dialog({title,onClose,children}) {
  const ref=useRef(null);
  useLayoutEffect(()=>{
    const node=ref.current, previous=document.activeElement;
    node.showModal();
    return ()=>{node.close();if(previous?.isConnected)previous.focus({preventScroll:true});};
  },[]);
  return <dialog ref={ref} className="friday-dialog" aria-label={title} onCancel={e=>{e.preventDefault();e.stopPropagation();onClose();}}>
    <header><h2>{title}</h2><button type="button" className="secondary-button" aria-label="ปิดหน้าต่าง" onClick={onClose}>×</button></header>{children}</dialog>;
}
export default function FridayDiscussionSession({day,start,rows:agenda=EMPTY,people:directory=EMPTY,user,onExit}) {
  const audience=start.kind==="audience";
  const options=useRef({start,agenda});
  const current=useRef(null), selectedId=useRef(start.id || null), epoch=useRef(0), writing=useRef(false);
  const [info,setInfo]=useState(null), [error,setError]=useState(""), [network,setNetwork]=useState("");
  const [busy,setBusy]=useState(false),[settings,setSettings]=useState(start.kind==="settings");
  const [watch,setWatch]=useState(start.kind!=="settings");
  const [reload,setReload]=useState(0);
  const [remotePeople,setPeople]=useState(null), [cached,setCached]=useState(new Map());
  const [caseError,setCaseError]=useState(""),[retryCases,setRetryCases]=useState(0),[loadedCaseKey,setLoadedCaseKey]=useState(null);
  const people=directory.length?directory:(remotePeople || EMPTY);
  const room=info?.round;
  const canControl=Boolean(!audience && room?.moderators.includes(user.id));
  const accepted=useCallback((value,n)=>{
    if(n!==epoch.current || !value || value.unchanged) return;
    const old=current.current?.round;
    if(old?.id && old.id===value.round?.id && old.version>value.round.version) return;
    current.current=value;
    if(value.round) selectedId.current=value.round.id;
    setInfo(value);
  },[]);
  useEffect(()=>{
    const n=++epoch.current;
    const {start,agenda}=options.current;
    let checking=false;
    async function read(initialize=false) {
      if(checking || (writing.current && !initialize))return;
      checking=true;
      try {
        const prev=current.current?.round, requested=selectedId.current;
        let value=await fridayCommand(day,selectedId.current,"read",prev && !initialize?{since:prev.version}:{});
        if(n!==epoch.current || (requested && requested!==selectedId.current))return;
        if(initialize && ["table","case"].includes(start.kind)) {
          if(!value.round?.presenting && (!value.round || value.round.moderators.includes(user.id))) {
            value=await fridayCommand(day,value.round?.id,"start",{caseIds:agenda.map(r=>r.id),caseId:start.kind==="case"?start.caseId:null});
          } else if(start.kind==="case" && value.round.presenting && !value.round.active && value.round.moderators.includes(user.id)) {
            value=await fridayCommand(day,value.round.id,"open",{caseId:start.caseId,expected:value.round.controlVersion});
          }
        }
        if(n!==epoch.current)return;
        accepted(value,n);setNetwork("");
        if(initialize && value.round)options.current={start:{kind:"resume",id:value.round.id},agenda};
      }catch(e){if(n===epoch.current){
        if(e?.message==="FRIDAY_ACCESS" || e?.message==="FRIDAY_MISSING"){current.current=null;setInfo(null);}
        setNetwork(fridayError(e));
      }}
      finally{checking=false;}
    }
    void read(true);
    const refresh=()=>{if(!document.hidden)void read();};
    const timer=setInterval(refresh,2000);
    window.addEventListener("focus",refresh);document.addEventListener("visibilitychange",refresh);
    return ()=>{++epoch.current;clearInterval(timer);window.removeEventListener("focus",refresh);document.removeEventListener("visibilitychange",refresh);};
  },[day,user.id,accepted,reload]);
  useEffect(()=>{
    if(directory.length)return;
    let alive=true;
    loadCasePeople().then(p=>{if(alive)setPeople(p);}).catch(()=>{if(alive)setNetwork("โหลดรายชื่อผู้ร่วมประชุมไม่สำเร็จ");});
    return ()=>{alive=false;};
  },[directory,reload]);
  const key=useMemo(()=>{
    const ids=room?.caseIds || EMPTY;
    return [...new Set(audience?ids:[...ids,...(room?.members || EMPTY).map(m=>m.caseId)])].join(",");
  },[room,audience]);
  useEffect(()=>{
    let alive=true;
    const missing=key.split(",").filter(id=>id && !agenda.some(r=>r.id===id));
    setCaseError("");
    if(missing.length) fridayTableCases(missing).then(rows=>{
      if(alive){setCached(new Map(rows.map(r=>[r.id,r])));setLoadedCaseKey(key);}
    }).catch(e=>{if(alive)setCaseError(fridayError(e));});
    else {setCached(new Map());setLoadedCaseKey(key);}
    return ()=>{alive=false;};
  },[key,agenda,retryCases]);
  const rowMap=useMemo(()=>new Map([...cached,...agenda.map(r=>[r.id,r])]),[cached,agenda]);
  const caseIds=room?.caseIds.join(",") || "";
  const rows=useMemo(()=>caseIds.split(",").map(id=>rowMap.get(id)).filter(Boolean),[rowMap,caseIds]);
  const historical=useMemo(()=>[...new Map([...rows,...agenda,...cached.values()].map(r=>[r.id,r])).values()],[rows,agenda,cached]);
  const selected=room?.active || room?.selected;
  const index=Math.max(0,rows.findIndex(r=>r.id===selected));
  const active=room?.active?rowMap.get(room.active):null;
  useEffect(()=>{
    if(!room?.id || !watch || audience)return;
    const url=new URL(location.href);
    url.searchParams.set("fridayControl",room.id);url.searchParams.set("fridayDate",day);
    history.replaceState(history.state,"",url);
  },[watch,room?.id,day,audience]);

  async function send(action,data={},otherId) {
    if(writing.current || audience)return;
    writing.current=true;setBusy(true);setError("");
    const n=epoch.current, previous=current.current?.round;
    try {
      const value=await fridayCommand(day,otherId || selectedId.current,action,{expected:previous?.controlVersion,...data});
      accepted(value,n);
      if(n===epoch.current)setNetwork("");
      return value;
    } catch(e) {
      if(n===epoch.current)setError(fridayError(e));
      try{accepted(await fridayCommand(day,selectedId.current),n);}catch{}
    } finally {writing.current=false;if(n===epoch.current)setBusy(false);}
  }
  function choose(id) {
    if(writing.current)return;
    ++epoch.current;
    selectedId.current=id; setWatch(false); current.current=null; setInfo(null);setError("");setNetwork("");
    options.current={start:{kind:"settings",id},agenda};
    setReload(v=>v+1);
  }
  async function begin() {
    if(room?.presenting){setSettings(false);setWatch(true);return;}
    const result=await send("start",{caseIds:agenda.map(r=>r.id)});
    if(result){setSettings(false);setWatch(true);}
  }
  function leave(){
    if(!audience) {const url=new URL(location.href);url.searchParams.delete("fridayControl");url.searchParams.delete("fridayDate");history.replaceState(history.state,"",url);}
    onExit?.(selected);
  }
  async function stop(){
    if(busy)return;
    if(canControl && room.presenting && !await send("stop"))return;
    leave();
  }
  function dismissSettings(){setSettings(false);if(!watch)leave();}
  function tableIndex(input) {
    const next=typeof input==="function"?input(index):input;
    if(rows[next] && rows[next].id!==selected)void send("table",{selected:rows[next].id});
  }
  const notice=(error || network || caseError) && <div className="friday-notice" role="alert">{error || network || caseError}
    <button type="button" className="link-button" onClick={()=>{setError("");if(caseError)setRetryCases(v=>v+1);else setReload(v=>v+1);}}>ลองใหม่</button></div>;
  const roster=settings && !audience && <Dialog title="รอบประชุมและ Moderator" onClose={dismissSettings}>
    {notice}{info ? <><FridayRoundSettings day={day} info={info} people={people} user={user} busy={busy} send={send} choose={choose}
      create={async()=>{if(await send("create",{},crypto.randomUUID())){setWatch(false);}}}/>
      {room && <FridayParticipants round={room} people={people} rows={historical} busy={busy} send={send} canControl={canControl}/>}
      {((!room || canControl) && agenda.length>0 || room?.presenting) && <button type="button" className="primary-button friday-begin" disabled={busy} onClick={begin}>
        {room?.presenting?"กลับไปที่จอนำเสนอ":"เริ่มการนำเสนอ"}</button>}
    </> : !notice && <p role="status">กำลังโหลดรอบประชุม…</p>}</Dialog>;
  const link=room && !audience && <FridayRoomLink day={day} id={room.id}/>;
  if(!room?.presenting || !watch || !rows.length) {
    if(settings && !audience)return roster;
    const waiting=info && !room?.presenting?"รอ Moderator เริ่มการนำเสนอ":room?.presenting && loadedCaseKey===key && !rows.length?"ไม่มีเคสในตารางรอบนี้แล้ว":"กำลังโหลดตารางประชุม…";
    const content=<><p>{thaiDate(day)}{room && ` · รอบที่ ${room.number}`}</p>{notice || <p role="status">{waiting}</p>}
      {!audience && info && <button type="button" className="secondary-button" onClick={()=>setSettings(true)}>รอบประชุมและ Moderator</button>}</>;
    return audience?<main className="friday-wait" aria-label="จอห้องประชุม"><h1>Friday Conference</h1>{content}</main>
      : <Dialog title="Friday Conference" onClose={leave}>{content}</Dialog>;
  }
  return <ConferenceProjector rows={rows} index={index} setIndex={tableIndex} size={room.size} setSize={size=>send("table",{size})}
    discussion audience={!canControl} onExit={stop} onBack={()=>send("back",{caseId:room.active})}
    onDeck={n=>send("open",{caseId:rows[n].id})} showingDeck={Boolean(room.active)}
    tableTools={!audience && <><button type="button" aria-label="รายชื่อในรอบประชุม" title="รายชื่อในรอบประชุม" onClick={()=>setSettings(true)}><UserIcon size={19}/></button>{link}
      {!canControl && <button type="button" aria-label="ออกจากจอนำเสนอ" onClick={leave}>×</button>}</>}
    overlay={<>{!settings && notice}{roster}</>}>
    {active ? <div className={canControl?"friday-workspace with-controls":"friday-workspace audience"}>
      <div><FridayDiscussionBoard key={active.id+":"+room.stage} round={room} row={active} number={index+1} total={rows.length} people={people} canControl={canControl} send={send} busy={busy}/></div>
      {canControl && <aside><FridayParticipants round={room} people={people} rows={historical} canControl busy={busy} send={send}/>
        {link}</aside>}</div> : <p role="status">เคสนี้ถูกนำออกจากรายการแล้ว</p>}
  </ConferenceProjector>;
}
