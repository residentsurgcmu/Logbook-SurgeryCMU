import React, { useEffect, useRef, useState } from "react";
import { electiveDates, electiveMessage, electiveStages } from "../electiveFeedback";
import { FeedbackText } from "./ElectiveGuest";
import "./electiveFeedback.css";

const blank = { resident: "", institution: "", start: "", end: "", evaluator: "", email: "" };
const eventLabels = { invite: "ออกคำเชิญ", resend: "ออกลิงก์ใหม่", submit: "ส่งใบประเมิน", return: "ขอให้แก้ไข",
  accept: "ตรวจรับ", publish: "ประกาศ", revoke: "ถอนคำเชิญ" };

function InvitationEditor({ residents, submit, busy }) {
  const [draft, setDraft] = useState(blank);
  const [id, setId] = useState(() => crypto.randomUUID());
  const controls = key => ({ value: draft[key], onChange: e => setDraft({ ...draft, [key]: e.target.value }), required: true });
  return <details className="ef-new"><summary>ออกคำเชิญใหม่</summary><form className="ef-fields" onSubmit={async e => {
    e.preventDefault();
    if (await submit(id, draft)) { setDraft(blank); setId(crypto.randomUUID()); }
  }}>
    <label className="ef-wide">Resident<select {...controls("resident")}><option value="">เลือก Resident</option>
      {residents.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
    <label className="ef-wide">สถาบันที่รับ elective<input maxLength={160} {...controls("institution")}/></label>
    <label>เริ่มฝึก<input type="date" {...controls("start")}/></label>
    <label>สิ้นสุดการฝึก<input type="date" min={draft.start} {...controls("end")}/></label>
    <label>ชื่ออาจารย์ผู้ประเมิน<input maxLength={160} {...controls("evaluator")}/></label>
    <label>อีเมลที่ยืนยันกับสถาบัน<input type="email" autoCapitalize="none" maxLength={254} {...controls("email")}/></label>
    <button className="primary-button ef-wide" disabled={busy}>ส่งคำเชิญทางอีเมล</button>
  </form></details>;
}

function History({ id, api }) {
  const [events, setEvents] = useState(null), [error, setError] = useState("");
  async function refresh() {
    setError("");
    try { setEvents(await api.history(id)); } catch (e) { setError(electiveMessage(e)); }
  }
  return <details onToggle={e => { if (e.currentTarget.open && !events) refresh(); }}><summary>ประวัติใบประเมิน</summary>
    {error && <p role="alert">{error} <button type="button" onClick={refresh}>โหลดอีกครั้ง</button></p>}
    {events?.map((e,i) => <div className="ef-event" key={i}><strong>{eventLabels[e.action]}</strong> · {e.actor || "ผู้ประเมินภายนอก"}
      <small>{new Date(e.at).toLocaleString("th-TH")}</small>{e.note && <p>{e.note}</p>}
      {e.feedback && <FeedbackText feedback={e.feedback} nextSteps={e.next_steps}/>}</div>)}</details>;
}

function Invitation({ row, api, busy, act }) {
  const [choice, setChoice] = useState(""), [note, setNote] = useState("");
  const { stage } = row;
  const pending = ["invited","returned"].includes(stage);
  const send = async action => {
    if (await act(action, row, note)) { setChoice(""); setNote(""); }
  };
  return <article className="ef-item">
    <header><div><h3>{row.resident}</h3><p>{row.institution} · {electiveDates(row.start, row.end)}</p></div>
      <strong className="ef-status">{electiveStages[stage]}</strong></header>
    <p>{row.evaluator} · {row.email}</p>
    {pending && <p className="ef-muted">{row.expired ? "ลิงก์หมดอายุ" : row.delivery === "sent" ? "ส่งอีเมลคำเชิญแล้ว" :
      row.delivery === "unconfirmed" ? "ยังยืนยันการส่งอีเมลไม่ได้ ตรวจที่อยู่อีเมลหรือออกลิงก์ใหม่" : "กำลังรอยืนยันการส่งอีเมล"}</p>}
    {row.feedback && <FeedbackText feedback={row.feedback} nextSteps={row.next_steps}/>}
    {row.note && stage === "returned" && <p className="ef-note">{row.note}</p>}
    <div className="ef-actions">
      {pending && <><button type="button" className="secondary-button" disabled={busy} onClick={() => setChoice("resend")}>ออกลิงก์ใหม่</button>
        <button type="button" className="link-button" disabled={busy} onClick={() => setChoice("revoke")}>ถอนคำเชิญ</button></>}
      {stage === "submitted" && <button type="button" className="primary-button" disabled={busy} onClick={() => send("accept")}>ตรวจรับใบประเมิน</button>}
      {stage === "accepted" && <button type="button" className="primary-button" disabled={busy} onClick={() => setChoice("publish")}>ประกาศใน My Space</button>}
      {["submitted","accepted"].includes(stage) && <button type="button" className="secondary-button" disabled={busy} onClick={() => setChoice("return")}>ส่งคืนให้แก้ไข</button>}
    </div>
    {choice && <form className="ef-confirm ef-stack" onSubmit={e => { e.preventDefault(); send(choice); }}>
      {choice === "return" ? <label>สิ่งที่ขอให้อาจารย์แก้ไข<textarea required maxLength={1200} value={note} onChange={e => setNote(e.target.value)}/></label>
        : <p>{choice === "publish" ? "เผยแพร่ข้อความข้างต้นให้ " + row.resident + " อ่านใน My Space" :
          choice === "resend" ? "ส่งลิงก์ใหม่ไปที่ " + row.email + " และยกเลิกลิงก์เดิม" : "ถอนคำเชิญของ " + row.evaluator + " สำหรับรอบนี้"}</p>}
      <div className="ef-actions"><button className="primary-button" disabled={busy || (choice === "return" && !note.trim())}>ยืนยัน{eventLabels[choice]}</button>
        <button type="button" className="secondary-button" disabled={busy} onClick={() => setChoice("")}>ยกเลิก</button></div>
    </form>}
    <History key={row.version} id={row.id} api={api}/>
  </article>;
}

export function ElectiveOffice({ api }) {
  const [data, setData] = useState(null), [error, setError] = useState(""), [notice, setNotice] = useState("");
  const [version, refresh] = useState(0), [busy, setBusy] = useState(false);
  const [page, setPage] = useState(0), [bucket, setBucket] = useState("open");
  const lock = useRef(false);
  useEffect(() => {
    let active = true;
    setData(null); setError("");
    api.office(bucket, page * 20).then(value => {
      if (active && !value.invites.length && page > 0) setPage(page - 1);
      else if (active) setData(value);
    }).catch(e => { if (active) setError(electiveMessage(e)); });
    return () => { active = false; };
  }, [api, page, bucket, version]);
  async function run(operation, success) {
    if (lock.current) return false;
    lock.current = true; setBusy(true); setError(""); setNotice("");
    try {
      const result = await operation();
      setNotice(result?.delivery === "unconfirmed" ? "บันทึกใบแล้ว ระบบยังยืนยันการส่งอีเมลไม่ได้ เปิดรายการเพื่อออกลิงก์ใหม่" : success);
      refresh(v => v + 1);
      return true;
    } catch (e) { setError(electiveMessage(e)); return false; }
    finally { setBusy(false); lock.current = false; }
  }
  function act(action, row, note) {
    if (["return","resend"].includes(action)) return run(() => api.issue(action,row.id,{version:row.version,note}), "ออกคำเชิญใหม่แล้ว");
    return run(() => api.review(row.id,row.version,action), action === "publish" ? "ประกาศใน My Space แล้ว" :
      action === "accept" ? "ตรวจรับแล้ว รอ Admin ประกาศผล" : "ถอนคำเชิญแล้ว");
  }
  return <section className="resident-panel ef-panel ef-stack">
    <div><h2>ใบประเมิน Elective ภายนอก</h2><p>Admin ส่งคำเชิญ ตรวจรับ และประกาศ Feedback ให้ Resident</p></div>
    <InvitationEditor residents={data?.residents || []} busy={busy || !data} submit={(id,draft) =>
      run(async () => { const result = await api.issue("invite",id,draft); setBucket("open"); setPage(0); return result; }, "ส่งคำเชิญทางอีเมลแล้ว")}/>
    <div className="ef-actions"><button type="button" aria-pressed={bucket === "open"} onClick={() => { setBucket("open"); setPage(0); }}>กำลังดำเนินการ</button>
      <button type="button" aria-pressed={bucket === "closed"} onClick={() => { setBucket("closed"); setPage(0); }}>ปิดงานแล้ว</button>
      <button type="button" className="link-button" onClick={() => refresh(v => v + 1)}>โหลดรายการล่าสุด</button></div>
    {notice && <p role="status" className="ef-note">{notice}</p>}
    {error && <p className="ef-error" role="alert">{error}</p>}
    {!data && !error && <p role="status">กำลังโหลดรายการ…</p>}
    {data?.invites.length === 0 && <p className="ef-muted">ยังไม่มีใบประเมินในรายการนี้</p>}
    {data?.invites.slice(0,20).map(row => <Invitation key={row.id + ":" + row.version} row={row} api={api} busy={busy} act={act}/>)}
    {(page > 0 || data?.invites.length > 20) && <div className="ef-actions"><button disabled={!page} onClick={() => setPage(p => p-1)}>ก่อนหน้า</button>
      <span>หน้า {page+1}</span><button disabled={!data || data.invites.length <= 20} onClick={() => setPage(p => p+1)}>ถัดไป</button></div>}
  </section>;
}

export function ElectiveResults({ api }) {
  const [rows, setRows] = useState(null), [error, setError] = useState(""), [attempt, retry] = useState(0);
  useEffect(() => {
    let active = true; setError("");
    api.results().then(value => { if (active) setRows(value); }).catch(e => { if (active) setError(electiveMessage(e)); });
    return () => { active = false; };
  }, [api, attempt]);
  if (rows?.length === 0) return null;
  return <section className="ms-card ef-panel ef-stack"><h2>Feedback จาก elective ภายนอก</h2>
    {error && <p role="alert">{error} <button onClick={() => retry(v => v + 1)}>ลองอีกครั้ง</button></p>}
    {!rows && !error && <p role="status">กำลังโหลด…</p>}
    {rows?.map(r => <article className="ef-item" key={r.id}><h3>{r.institution}</h3><p>{electiveDates(r.starts_on,r.ends_on)} · {r.evaluator}</p>
      <FeedbackText feedback={r.feedback} nextSteps={r.next_steps}/></article>)}</section>;
}
