import React from "react";
import { caseAgeLabel, caseSexLabel, conferenceTreatmentField } from "../residentCases";
import { ChevronIcon, PhotoIcon } from "../components/Icons";
import { CaseModal, thaiDate } from "./CaseParts";
import CasePhoto, { CasePhotoViewer } from "./CasePhoto";

// Let a medical term move below the photo before breaking inside it. Leave
// spaces, punctuation and Thai text to the browser's native line breaking.
function wrapDiagnosis(text) {
  return text.split(/([A-Za-z0-9]+)/).map((part, index) =>
    index % 2 === 1 ? <span className="conf-term" key={index}>{part}</span> : part);
}

export function ConferenceDesk({ rows, index, onSelect, onOpenDeck, preview, mediaState, onRefresh }) {
  const current = rows[index];
  const gesture = React.useRef(null);
  function startSwipe(event) {
    gesture.current = null;
    if (!window.matchMedia("(max-width:750px)").matches || event.touches.length !== 1 ||
        event.target.closest("button, select, a, dialog")) return;
    const touch = event.touches[0];
    gesture.current = { x: touch.clientX, y: touch.clientY, id: current.id };
  }
  function finishSwipe(event) {
    const start = gesture.current;
    gesture.current = null;
    if (!start || event.touches.length || current.id !== start.id) return;
    const touch = event.changedTouches[0];
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(dy) * 1.6) return;
    const next = index + (dx < 0 ? 1 : -1);
    if (next >= 0 && next < rows.length) onSelect(next);
  }
  const previews = mediaState?.rows.slice(0, 4) || [];
  if (!current) return null;
  const field = conferenceTreatmentField(current);
  const diagnosis = current.diagnosis || "ยังไม่ระบุ Diagnosis";
  return <section className="conf-desk" aria-label="คุมการนำเสนอ">
    <nav className="conf-queue" aria-label="คิวเคส">
      <div className="conf-pane-head"><strong>คิวเคส</strong><span>{rows.length} เคส</span></div>
      <ol>{rows.map((row, position) => <li key={row.id}>
        <button type="button" aria-current={row.id === current.id ? "true" : undefined} onClick={() => onSelect(position)}>
          <span className="conf-queue-num">{position + 1}</span><span>{row.diagnosis || "ยังไม่ระบุ Diagnosis"}</span>
          {row.media_count > 0 && <PhotoIcon size={16} />}
        </button>
      </li>)}</ol>
      <label className="conf-queue-select">เลือกเคส
        <select value={index} onChange={event => onSelect(Number(event.target.value))}>
          {rows.map((row, position) => <option key={row.id} value={position}>{position + 1}. {row.diagnosis}</option>)}
        </select>
      </label>
    </nav>
    <article className="conf-focus" onTouchStart={startSwipe} onTouchEnd={finishSwipe} onTouchCancel={() => { gesture.current = null; }}>
      <div className="conf-focus-top"><div><span className="conf-case-position">เคส {index + 1} / {rows.length}</span>{current.case_code && <span className="conf-adm">{current.case_code}</span>}<span>วันที่รับ {thaiDate(current.admit_date)}</span></div></div>
      <div className="conf-focus-body">
        <div className="conf-focus-summary">
          {preview && previews.length > 0 && <div className="conf-thumbs" data-count={previews.length}>
            {previews.map((item, i) => <CasePhoto key={item.id} src={item.url} label={item.caption || `ภาพที่ ${i + 1}`}
              photos={mediaState.rows} startIndex={i} onRefresh={onRefresh} />)}
          </div>}
          <small>Diag</small>
          <h3>{preview && previews.length ? wrapDiagnosis(diagnosis) : diagnosis}</h3>
          <p>{caseAgeLabel(current.age_years)} · {caseSexLabel(current.sex)}</p>
          {preview && previews.length === 0 && (mediaState?.error
            ? <button type="button" className="secondary-button" onClick={onRefresh}>โหลดภาพอีกครั้ง</button>
            : <small role="status">{mediaState ? "ไม่มีภาพที่แสดงได้" : "กำลังโหลดภาพ…"}</small>)}
        </div>
        <div className="conf-focus-treatment"><small>{field === "management" ? "Management" : "Operation"}</small><strong>{current[field] || "ยังไม่ระบุ"}</strong></div>
      </div>
      <div className="conf-focus-foot"><button type="button" className="secondary-button" onClick={() => onOpenDeck(index)}>นำเสนอเคสนี้ <ChevronIcon size={16} /></button>
        <span><PhotoIcon size={16} /> {current.media_count || 0} ภาพ</span>
      </div>
    </article>
  </section>;
}

export function ProjectedCaseDetail({ row, index, total, media, mediaState, photo, onSelectPhoto, onRefresh }) {
  if (!row) return null;
  const field = conferenceTreatmentField(row);
  return <section className="conf-case-detail" aria-label="Deck">
    <div className="conf-case-copy">
      <div className="conf-case-reference"><span>เคส {index + 1} / {total}</span>{row.case_code && <span className="conf-adm">{row.case_code}</span>}<span>{caseAgeLabel(row.age_years)} · {caseSexLabel(row.sex)}</span></div>
      <small>Diag</small><h2>{row.diagnosis || "—"}</h2>
      <div className="conf-case-procedure"><small>{field === "management" ? "Management" : "Operation"}</small><strong>{row[field] || "ยังไม่ระบุ"}</strong></div>
      {field === "operation" && row.management && <div className="conf-case-extra"><small>Management</small><p>{row.management}</p></div>}
    </div>
    <div className="conf-case-media">
      <div className="conf-pane-head"><strong>ภาพประกอบ</strong><span>{row.media_count || 0} ภาพ</span></div>
      <div className="case-present-image">
        {media[photo] ? <CasePhoto key={row.id} src={media[photo].url} label={media[photo].caption || `ภาพที่ ${photo + 1}`}
          photos={media} startIndex={photo} onRefresh={onRefresh} />
          : mediaState?.error ? <button type="button" className="secondary-button" onClick={onRefresh}>โหลดรูปล่าสุด</button>
          : <span>{mediaState ? "ยังไม่มีภาพแนบ" : "กำลังโหลดภาพ…"}</span>}
      </div>
      {media.length > 1 && <div className="button-row">{media.map((item, position) => <button type="button" key={item.id} className="secondary-button" aria-pressed={position === photo} onClick={() => onSelectPhoto(position)}>ภาพ {position + 1}</button>)}</div>}
    </div>
  </section>;
}

export function ProjectedCasePhotos({ mediaState, onClose, onRefresh }) {
  if (mediaState?.rows.length) {
    return <CasePhotoViewer photos={mediaState.rows} onClose={onClose} onRefresh={onRefresh} />;
  }
  return <CaseModal title="ภาพประกอบ" onClose={onClose}>
    <p role="status">{mediaState?.error || (mediaState ? "เคสนี้ยังไม่มีภาพแนบ" : "กำลังโหลดภาพ…")}</p>
    {mediaState && <button type="button" className="secondary-button" onClick={onRefresh}>โหลดรูปล่าสุด</button>}
  </CaseModal>;
}
