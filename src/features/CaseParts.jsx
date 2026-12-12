import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ShieldIcon, XIcon } from "../components/Icons";
import { CASE_LIMITS, canDeleteNote, canEditNote, caseErrorMessage, caseTreatmentField, caseTypeLabel, CASE_TYPES } from "../residentCases";
import { addCaseNote, addConferenceNote, deleteCaseNote, editCaseNote, loadCaseNotes } from "../residentCasesApi";

export const thaiDate = (value) =>
  value ? new Intl.DateTimeFormat("th-TH", { dateStyle: "medium", timeZone: "Asia/Bangkok" }).format(new Date(`${value}T12:00:00+07:00`)) : "—";
export const thaiDateTime = (value) =>
  value ? new Intl.DateTimeFormat("th-TH", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Bangkok" }).format(new Date(value)) : "—";
export const personName = (people, id) => people.find((person) => person.user_id === id)?.full_name || "ไม่ทราบชื่อ";

export function CaseModal({ title, onClose, closeDisabled = false, closeLabel = "ปิด", className = "", initialFocusRef, role, describedBy, children }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const dialog = ref.current;
    const trigger = document.activeElement;
    dialog.showModal();
    initialFocusRef?.current?.focus({ preventScroll: true });
    return () => {
      if (dialog.open) dialog.close();
      queueMicrotask(() => {
        if (!document.querySelector("dialog[open]") && trigger?.isConnected &&
            document.activeElement === document.body) trigger.focus({ preventScroll: true });
      });
    };
  }, []);
  return (
    <dialog ref={ref} role={role} className={`case-modal ${className}`.trim()} aria-label={title} aria-describedby={describedBy}
      onCancel={event => { if (event.target !== event.currentTarget) return; event.preventDefault(); if (!closeDisabled) onClose(); }}
      onKeyDown={event => {
        const dialog = event.currentTarget;
        if (event.target.closest("dialog") !== dialog) return;
        if (event.key === "Escape") {
          event.stopPropagation();
          // Repeated native dialog cancellations can be non-cancelable.
          // Keep the form mounted when Escape returns from its discard prompt.
          if (!event.isComposing && !event.defaultPrevented) {
            event.preventDefault();
            if (!closeDisabled && !event.repeat) onClose();
          }
          return;
        }
        if (event.key !== "Tab") return;
        const stops = [...dialog.querySelectorAll("a[href],button,input,select,textarea,summary,[tabindex]")]
          .filter(el => el.tabIndex >= 0 && !el.matches(":disabled") && el.getClientRects().length &&
            !el.closest("[inert]") && getComputedStyle(el).visibility === "visible");
        const first = stops[0];
        const last = stops.at(-1);
        if (event.shiftKey ? event.target === first || event.target === dialog : event.target === last) {
          event.preventDefault();
          (event.shiftKey ? last : first)?.focus();
        }
      }}
      onClick={event => {
        if (closeDisabled || event.target !== event.currentTarget) return;
        const rect = event.currentTarget.getBoundingClientRect();
        if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) onClose();
      }}>
      <div className="case-modal-head">
        <h2>{title}</h2>
        <button type="button" className="icon-button" onClick={onClose} disabled={closeDisabled} aria-label={closeLabel}><XIcon /></button>
      </div>
      <div className="case-modal-body">{children}</div>
    </dialog>
  );
}

function CaseStatusDot({ type }) {
  return <span className="case-status-dot" data-type={type || "unset"} aria-hidden="true" />;
}

export function CaseTypeDot({ type }) {
  const label = caseTypeLabel(type);
  return <span title={label}><CaseStatusDot type={type} /><span className="visually-hidden">{label}</span></span>;
}

export function CaseTypeLegend() {
  return <div className="case-type-legend" role="group" aria-label="ความหมายจุดสี Type">
    {[...CASE_TYPES, ["", "ยังไม่ระบุ"]].map(([type, label]) => <span key={type}><CaseStatusDot type={type} />{label}</span>)}
  </div>;
}

export function CaseTreatmentSummary({ row }) {
  const field = caseTreatmentField(row.treatment_type);
  if (!field) return "—";
  return <div className="case-treatment-summary"><small>{field === "operation" ? "Operation" : "Management"}</small>
    <span>{row[field]?.trim() || "—"}</span></div>;
}

export function CaseTypeChip({ type }) {
  return <span className={`case-status case-type-${type || "unset"}`}>{caseTypeLabel(type)}</span>;
}

