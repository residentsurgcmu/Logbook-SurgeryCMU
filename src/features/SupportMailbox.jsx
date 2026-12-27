import React, { useCallback, useEffect, useRef, useState } from "react";
import { MailIcon } from "../components/Icons";
import { ActionDialog, useDraftGuard } from "./ActionDialog";
import { mailboxRequest, mailboxCategories, mailboxPages, mailboxStates, mailboxError } from "../mailbox";
import "./supportMailbox.css";

const stamp = new Intl.DateTimeFormat("th-TH", { dateStyle:"short", timeStyle:"short", timeZone:"Asia/Bangkok" });
const dateLabel = value => value ? stamp.format(new Date(value)) : "";
const privacy = "อย่าใส่ชื่อผู้ป่วย HN คะแนนจริง รหัสผ่าน หรือ OTP";

function MailboxList({ support, request, open, compose }) {
  const [filter,setFilter] = useState(""), [offset,setOffset] = useState(0), [refresh,setRefresh] = useState(0);
  const [rows,setRows] = useState(null), [error,setError] = useState("");
  useEffect(() => {
    let live = true;
    setRows(null); setError("");
    request("list",null,{state:filter,offset}).then(data => { if(live) setRows(data); })
      .catch(e => { if(live) setError(mailboxError(e)); });
    return () => { live=false; };
  },[filter,offset,refresh,request]);
  return <section className={support?"resident-panel rc-mailbox":"resident-panel rc-mailbox mb-personal"}>
    {!support && <div className="mb-heading"><h2>เรื่องของฉัน</h2>
      <button className="primary-button" onClick={compose}>แจ้งเรื่องใหม่</button></div>}
    <div className="mb-toolbar">
      <label className="mb-filter">สถานะ<select value={filter} onChange={e=>{setFilter(e.target.value);setOffset(0);}}>
      <option value="">ทุกสถานะ</option>{Object.entries(mailboxStates).map(([key,v])=><option key={key} value={key}>{v}</option>)}</select></label>
      {support && <button className="secondary-button" onClick={()=>setRefresh(n=>n+1)}>โหลดใหม่</button>}
    </div>
    {error && <p role="alert">{error} <button className="text-button" onClick={()=>setRefresh(n=>n+1)}>ลองใหม่</button></p>}
    {!rows && !error && <p role="status">กำลังโหลดเรื่อง…</p>}
    {rows && (rows.length ? <ul className="mb-list">{rows.slice(0,15).map(t=><li key={t.id}><button className="mb-row" onClick={()=>open(t.id)}>
      <span><strong>{t.subject}</strong><small>{support ? t.sender_name+" · " : ""}{mailboxCategories[t.category]}</small><small>{dateLabel(t.updated_at)}</small></span>
      <span className="mb-meta"><b data-state={t.state}>{mailboxStates[t.state]}</b>{t.assignee_name && <small>{t.assignee_name}</small>}</span>
    </button></li>)}</ul> : <p>ยังไม่มีเรื่องในรายการนี้</p>)}
    {(offset>0 || rows?.length>15) && <div className="mb-actions"><button className="secondary-button" disabled={!offset} onClick={()=>setOffset(n=>n-15)}>ก่อนหน้า</button>
      <button className="secondary-button" disabled={!rows || rows.length<=15} onClick={()=>setOffset(n=>n+15)}>ถัดไป</button></div>}
  </section>;
}

