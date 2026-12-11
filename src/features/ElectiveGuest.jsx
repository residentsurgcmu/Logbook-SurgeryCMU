import React, { useEffect, useRef, useState } from "react";
import RelayLogo from "../components/RelayLogo";
import { electiveDates, electiveMonth, electiveMessage, invitationFromHash } from "../electiveFeedback";
import { callElectiveGuest } from "../electiveGuestApi";
import { MonthlySheetFields, MonthlySignedSummary } from "./MonthlySheetFields";
import {monthlyDraft} from "../monthlySheet";
import MonthlyPdfButton from "./MonthlyPdfButton";
import "./electiveFeedback.css";

export function GuestForm({ invitation, api = callElectiveGuest }) {
  const [step, setStep] = useState(invitation ? "intro" : "invalid");
  const [code, setCode] = useState("");
  const [session, setSession] = useState("");
  const [form, setForm] = useState(null);
  const [draft, setDraft] = useState(null);
  const [confirmed, setConfirmed] = useState(false);
  const [receipt, setReceipt] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const heading = useRef(null);
  const lock = useRef(false);
  useEffect(() => { heading.current?.focus({ preventScroll: true }); }, [step]);
  async function run(action) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true); setError(""); setNotice("");
    try {
      if (action === "code") {
        await api({ ...invitation, action });
        setCode(""); setStep("code"); setNotice("ส่งรหัสแล้ว กรุณาตรวจอีเมลที่ได้รับคำเชิญ");
      } else if (action === "verify") {
        const reply = await api({ ...invitation, action, code });
        setSession(reply.session); setForm(reply.form); setCode("");
        setDraft(current => current ?? monthlyDraft(reply.form.sheet));
        setStep("form");
      } else {
        const signed = await api({ ...invitation, action: "submit", session, sheet: draft, confirmed });
        setReceipt({sheet: draft, context: {...form, external: true, signedAt: signed.signed_at}});
        setSession(""); setForm(null); setDraft(null); setStep("done");
      }
    } catch (e) {
      setError(electiveMessage(e));
      if (e.message === "LINK") { setStep("invalid"); setSession(""); setDraft(null); }
      if (e.message === "SESSION") { setStep("intro"); setSession(""); }
    } finally { lock.current = false; setBusy(false); }
  }
  const titles = { intro: "ยืนยันอีเมลเพื่อเปิดใบประเมิน", code: "กรอกรหัสยืนยัน", form: "แบบประเมินประจำเดือน",
    review: "ตรวจทานก่อนส่ง", done: "ส่งใบประเมินแล้ว", invalid: "เปิดคำเชิญนี้ไม่ได้" };
  return <main className={"ef-guest" + (step === "form" ? " ef-form-page" : "")}>
    <header className="ef-brand"><RelayLogo alt="" width="44" height="44"/><div><strong>Resident Corner</strong><span>ภาควิชาศัลยศาสตร์ มช.</span></div></header>
    <section className="ef-panel ef-stack">
      <div className="ef-identity"><div><p className="ef-kicker">Elective ต่างสถาบัน</p><h1 ref={heading} tabIndex="-1">{titles[step]}</h1></div>
        {(step === "form" || step === "review") && form && <div className="ef-context"><strong>{form.resident}</strong>
          <span>{form.institution} · {electiveDates(form.start, form.end)}</span>
          <span>เดือนที่ประเมิน · {electiveMonth(form.month)}</span><span>ผู้ประเมิน · {form.evaluator}</span></div>}
      </div>
      {error && <p className="ef-error" role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {step === "intro" && <><p>ระบบจะส่งรหัส 6 หลักไปยังอีเมลที่ฝ่ายการศึกษาเชิญ เมื่อยืนยันแล้วจะเห็นชื่อ Resident และช่วงฝึก</p>
        <button className="primary-button" disabled={busy} onClick={() => run("code")}>{busy ? "กำลังส่ง…" : "ส่งรหัสไปที่อีเมล"}</button></>}
      {step === "invalid" && !error && <p>กรุณาเปิดลิงก์ฉบับเต็มจากอีเมลล่าสุด หรือติดต่อฝ่ายการศึกษาเพื่อขอคำเชิญใหม่</p>}
      {step === "code" && <form className="ef-stack" onSubmit={e => { e.preventDefault(); run("verify"); }}>
        <label>รหัส 6 หลัก<input autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} required
          value={code} onChange={e => setCode(e.target.value)} /></label>
        <small>รหัสมีอายุ 10 นาที</small><div className="ef-actions">
          <button className="primary-button" disabled={busy}>ยืนยันรหัส</button>
          <button className="secondary-button" type="button" disabled={busy} onClick={() => run("code")}>ขอรหัสใหม่</button></div>
      </form>}
      {(step === "form" || step === "review") && form.note && <p className="ef-note"><b>ฝ่ายการศึกษาขอให้ทบทวน</b><br/>{form.note}</p>}
      {step === "form" && <MonthlySheetFields sheet={draft} onChange={setDraft} evaluator={form.evaluator}
        onComplete={() => { setError(""); setConfirmed(false); setStep("review"); }}/>}
      {step === "review" && <><MonthlySignedSummary sheet={draft}/>
        <label className="ef-check"><input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)}/>ฉันยืนยันคะแนนและลงนามใบประเมินประจำเดือนฉบับนี้</label>
        <div className="ef-actions"><button className="primary-button" disabled={busy || !confirmed} onClick={() => run("submit")}>ส่งให้ฝ่ายการศึกษา</button>
          <button className="secondary-button" disabled={busy} onClick={() => { setError(""); setStep("form"); }}>กลับไปแก้ไข</button></div></>}
      {step === "done" && <><p>ฝ่ายการศึกษาได้รับใบประเมินแล้ว เมื่อ Admin ตรวจรับและประกาศ Resident จะเห็นผลและคะแนนรายด้านใน My Space คุณสามารถเก็บสำเนาใบที่ลงนามไว้ได้</p>
        {receipt && <MonthlyPdfButton {...receipt}/>}</>}
    </section>
  </main>;
}

export default function ElectiveGuest() {
  const [hash, setHash] = useState(() => window.location.hash);
  useEffect(() => {
    document.title = "ใบประเมิน Elective · Resident Corner";
    const change = () => setHash(window.location.hash);
    window.addEventListener("hashchange", change);
    return () => window.removeEventListener("hashchange", change);
  }, []);
  return <GuestForm key={hash} invitation={invitationFromHash(hash)} />;
}