export function PrivacyNotice() {
  return (
    <p className="case-privacy-note">
      <ShieldIcon size={16} /> ห้ามใส่ชื่อ-นามสกุล, HN หรือข้อมูลระบุตัวผู้ป่วยในช่องใดๆ รวมถึงในภาพ
    </p>
  );
}

// Append-only discussion notes: every author adds their own row, so two people
// typing at the same time never overwrite each other.
export function CaseNotes({ caseId, user, people, meetingDate = null }) {
  const [notes, setNotes] = useState(null);
  const [error, setError] = useState("");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(null);
  const seq = useRef(0);

  async function reload() {
    const mine = ++seq.current;
    try {
      const rows = await loadCaseNotes(caseId);
      if (mine === seq.current) setNotes(rows);
    } catch (nextError) {
      if (mine === seq.current) setError(caseErrorMessage(nextError));
    }
  }
  useEffect(() => {
    setNotes(null);
    setEditing(null);
    setBody("");
    setError("");
    reload();
  }, [caseId]);

  async function run(action) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await action();
      await reload();
    } catch (nextError) {
      setError(caseErrorMessage(nextError));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="case-notes">
      <h3>
        {meetingDate ? `ข้ออภิปราย / Learning points · ประชุมวันที่ ${thaiDate(meetingDate)}` : "ข้ออภิปราย / Learning points"}{" "}
        <span className="case-count">{meetingDate ? (notes || []).filter((note) => note.meeting_date === meetingDate).length : notes?.length ?? "…"}</span>
      </h3>
      {error && <p className="form-error" role="alert">{error}</p>}
      {meetingDate && notes && !notes.some((note) => note.meeting_date === meetingDate) && <p className="case-muted">ยังไม่มีโน้ตของเคสนี้ในประชุมครั้งนี้</p>}
      {!meetingDate && notes?.length === 0 && <p className="case-muted">ยังไม่มีโน้ต</p>}
      {(meetingDate ? [...(notes || [])].sort((a, b) => Number(b.meeting_date === meetingDate) - Number(a.meeting_date === meetingDate)) : notes || []).map((note) => (
        <div className="case-note" key={note.id}>
          <small>
            {personName(people, note.author_id)} · {thaiDateTime(note.created_at)}
            {note.edited_at ? " · แก้ไขแล้ว" : ""}
            {meetingDate && note.meeting_date !== meetingDate ? ` · ${note.meeting_date ? `ประชุม ${thaiDate(note.meeting_date)}` : "โน้ตทั่วไป"}` : ""}
          </small>
          {editing?.id === note.id ? (
            <>
              <textarea rows={2} maxLength={CASE_LIMITS.note} value={editing.body} onChange={(event) => setEditing({ id: note.id, body: event.target.value })} />
              <div className="button-row">
                <button type="button" className="primary-button" disabled={busy || !editing.body.trim()} onClick={() => run(async () => { await editCaseNote(note.id, editing.body); setEditing(null); })}>บันทึก</button>
                <button type="button" className="secondary-button" onClick={() => setEditing(null)}>ยกเลิก</button>
              </div>
            </>
          ) : (
            <>
              <p>{note.body}</p>
              <div className="button-row">
                {canEditNote(user, note) && <button type="button" className="link-button" onClick={() => setEditing({ id: note.id, body: note.body })}>แก้ไข</button>}
                {canDeleteNote(user, note) && (
                  <button type="button" className="link-button" disabled={busy} onClick={() => { if (window.confirm("ลบโน้ตนี้?")) run(() => deleteCaseNote(note.id)); }}>ลบ</button>
                )}
              </div>
            </>
          )}
        </div>
      ))}
      <label>
        เพิ่มโน้ต (ทุกคนจดพร้อมกันได้ ไม่ทับกัน)
        <textarea rows={2} maxLength={CASE_LIMITS.note} value={body} onChange={(event) => setBody(event.target.value)} placeholder="พิมพ์ประเด็นอภิปราย…" />
      </label>
      <div className="button-row">
        <button type="button" className="primary-button" disabled={busy || !body.trim()} onClick={() => run(async () => { await (meetingDate ? addConferenceNote(caseId, meetingDate, body) : addCaseNote(caseId, body)); setBody(""); })}>เพิ่มโน้ต</button>
      </div>
    </div>
  );
}
