import MonthlyPdfButton from "./MonthlyPdfButton";
import React, { useEffect, useRef, useState } from "react";
import { electiveDates, electiveMonth, electiveMessage, electiveStages } from "../electiveFeedback";
import { MonthlyDecisionFields, MonthlySignedSummary } from "./MonthlySheetFields";
import { ActionDialog } from "./ActionDialog";
import "./electiveFeedback.css";

const blank = { resident: "", institution: "", start: "", end: "", month: "", evaluator: "", email: "" };
const eventLabels = { invite: "ออกคำเชิญ", resend: "ออกลิงก์ใหม่", submit: "ส่งใบประเมิน", return: "ขอให้แก้ไข",
  accept: "ตรวจรับ", publish: "ประกาศ", revoke: "ถอนคำเชิญ" };

function InvitationEditor({ residents, submit, busy, error }) {
  const [draft, setDraft] = useState(blank);
  const [id, setId] = useState(() => crypto.randomUUID());
  const [review, setReview] = useState(null);
  const [failed, setFailed] = useState(false);
  const controls = key => ({ value: draft[key], onChange: e => setDraft({ ...draft, [key]: e.target.value }), required: true });
  async function send() {
    if (busy || !review) return;
    setFailed(false);
    if (await submit(id, review)) {
      setReview(null); setDraft(blank); setId(crypto.randomUUID());
    } else setFailed(true);
  }
  return <details className="ef-new"><summary>ออกคำเชิญใหม่</summary><form className="ef-fields" onSubmit={e => {
    e.preventDefault();
    if (busy || review) return;
    setFailed(false);
    setReview({ ...draft, month: draft.month || draft.end.slice(0,7) });
  }}>
    <label className="ef-wide">Resident<select {...controls("resident")}><option value="">เลือก Resident</option>
      {residents.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
    <label className="ef-wide">สถาบันที่รับ elective<input maxLength={160} {...controls("institution")}/></label>
    <label>เริ่มฝึก<input type="date" {...controls("start")}/></label>
    <label>สิ้นสุดการฝึก<input type="date" min={draft.start} {...controls("end")}/></label>
    <label>เดือนที่ประเมิน<input type="month" {...controls("month")} min={draft.start.slice(0,7)} max={draft.end.slice(0,7)}
      value={draft.month || draft.end.slice(0,7)} /></label>
    <label>ชื่ออาจารย์ผู้ประเมิน<input maxLength={160} {...controls("evaluator")}/></label>
    <label>อีเมลที่ยืนยันกับสถาบัน<input type="email" autoCapitalize="none" maxLength={254} {...controls("email")}/></label>
    <button className="primary-button ef-wide" aria-haspopup="dialog"
      disabled={busy || !draft.evaluator.trim() || !draft.institution.trim()}>ส่งคำเชิญทางอีเมล</button>
  </form>
  {review && <ActionDialog title="ตรวจผู้รับคำเชิญ" cancel="กลับไปแก้ไข" confirm="ส่งคำเชิญ"
    onCancel={()=>setReview(null)} onConfirm={send} busy={busy} pending="กำลังส่ง…" error={failed && error}
    details={[
      ["อาจารย์ผู้ประเมิน",review.evaluator], ["อีเมลผู้รับ",review.email], ["สถาบัน",review.institution],
      ["Resident",residents.find(r=>r.id===review.resident)?.name], ["ช่วงฝึก",electiveDates(review.start,review.end)],
      ["เดือนที่ประเมิน",electiveMonth(review.month)],
    ]}>
    <p>ระบบจะส่งลิงก์สำหรับประเมิน Resident รายนี้ไปยังอีเมลข้างต้น</p>
  </ActionDialog>}</details>;
}

function History({ row, api }) {
  const id = row.id;
  const [events, setEvents] = useState(null), [error, setError] = useState("");
  async function refresh() {
    setError("");
    try { setEvents(await api.history(id)); } catch (e) { setError(electiveMessage(e)); }
  }
  return <details onToggle={e => { if (e.currentTarget.open && !events) refresh(); }}><summary>ประวัติใบประเมิน</summary>
    {error && <p role="alert">{error} <button type="button" onClick={refresh}>โหลดอีกครั้ง</button></p>}
    {events?.map((e,i) => <div className="ef-event" key={i}><strong>{eventLabels[e.action]}</strong> · {e.actor || "ผู้ประเมินภายนอก"}
      <small>{new Date(e.at).toLocaleString("th-TH")}</small>{e.note && <p>{e.note}</p>}
      {e.sheet && <><MonthlySignedSummary sheet={e.sheet}/><MonthlyPdfButton sheet={e.sheet} context={{...row, external: true, signedAt: e.signed_at, outcome: null, stage: "submitted"}}/></>}{e.outcome && <p><b>{e.outcome}</b> · {e.reason}{e.feedback && <><br/>{e.feedback}</>}</p>}</div>)}</details>;
}

function Invitation({ row, api, busy, act }) {
  const [choice, setChoice] = useState(""), [note, setNote] = useState("");
  const [decision, setDecision] = useState({ reason: "", feedback: "" });
  const { stage } = row;
  const pending = ["invited","returned"].includes(stage);
  const send = async action => {
    if (await act(action, row, note, { ...decision, outcome: row.required_outcome })) { setChoice(""); setNote(""); }
  };
  return <article className="ef-item">
    <header><div><h3>{row.resident}</h3><p>{row.institution} · {electiveDates(row.start, row.end)}</p><p>ประจำเดือน{electiveMonth(row.month)}</p></div>
      <strong className="ef-status">{electiveStages[stage]}</strong></header>
    <p>{row.evaluator} · {row.email}</p>
    {pending && <p className="ef-muted">{row.expired ? "ลิงก์หมดอายุ" : row.delivery === "sent" ? "ส่งอีเมลคำเชิญแล้ว" :
      row.delivery === "unconfirmed" ? "ยังยืนยันการส่งอีเมลไม่ได้ ตรวจที่อยู่อีเมลหรือออกลิงก์ใหม่" : "กำลังรอยืนยันการส่งอีเมล"}</p>}
    {row.sheet && <details><summary>ดูใบประเมินประจำเดือนที่ลงนาม</summary><MonthlySignedSummary sheet={row.sheet}/><MonthlyPdfButton sheet={row.sheet} context={{...row, external: true, signedAt: row.signed_at}}/></details>}
    {row.outcome && <div className="ef-note"><b>ผลประจำเดือน · {row.outcome}</b><p>{row.reason}</p>{row.feedback && <p>{row.feedback}</p>}</div>}
    {stage === "submitted" && row.required_outcome === "committee" && <p className="ef-note">พบ Red flag · รอคณะกรรมการพิจารณาก่อนประกาศผล</p>}
    {row.note && stage === "returned" && <p className="ef-note">{row.note}</p>}
    <div className="ef-actions">
      {pending && <><button type="button" className="secondary-button" disabled={busy} onClick={() => setChoice("resend")}>ออกลิงก์ใหม่</button>
        <button type="button" className="link-button" disabled={busy} onClick={() => setChoice("revoke")}>ถอนคำเชิญ</button></>}
      {stage === "submitted" && row.required_outcome !== "committee" && <button type="button" className="primary-button" disabled={busy} onClick={() => setChoice("accept")}>ตรวจรับใบประเมิน</button>}
      {stage === "accepted" && <button type="button" className="primary-button" disabled={busy} onClick={() => setChoice("publish")}>ประกาศใน My Space</button>}
      {["submitted","accepted"].includes(stage) && <button type="button" className="secondary-button" disabled={busy} onClick={() => setChoice("return")}>ส่งคืนให้แก้ไข</button>}
    </div>
    {choice && <form className="ef-confirm ef-stack" onSubmit={e => { e.preventDefault(); send(choice); }}>
      {choice === "accept" ? <MonthlyDecisionFields value={decision} update={setDecision} fixedOutcome={row.required_outcome}/> : choice === "return" ? <label>สิ่งที่ขอให้อาจารย์แก้ไข<textarea required maxLength={1200} value={note} onChange={e => setNote(e.target.value)}/></label>
        : <p>{choice === "publish" ? "ประกาศผลประจำเดือน คะแนน และคำแนะนำให้ " + row.resident + " อ่านใน My Space" :
          choice === "resend" ? "ส่งลิงก์ใหม่ไปที่ " + row.email + " และยกเลิกลิงก์เดิม" : "ถอนคำเชิญของ " + row.evaluator + " สำหรับรอบนี้"}</p>}
      <div className="ef-actions"><button className="primary-button" disabled={busy || (choice === "return" && !note.trim()) || (choice === "accept" && !decision.reason.trim())}>ยืนยัน{eventLabels[choice]}</button>
        <button type="button" className="secondary-button" disabled={busy} onClick={() => setChoice("")}>ยกเลิก</button></div>
    </form>}
    <History key={row.version} row={row} api={api}/>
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
  function act(action, row, note, review) {
    if (["return","resend"].includes(action)) return run(() => api.issue(action,row.id,{version:row.version,note}), "ออกคำเชิญใหม่แล้ว");
    return run(() => api.review(row.id,row.version,action,review), action === "publish" ? "ประกาศใน My Space แล้ว" :
      action === "accept" ? "ตรวจรับแล้ว รอ Admin ประกาศผล" : "ถอนคำเชิญแล้ว");
  }
  return <section className="resident-panel ef-panel ef-stack">
    <div><h2>ใบประเมิน Elective ภายนอก</h2><p>Admin ส่งคำเชิญให้กรอกใบประเมินประจำเดือน ตรวจรับ และประกาศผลให้ Resident</p></div>
    <InvitationEditor residents={data?.residents || []} busy={busy || !data} error={error} submit={(id,draft) =>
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
