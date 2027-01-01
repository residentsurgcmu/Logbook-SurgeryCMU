import React, { useEffect, useRef, useState } from "react";
import { BookIcon, LockIcon, XIcon, ChevronIcon, CheckIcon } from "../components/Icons";
import { agendaReader, noteRpc } from "../learningNotes";
import { loadCaseNotes, loadCasePeople } from "../residentCasesApi";
import { personName, thaiDate } from "./CaseParts";
import "./learningNotes.css";

const number = row => "เคส " + String(row.number).padStart(2,"0");
const titles = {mine:"จดส่วนตัว",read:"โน้ตร่วม",write:"เขียนโน้ตร่วม",confirm:"ตรวจทานก่อนแชร์",list:"เลือกเคส"};
const hint = <p className="ln-hint">งดชื่อผู้ป่วย HN และข้อมูลที่ระบุตัวผู้ป่วยได้</p>;
const audience = <div className="ln-info"><div><b>สมาชิก RC ทุกหน่วยอ่านได้</b><p>รวมถึงผู้ดูแลระบบและผู้ที่ไม่ได้เข้าประชุม</p></div></div>;

function useRoom(day,archive) {
  const [agenda,set] = useState({rows:[],loading:true});
  const [retry,refresh] = useState(0);
  useEffect(()=>{
    let alive=true, busy=false;
    const read=agendaReader(day);
    async function update(force=false) {
      if (busy || document.hidden) return;
      busy=true;
      try {
        const next=await read(force);
        if (alive) set(next);
      } catch {
        if (alive) set(old=>({rows:old.rows,offline:true,error:true}));
      } finally {busy=false;}
    }
    const wake=()=>update(true);
    wake();
    const timer=archive?null:setInterval(()=>update(),5000);
    document.addEventListener("visibilitychange",wake);
    window.addEventListener("focus",wake);
    return ()=>{alive=false;clearInterval(timer);document.removeEventListener("visibilitychange",wake);window.removeEventListener("focus",wake);};
  },[day,retry,archive]);
  return {...agenda,reload:()=>refresh(i=>i+1)};
}

function CaseLabel({row,live,selected,detail}) {
  const active=row.id===live?.id;
  return <span className="ln-case">
    <span className={"ln-status"+(active?" live":"")}>{active?"กำลังอภิปราย · ":""}{number(row)}{selected?" · เลือกอยู่":""}</span>
    <strong>{row.diagnosis || row.case_code}</strong>
    {detail&&<small>{row.case_code}{row.operation ? " · "+row.operation : ""}</small>}
  </span>;
}

function useShared(id,day,reading) {
  const [result,set]=useState(null);
  const [tick,bump]=useState(0);
  useEffect(()=>{
    if (!id) return;
    let alive=true, busy=false;
    async function load() {
      if (busy || document.hidden) return;
      busy=true;
      try {
        const notes=(await loadCaseNotes(id)).filter(n=>n.meeting_date===day && n.case_id===id).reverse();
        if (alive) set({id,notes});
      } catch {if(alive)set({id,error:true});}
      finally {busy=false;}
    }
    load();
    const timer=setInterval(load,reading?8000:45000);
    document.addEventListener("visibilitychange",load);
    return ()=>{alive=false;clearInterval(timer);document.removeEventListener("visibilitychange",load);};
  },[id,day,tick,reading]);
  return {...(result?.id===id?result:{}),refresh:()=>bump(t=>t+1)};
}

