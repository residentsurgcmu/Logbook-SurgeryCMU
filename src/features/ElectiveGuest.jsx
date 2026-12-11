import React, { useEffect, useRef, useState } from "react";
import RelayLogo from "../components/RelayLogo";
import { electiveDates, electiveMessage, invitationFromHash } from "../electiveFeedback";
import { callElectiveGuest } from "../electiveGuestApi";
import "./electiveFeedback.css";

export function GuestForm({ invitation, api = callElectiveGuest }) {
  const [step, setStep] = useState(invitation ? "intro" : "invalid");
  const [code, setCode] = useState("");
  const [session, setSession] = useState("");
  const [form, setForm] = useState(null);
  const [draft, setDraft] = useState(null);
  const [confirmed, setConfirmed] = useState(false);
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
        setDraft(current => current ?? { feedback: reply.form.feedback || "", next_steps: reply.form.next_steps || "" });
        setStep("form");
      } else {
        await api({ ...invitation, action: "submit", session, ...draft, confirmed });
        setSession(""); setForm(null); setDraft(null); setStep("done");
      }
    } catch (e) {
      setError(electiveMessage(e));
      if (e.message === "LINK") { setStep("invalid"); setSession(""); setDraft(null); }
      if (e.message === "SESSION") { setStep("intro"); setSession(""); }
    } finally { lock.current = false; setBusy(false); }
  }
  const titles = { intro: "ยืนยันอีเมลเพื่อเปิดใบประเมิน", code: "กรอกรหัสยืนยัน", form: "ประเมิน Resident",
    review: "ตรวจทานก่อนส่ง", done: "ส่งใบประเมินแล้ว", invalid: "เปิดคำเชิญนี้ไม่ได้" };
  return <main className="ef-guest">
    <header className="ef-brand"><RelayLogo alt="" width="44" height="44"/><div><strong>Resident Corner</strong><span>ภาควิชาศัลยศาสตร์ มช.</span></div></header>
    <section className="ef-panel ef-stack">
      <div><p className="ef-kicker">Elective ต่างสถาบัน</p><h1 ref={heading} tabIndex="-1">{titles[step]}</h1></div>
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
      {(step === "form" || step === "review") && <><div className="ef-context"><strong>{form.resident}</strong>
        <span>{form.institution} · {electiveDates(form.start, form.end)}</span><span>ผู้ประเมิน · {form.evaluator}</span></div>
        {form.note && <p className="ef-note"><b>ฝ่ายการศึกษาขอให้ทบทวน</b><br/>{form.note}</p>}</>}
      {step === "form" && <form className="ef-stack" onSubmit={e => { e.preventDefault(); setError(""); setConfirmed(false); setStep("review"); }}>
        <label>Feedback จากการฝึก<textarea required maxLength={3000} rows="5" value={draft.feedback}
          onChange={e => setDraft({ ...draft, feedback: e.target.value })}/></label>
        <label>คำแนะนำสำหรับการฝึกต่อ (ถ้ามี)<textarea maxLength={3000} rows="3" value={draft.next_steps}
          onChange={e => setDraft({ ...draft, next_steps: e.target.value })}/></label>
        <small>กรุณาเว้นชื่อ HN และข้อมูลระบุตัวผู้ป่วย ข้อความทั้งสองช่องจะส่งให้ Resident หลังฝ่ายการศึกษาประกาศ</small>
        <button className="primary-button" disabled={!draft.feedback.trim()}>ตรวจทานใบประเมิน</button>
      </form>}
      {step === "review" && <><FeedbackText feedback={draft.feedback} nextSteps={draft.next_steps}/>
        <label className="ef-check"><input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)}/>ฉันตรวจชื่อ Resident และยืนยันข้อความนี้</label>
        <div className="ef-actions"><button className="primary-button" disabled={busy || !confirmed} onClick={() => run("submit")}>ส่งให้ฝ่ายการศึกษา</button>
          <button className="secondary-button" disabled={busy} onClick={() => { setError(""); setStep("form"); }}>กลับไปแก้ไข</button></div></>}
      {step === "done" && <p>ฝ่ายการศึกษาได้รับใบประเมินแล้ว เมื่อ Admin ตรวจรับและประกาศ Resident จะอ่านข้อเสนอแนะได้ใน My Space คุณปิดหน้านี้ได้</p>}
    </section>
  </main>;
}

export function FeedbackText({ feedback, nextSteps }) {
  return <dl className="ef-feedback"><dt>Feedback จากการฝึก</dt><dd>{feedback}</dd>
    {nextSteps && <><dt>คำแนะนำสำหรับการฝึกต่อ</dt><dd>{nextSteps}</dd></>}</dl>;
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
