import React, { useEffect, useRef, useState } from "react";
import { supabase } from "../supabase";
import { signedLabel } from "../monthlySheet";
import { CaseModal } from "./CaseParts";
import MonthlyPdfButton from "./MonthlyPdfButton";
import "./monthlySignature.css";

function SignaturePad({ ink, onChange }) {
  const active = useRef(null);
  const strokeCount = useRef(0);
  const [limit, setLimit] = useState(false);

  function point(event) {
    const box = event.currentTarget.getBoundingClientRect();
    const x = Math.round((event.clientX - box.left) * 1000 / box.width);
    const y = Math.round((event.clientY - box.top) * 300 / box.height);
    return [Math.max(0, Math.min(1000, x)), Math.max(0, Math.min(300, y))];
  }
  function start(event) {
    if (!onChange || active.current || event.button !== 0) return;
    strokeCount.current = ink.reduce((sum, stroke) => sum + stroke.length, 0);
    if (ink.length >= 96 || strokeCount.current >= 4096) { setLimit(true); return; }
    event.currentTarget.setPointerCapture(event.pointerId);
    active.current = { id: event.pointerId, previous: ink, points: [point(event)] };
    onChange([...ink, active.current.points]);
  }
  function move(event) {
    const stroke = active.current;
    if (!stroke || stroke.id !== event.pointerId) return;
    const next = point(event);
    const last = stroke.points.at(-1);
    if (Math.abs(next[0]-last[0]) + Math.abs(next[1]-last[1]) < 2) return;
    if (strokeCount.current + stroke.points.length >= 4096) { setLimit(true); return; }
    stroke.points = [...stroke.points, next];
    onChange([...stroke.previous, stroke.points]);
  }
  function end(event) {
    if (active.current?.id === event.pointerId) { move(event); active.current = null; }
  }
  return <>
    <svg viewBox="0 0 1000 300" preserveAspectRatio="none" role="img" aria-label={onChange ? "ช่องวาดลายเซ็น" : "ตัวอย่างลายเซ็นที่บันทึกไว้"}
      className={onChange ? "monthly-ink-pad" : "monthly-ink-preview"} onPointerDown={start} onPointerMove={move}
      onPointerUp={end} onPointerCancel={() => { active.current = null; }} onLostPointerCapture={() => { active.current = null; }}>
      {ink.map((stroke, i) => <polyline key={i} points={stroke.map(p => p.join(",")).join(" ")}
        fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"/>)}
    </svg>
    {limit && onChange && <p role="status">ถึงขนาดที่เก็บได้แล้ว คุณยืนยันลายเซ็นหรือล้างเพื่อวาดใหม่ได้</p>}
  </>;
}

export function MonthlySignatureButton({ round, kind, submit, busy, serverError }) {
  const [open, setOpen] = useState(false);
  const title = kind === "accept" ? "เซ็นชื่อรับรองคะแนนเฉลี่ย" : "เซ็นชื่อยืนยันใบของฉัน";
  return <>
    <button type="button" disabled={busy} onClick={() => setOpen(true)}>{title}</button>
    {open && <SignatureDialog round={round} kind={kind} title={title} onClose={() => setOpen(false)}
      submit={submit} busy={busy} serverError={serverError}/>}
  </>;
}

function SignatureDialog({ round, kind, title, onClose, submit, busy, serverError }) {
  const [saved, setSaved] = useState(null);
  const [mode, setMode] = useState("drawn");
  const [drawing, setDrawing] = useState([]);
  const [remember, setRemember] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [storageError, setStorageError] = useState("");
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);
  const previous = useRef(null);
  const sending = useRef(false);
  useEffect(() => {
    let live = true;
    setLoading(true); setStorageError("");
    (async () => {
      try {
        const {data,error} = await supabase.rpc("rc_my_signature_template");
        if (error) throw error;
        if (live) setSaved(data);
      } catch { if (live) setStorageError("โหลดลายเซ็นที่บันทึกไว้ไม่สำเร็จ"); }
      finally { if (live) setLoading(false); }
    })();
    return () => { live = false; };
  }, [retry]);
  const ink = mode === "saved" ? saved || [] : drawing;
  const ready = ink.some(stroke => stroke.some(p => p[0] !== stroke[0][0] || p[1] !== stroke[0][1]));
  async function sign() {
    if (!ready || sending.current) return;
    sending.current = true;
    const proof = {method: mode, ink, remember: mode === "drawn" && remember, previousSignedAt: round.mine?.signed_at || null};
    const marker = JSON.stringify(proof);
    if (previous.current?.marker !== marker) previous.current = {marker, attempt: crypto.randomUUID()};
    try { if (await submit({...proof,attempt: previous.current.attempt})) onClose(); }
    finally { sending.current = false; }
  }
  async function remove() {
    setLoading(true); setStorageError("");
    try {
      const {error} = await supabase.rpc("rc_my_signature_template", {p_remove:true});
      if (error) throw error;
      setSaved(null); setMode("drawn"); setRemoving(false);
    } catch { setStorageError("ลบลายเซ็นที่บันทึกไว้ไม่สำเร็จ"); }
    finally { setLoading(false); }
  }
  return <CaseModal title={title} onClose={onClose} closeDisabled={busy} className="monthly-signature-modal">
    <p className="signature-context"><strong>{round.name}</strong><br/>{round.unit} · {round.month.slice(0,7)} · ฉบับที่ {round.rev}</p>
    {kind === "accept" && <p>{round.review?.outcome} · {round.review?.reason}</p>}
    <div className="signature-tabs" role="group" aria-label="เลือกวิธีเซ็นชื่อ">
      <button type="button" aria-pressed={mode === "drawn"} onClick={() => setMode("drawn")}>วาดลายเซ็น</button>
      <button type="button" aria-pressed={mode === "saved"} disabled={!saved || loading} onClick={() => setMode("saved")}>ใช้ลายเซ็นที่บันทึกไว้</button>
    </div>
    <SignaturePad key={mode} ink={ink} onChange={mode === "drawn" && !busy ? setDrawing : null}/>
    {mode === "drawn" && <>
      <button type="button" className="text-button" disabled={!drawing.length || busy} onClick={() => setDrawing([])}>ล้างและวาดใหม่</button>
      <label className="signature-remember"><input type="checkbox" checked={remember} onChange={e => setRemember(e.target.checked)}/>
        {saved ? "แทนที่ลายเซ็นเดิมสำหรับใช้ครั้งถัดไป" : "บันทึกลายเซ็นนี้ไว้ใช้ครั้งถัดไป"}</label>
    </>}
    {saved && mode === "saved" && (removing
      ? <div className="button-row"><button type="button" onClick={() => setRemoving(false)}>เก็บลายเซ็นไว้</button><button type="button" disabled={loading} onClick={remove}>ยืนยันลบต้นแบบ</button></div>
      : <button type="button" className="text-button" onClick={() => setRemoving(true)}>ลบลายเซ็นต้นแบบ</button>)}
    {loading && <p role="status">กำลังโหลดลายเซ็น…</p>}
    {storageError && <p role="alert">{storageError} <button type="button" onClick={() => setRetry(n => n+1)}>ลองอีกครั้ง</button></p>}
    {serverError && <p role="alert" className="form-error">{serverError}</p>}
    <div className="button-row">
      <button type="button" className="secondary-button" disabled={busy} onClick={onClose}>ยกเลิก</button>
      <button type="button" className="primary-button" disabled={!ready || busy || removing || loading} onClick={sign}>{busy ? "กำลังเซ็นชื่อ…" : "ยืนยันเซ็นชื่อใบนี้"}</button>
    </div>
  </CaseModal>;
}

export function SignedMonthlyDocuments({round, evaluator, version}) {
  const [open, setOpen] = useState(false);
  const [docs, setDocs] = useState(null);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!open) return;
    let live = true; setError(false); setDocs(null);
    (async () => {
      try {
        const {data,error} = await supabase.rpc("rc_my_monthly_documents", {p_round:round.id});
        if (error) throw error;
        if (live) setDocs(data);
      } catch { if (live) setError(true); }
    })();
    return () => { live = false; };
  }, [open, round.id, version, retry]);
  return <details open={open} onToggle={e => setOpen(e.currentTarget.open)}><summary>เอกสารที่ฉันเซ็นชื่อ</summary>
    {open && (error ? <p role="alert">โหลดเอกสารไม่สำเร็จ <button type="button" onClick={() => setRetry(n => n+1)}>ลองอีกครั้ง</button></p> :
      docs === null ? <p role="status">กำลังโหลดเอกสาร…</p> : <>
        {docs.map(d => <div className="signed-monthly-document" key={d.id}><p>{d.kind === "accept" ? "รับรองค่าเฉลี่ย" : "ใบคะแนนของฉัน"} · ฉบับที่ {d.revision} · {signedLabel(d.context.signedAt)}</p>
          <MonthlyPdfButton sheet={d.document} context={{...d.context,kind:d.kind}}/></div>)}
        {!docs.length && round.mine && <MonthlyPdfButton sheet={round.mine} context={{resident:round.name,institution:round.unit,month:round.month,evaluator,signedAt:round.mine.signed_at,stage:round.stage,outcome:round.review?.outcome}}/>}
        {!docs.length && !round.mine && <p>เซ็นชื่อรับรองไว้ก่อนเริ่มใช้ลายเซ็นแบบวาด</p>}
      </>)}
  </details>;
}