export default function LearningNotes({user,day,archive=false}) {
  const {rows,live,error,loading,offline,reload}=useRoom(day,archive);
  const [manual,pin]=useState(null), [target,freeze]=useState(null);
  const [page,show]=useState(""), [previous,backTo]=useState("");
  const [people,names]=useState([]), [known,mark]=useState({});
  const [text,edit]=useState(""),[saved,receipt]=useState(null),[problem,fail]=useState("");
  const [loadingNote,load]=useState(false),[writing,busy]=useState(false);
  const [copy,setCopy]=useState(""),[origin,from]=useState(""),[published,success]=useState(false);
  const dialog=useRef(),seq=useRef(0),flight=useRef(false),attempt=useRef(null);
  const selected=rows.find(r=>r.id===manual) || live;
  // Freeze the destination, including its displayed number, until the writer opts in to changing it.
  const row=page?target:selected;
  const shared=useShared(row?.id,day,page==="read");
  const dirty=page==="mine" && saved && text!==saved.body;
  const pending=dirty || writing || (["write","confirm"].includes(page) && copy.trim());
  const activeId=target?.id;
  const rpc=(name,extra)=>noteRpc(name,user.id,day,activeId,extra);

  useEffect(()=>{
    if (!page) return;
    const node=dialog.current;
    node.showModal();
    return ()=>node.close();
  },[!!page]);
  useEffect(()=>{
    dialog.current?.querySelector(".ln-body")?.scrollTo(0,0);
    if (page==="read") {
      let alive=true;
      loadCasePeople().then(p=>{if(alive)names(p);}).catch(()=>{});
      return ()=>{alive=false;};
    }
  },[page,activeId]);
  useEffect(()=>{
    if (!pending) return;
    const warn=e=>{e.preventDefault();e.returnValue="";};
    window.addEventListener("beforeunload",warn);
    return ()=>window.removeEventListener("beforeunload",warn);
  },[pending]);

  function status(id,n) {
    receipt(n);mark(old=>({...old,[id]:!!n.body.trim()}));
  }
  async function readPrivate(next) {
    const token=++seq.current;
    load(true);edit("");receipt(null);fail("");
    try {
      const n=await noteRpc("get_resident_private_note",user.id,day,next.id);
      if (token===seq.current) {status(next.id,n);edit(n.body);}
    } catch {if (token===seq.current)fail("อ่านบันทึกส่วนตัวไม่ได้");}
    finally {if (token===seq.current)load(false);}
  }
  async function save() {
    if (flight.current || !dirty) return;
    const token=seq.current;
    flight.current=true;busy(true);fail("");
    try {
      const n=await rpc("save_resident_private_note",{p_body:text,p_expected_revision:saved.revision});
      if (token===seq.current) status(activeId,n);
    } catch(e) {
      if (token!==seq.current) return;
      if (e.code==="PT409") {
        const latest=await rpc("get_resident_private_note").catch(()=>null);
        if (latest?.body===text) status(activeId,latest);
        else fail("มีการแก้ไขจากอีกหน้าหนึ่ง คัดลอกข้อความของคุณก่อนโหลดฉบับล่าสุด");
      } else fail("ยังไม่ได้บันทึก กรุณาลองอีกครั้ง");
    } finally {flight.current=false;busy(false);}
  }
  useEffect(()=>{
    if (!dirty || writing || problem) return;
    const timer=setTimeout(save,550);
    return ()=>clearTimeout(timer);
  },[text,saved,writing,problem,page,activeId]);

  function go(next,item=selected) {
    if (flight.current) return;
    ++seq.current;fail("");success(false);freeze(item);show(next);
    if (next==="mine") readPrivate(item);
  }
  function close() {
    if (flight.current) return;
    if (pending && !window.confirm("ข้อความที่ยังไม่ได้บันทึกหรือแชร์จะหายไป ออกและทิ้งข้อความนี้หรือไม่?")) return;
    go("",null);edit("");receipt(null);setCopy("");attempt.current=null;
  }
  function choose() {
    backTo(page);go("list",row);
  }
  function select(item) {
    pin(item.id===live?.id?null:item.id);
    go(page==="list"?previous:page,item);
  }
  function compose(value="") {
    from(page);setCopy(value);show("write");fail("");attempt.current=null;
  }
  async function publish() {
    if (!copy.trim() || flight.current || page!=="confirm") return;
    flight.current=true;busy(true);fail("");
    try {
      const body=copy.trim();
      if (attempt.current?.body!==body || attempt.current?.id!==activeId)
        attempt.current={id:activeId,body,key:crypto.randomUUID()};
      await rpc("publish_resident_conference_note",{p_body:body,p_request_id:attempt.current.key});
      attempt.current=null;setCopy("");success(true);show("read");shared.refresh();
    } catch {fail("ยังยืนยันการแชร์ไม่ได้ ลองส่งข้อความเดิมอีกครั้ง");}
    finally {flight.current=false;busy(false);}
  }
  function back() {
    if (page==="list") go(previous,target);
    if (page==="confirm") {fail("");show("write");}
    if (page==="write" && (!copy.trim() || window.confirm("ทิ้งร่างโน้ตร่วมและกลับไปหน้าก่อนหรือไม่?"))) {
      setCopy("");show(origin);fail("");
    }
  }
  const conflict=problem.startsWith("มีการแก้ไข");
  const canChange=page==="mine"||page==="read";
  const changeButton=<button type="button" className="ln-switch" disabled={!!dirty||writing} onClick={choose}>เปลี่ยนเคส <ChevronIcon size={15}/></button>;
  return <>
    <section className="ln-bar" aria-label="จดความรู้วันศุกร์">
      {selected ? <>
        <CaseLabel row={selected} live={live}/>{changeButton}
        <div className="ln-actions">
          <button className="ln-primary" onClick={()=>go("mine")}><LockIcon size={17}/>{known[selected.id]?"จดต่อ":"จดส่วนตัว"}</button>
          <button className="ln-secondary" onClick={()=>go("read")}><BookIcon size={17}/>โน้ตร่วม{shared.notes?' ('+shared.notes.length+')':''}</button>
        </div>
        {manual && live && selected.id!==live.id && <button className="ln-link" onClick={()=>pin(null)}>กลับไป{number(live)}</button>}
      </> : <>
        <div className="ln-case"><strong>จดความรู้วันศุกร์</strong>
          <small>{loading?"กำลังโหลดเคส":error?"โหลดรายการไม่ได้":!rows.length?"ยังไม่มีเคสในรายการ":offline?"เชื่อมต่อจอนำเสนอไม่ได้ เลือกเคสเองได้":"เลือกเคสที่ต้องการจดหรืออ่านโน้ตร่วม"}</small>
        </div>
        {!loading&&(rows.length?<button className="ln-secondary" onClick={choose}>เลือกเคส</button>:<button className="ln-link" onClick={reload}>โหลดใหม่</button>)}
      </>}
    </section>
    {page&&<dialog className="ln-overlay" aria-labelledby="ln-title" ref={dialog} onCancel={e=>{e.preventDefault();close();}}>
      <div className="ln-sheet">
        <div className="ln-header">
          {canChange?(page==="mine"?<LockIcon/>:<BookIcon/>):<button className="ln-icon" aria-label="ย้อนกลับ" disabled={writing} onClick={back}>‹</button>}
          <h2 id="ln-title">{titles[page]}</h2>
          <button className="ln-icon" aria-label="ปิด" disabled={writing} onClick={close}><XIcon/></button>
        </div>
        {page!=="list"&&<div className="ln-context"><CaseLabel row={target} live={live} detail/>{canChange&&changeButton}</div>}
        {page!=="list"&&live&&activeId!==live.id&&<div className="ln-alert" role="status">
          <div><b>ห้องกำลังอภิปราย{number(live)}</b><p>หน้านี้ยังเป็น{number(target)}</p></div>
          {canChange&&<button className="ln-secondary" disabled={!!dirty||writing} onClick={()=>select(live)}>ไป{number(live)}</button>}
        </div>}
        <div className="ln-body">
          {page==="list"&&<>
            <h3>ประชุมวันที่ {thaiDate(day)}</h3>
            {rows.map(r=><button key={r.id} className="ln-item" aria-current={r.id===activeId} onClick={()=>select(r)}>
              <CaseLabel row={r} live={live} selected={r.id===activeId} detail/><ChevronIcon/>
            </button>)}
          </>}
          {page==="mine"&&<>
            <label className="ln-label" htmlFor="ln-private"><LockIcon size={17}/>เฉพาะฉัน</label>
            {loadingNote?<p>กำลังโหลด…</p>:saved&&<>
              <textarea id="ln-private" rows={5} maxLength={1000} placeholder="สิ่งที่ได้เรียนรู้ หรือเรื่องที่อยากทบทวน…" value={text}
                onChange={e=>{edit(e.target.value);if(!conflict)fail("");}}/>
              {!problem&&<div className="ln-saved" role="status">{dirty||writing?"กำลังบันทึก…":saved.revision?<><CheckIcon/>บันทึกส่วนตัวแล้ว · {number(target)}</>:"บันทึกอัตโนมัติเมื่อพิมพ์"}</div>}
              {hint}
            </>}
          </>}
          {page==="read"&&<>
            {published&&<div className="ln-saved" role="status"><CheckIcon/>แชร์แล้ว · {number(target)}</div>}
            <div className="ln-row"><b>โน้ตร่วม {shared.notes&&'('+shared.notes.length+')'}</b>
              <button className="ln-secondary" onClick={()=>compose()}>เขียนโน้ตร่วม</button></div>
            {shared.error?<button className="ln-link" onClick={shared.refresh}>โหลดโน้ตร่วมอีกครั้ง</button>:!shared.notes?<p>กำลังโหลด…</p>:!shared.notes.length?<p>ยังไม่มีโน้ตร่วมสำหรับเคสนี้</p>:
              shared.notes.map(n=><article key={n.id} className="ln-card">
                <div className="ln-row"><b>{n.author_id===user.id?"คุณ":personName(people,n.author_id)}</b>
                <small>{new Date(n.created_at).toLocaleTimeString("th-TH",{hour:"2-digit",minute:"2-digit",timeZone:"Asia/Bangkok"})} น.</small></div><p>{n.body}</p>
              </article>)}
            {audience}
          </>}
          {page==="write"&&<>{audience}
            <label className="ln-label" htmlFor="ln-copy">{origin==="mine"?"แก้สำเนาให้เหลือเฉพาะส่วนที่จะแชร์":"ประเด็นที่อยากแชร์"}</label>
            <textarea id="ln-copy" rows={5} maxLength={1000} value={copy} onChange={e=>setCopy(e.target.value)}/>{hint}
          </>}
          {page==="confirm"&&<>{audience}<article className="ln-card"><b>{user.name} · {thaiDate(day)}</b><p>{copy.trim()}</p></article>{hint}</>}
          {problem&&<div role="alert"><p>{problem}</p>
            {page==="mine"&&<button className="ln-link" onClick={()=>{
              if (!saved || (conflict&&window.confirm("ทิ้งข้อความในช่องนี้และโหลดฉบับล่าสุด?"))) readPrivate(target);
              else if (!conflict) save();
            }}>{conflict?"โหลดฉบับล่าสุด":"ลองอีกครั้ง"}</button>}
          </div>}
        </div>
        {page==="mine"&&<div className="ln-footer">
          <button className="ln-primary" disabled={!!dirty||writing} onClick={close}>เสร็จแล้ว</button>
          <button className="ln-link" disabled={!text.trim()||!!dirty||writing} onClick={()=>compose(text)}>แก้สำเนาก่อนแชร์ <ChevronIcon size={16}/></button>
        </div>}
        {page==="write"&&<div className="ln-footer"><button className="ln-primary" disabled={!copy.trim()} onClick={()=>show("confirm")}>ตรวจทานก่อนแชร์</button></div>}
        {page==="confirm"&&<div className="ln-footer">
          <button className="ln-primary" disabled={writing} onClick={publish}>{writing?"กำลังแชร์…":"ยืนยันแชร์ · "+number(target)}</button>
          <button className="ln-link" disabled={writing} onClick={back}>กลับไปแก้ไข</button>
        </div>}
      </div>
    </dialog>}
  </>;
}