function Compose({source,request,open,back,exitState}) {
  const [page,setPage]=useState(Object.hasOwn(mailboxPages,source)?source:"");
  const [category,setCategory]=useState(""), [subject,setSubject]=useState(""), [body,setBody]=useState("");
  const [busy,setBusy]=useState(false), [error,setError]=useState("");
  const key=useRef(null), pending=useRef(false);
  useDraftGuard(exitState, "compose", Boolean(category || subject.trim() || body.trim()), busy);
  async function submit(e) {
    e.preventDefault();
    if(pending.current)return;
    if(!category || !subject.trim() || !body.trim()){
      setError("กรุณาเลือกหมวดและกรอกหัวข้อกับข้อความให้ครบ");
      return;
    }
    const data={category,subject:subject.trim(),body:body.trim(),page};
    // Retry the same request after a lost response, but never reuse its id for edits.
    const snapshot=JSON.stringify(data);
    if(key.current?.snapshot!==snapshot) key.current={snapshot,id:crypto.randomUUID()};
    pending.current=true;
    setBusy(true); setError("");
    try { const t=await request("create",key.current.id,data); open(t.id); }
    catch(e){setError(mailboxError(e)+" ตรวจใน “เรื่องของฉัน” ก่อนแก้ไขแล้วส่งเป็นเรื่องใหม่");}
    finally{pending.current=false;setBusy(false);}
  }
  return <section className="resident-panel rc-mailbox mb-personal"><button className="mb-back text-button" disabled={busy} onClick={back}>← เรื่องของฉัน</button><h2>แจ้งเรื่องใหม่</h2>
    <form className="mb-form" onSubmit={submit}><fieldset disabled={busy}><label>หมวดเรื่อง<select value={category} required onChange={e=>setCategory(e.target.value)}>
      <option value="">เลือกหมวด</option>{Object.entries(mailboxCategories).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
      <label>หัวข้อ<input value={subject} maxLength={120} required onChange={e=>setSubject(e.target.value)}/></label>
      <label>ข้อความ<textarea value={body} maxLength={3000} required rows={4} onChange={e=>setBody(e.target.value)}/></label>
      <small>{privacy}</small>
      {page && <p className="mb-context">หน้าที่แนบ · {mailboxPages[page]} <button type="button" className="text-button" onClick={()=>setPage("")}>เอาออก</button></p>}
      {error && <p role="alert">{error}</p>}<button className="primary-button" type="submit">{busy?"กำลังส่ง…":"ส่งเรื่อง"}</button></fieldset></form></section>;
}

function CloseConversationDialog({subject, hasDraft, busy, error, onCancel, onConfirm}) {
  return <ActionDialog title="ต้องการปิดเรื่องนี้หรือไม่" busy={busy} pending="กำลังปิดเรื่อง…" error={error}
    cancel={hasDraft ? "กลับไปเขียนต่อ" : "ยกเลิก"} confirm={hasDraft ? "ทิ้งร่างและปิดเรื่อง" : "ยืนยันปิดเรื่อง"}
    danger={hasDraft} closeLabel="ยกเลิกการปิดเรื่อง" onDismiss={()=>onCancel(false)}
    onCancel={()=>onCancel(hasDraft)} onConfirm={onConfirm}>
      <p className="mb-close-subject"><MailIcon/><strong>{subject}</strong></p>
      <p className="mb-close-prompt">เมื่อปิดเรื่องแล้ว ทั้งสองฝ่าย<span>ยังคงอ่านประวัติการสนทนาได้</span> <span>แต่จะไม่สามารถส่งข้อความเพิ่มเติมได้</span></p>
      {hasDraft && <p className="mb-draft-warning"><strong>มีคำตอบที่ยังไม่ได้ส่ง</strong>หากปิดเรื่อง ร่างคำตอบจะถูกลบ</p>}
  </ActionDialog>;
}

function Conversation({id,user,support,request,back,onRead,exitState}) {
  const [thread,setThread]=useState(null), [error,setError]=useState(""), [busy,setBusy]=useState(false), [body,setBody]=useState("");
  const [offset,setOffset]=useState(0), [confirmClose,setConfirmClose]=useState(false);
  const pending=useRef(false), version=useRef(0), receipt=useRef(null), readRef=useRef(onRead), replyField=useRef(null);
  readRef.current=onRead;
  const load=useCallback(async () => {
    if(pending.current)return;
    const current=++version.current;
    try {const data=await request("open",id,{offset}); if(current===version.current){setThread(data);setError("");}}
    catch(e){if(current===version.current){setThread(null);setError(mailboxError(e));}}
  },[request,id,offset]);
  useEffect(()=>{load();const resume=()=>{if(!document.hidden)load();};document.addEventListener("visibilitychange",resume);
    return ()=>{++version.current;document.removeEventListener("visibilitychange",resume);};},[load]);
  useEffect(()=>{if(thread?.id===id && thread.unread?.length) void readRef.current?.(thread.unread);},[thread,id]);
  async function act(action) {
    if(pending.current)return;
    pending.current=true;
    const current=++version.current;
    setBusy(true);setError("");
    if(action==="reply" && receipt.current?.body!==body.trim())receipt.current={body:body.trim(),id:crypto.randomUUID()};
    try { const data=await request(action,id,action==="reply"?{body:body.trim(),messageId:receipt.current.id}:{});
      if(current===version.current){setOffset(0);setThread(data);setConfirmClose(false);if(action==="reply" || action==="close"){setBody("");receipt.current=null;}} }
    catch(e){if(current===version.current)setError(mailboxError(e));}
    finally{pending.current=false;setBusy(false);}
  }
  function dismissClose(resumeDraft) {
    setError("");
    setConfirmClose(false);
    if(resumeDraft) requestAnimationFrame(()=>replyField.current?.focus());
  }
  const mayReply=thread?.state!=="closed" && (!support || thread?.assignee===user.id);
  const mayClose=support && thread?.assignee===user.id && thread?.state==="claimed";
  useDraftGuard(exitState, "reply", Boolean(mayReply && body.trim()), busy);
  return <section className={support?"resident-panel rc-mailbox":"resident-panel rc-mailbox mb-personal"}><div className="mb-heading">
    <button className="text-button mb-back" disabled={busy} onClick={back}>← {support?"กล่องร่วม":"เรื่องของฉัน"}</button>
    <button className="text-button" disabled={busy} onClick={load}>โหลดใหม่</button></div>
    {error && !(mayClose && confirmClose) && <p role="alert">{error}</p>}{!thread && !error && <p role="status">กำลังเปิดเรื่อง…</p>}
    {thread && <><h2>{thread.subject}</h2><div className="mb-context"><b role="status" data-state={thread.state}>{mailboxStates[thread.state]}</b> {mailboxCategories[thread.category]}{thread.page && " · "+mailboxPages[thread.page]}</div>
      <p>{support && <>ผู้ส่ง · {thread.senderName}<br/></>}ผู้รับผิดชอบ · {thread.assigneeName || "รอทีมดูแลรับเรื่อง"}</p>
      {support && thread.state==="sent" && <button className="primary-button" disabled={busy} onClick={()=>act("claim")}>รับเรื่องนี้</button>}
      {thread.total>30 && <div className="mb-actions"><button className="text-button" disabled={busy || offset+30>=thread.total} onClick={()=>setOffset(n=>n+30)}>ข้อความก่อนหน้า</button>
        <button className="text-button" disabled={busy || !offset} onClick={()=>setOffset(n=>Math.max(0,n-30))}>ข้อความถัดไป</button></div>}
      <ol className="mb-chat">{thread.messages.map(m=><li key={m.id} data-sender={m.from_sender}><div className="mb-byline"><strong>{m.from_sender?thread.senderName:m.author_name}</strong>
        <small>{dateLabel(m.created_at)}</small></div><p>{m.body}</p></li>)}</ol>
      {!support && thread.state==="closed" && <p className="mb-resolved">เรื่องนี้ปิดแล้ว คุณยังอ่านย้อนหลังได้ หากยังพบปัญหา ให้กลับไปที่ “เรื่องของฉัน” แล้วเลือก “แจ้งเรื่องใหม่”</p>}
      {mayReply && <form className="mb-form" onSubmit={e=>{e.preventDefault();if(body.trim())act("reply");}}>
        <label>ตอบกลับ<textarea disabled={busy} ref={replyField} rows={3} value={body} maxLength={3000} required onChange={e=>{setBody(e.target.value);}}/></label>
        <small>{privacy}</small><button className="primary-button" disabled={busy || !body.trim()}>ส่งคำตอบ</button></form>}
      {mayClose && <div className="mb-actions">
        <button type="button" className="text-button" disabled={busy} aria-haspopup="dialog"
          onClick={e=>{e.currentTarget.focus({preventScroll:true});setError("");setConfirmClose(true);}}>ปิดเรื่อง</button>
      </div>}
      {mayClose && confirmClose && <CloseConversationDialog subject={thread.subject} hasDraft={Boolean(body.trim())}
        busy={busy} error={error} onCancel={dismissClose} onConfirm={()=>act("close")}/>}
    </>}</section>;
}
export default function SupportMailbox({user,access,threadId,source,startNew=false,onSelect,onRead,request=mailboxRequest,exitState,guardExit}) {
  const [composing,setComposing]=useState(startNew);
  useEffect(()=>{ window.scrollTo({top:0,behavior:"instant"}); },[threadId,composing]);
  const back=()=>guardExit(()=>{setComposing(false);onSelect(null);});
  if(user.role==="admin" && !access)return <section className="resident-panel"><p>เปิดเรื่องนี้ไม่ได้</p></section>;
  if(threadId)return <Conversation key={threadId} id={threadId} user={user} support={access} request={request} onRead={onRead} back={back} exitState={exitState}/>;
  if(composing && !access)return <Compose source={source} request={request} back={back} exitState={exitState} open={id=>{setComposing(false);onSelect(id);}}/>;
  return <MailboxList support={access} request={request} open={onSelect} compose={()=>setComposing(true)}/>;
}
