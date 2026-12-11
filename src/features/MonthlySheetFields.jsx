import React from "react";
import { documentLabels, documentScale, items, sections } from "../monthlyAssessment";
import "./monthlySheet.css";

export function emptyMonthlySheet() {
  return { scores: Array(items.length).fill(""), logs: documentLabels.map(() => ""), evidence: {}, absent_days: 0, red_flag: false };
}

const ratings = [1, 2, 3, 4, 5];
const outcomes = ["ผ่าน", "ผ่าน แต่ต้องติดตาม", "ไม่ผ่าน"];

export function MonthlyDocumentFields({ values, update }) {
  return documentLabels.map((label, i) => <label className="monthly-field" key={label}>
    {label}<select required value={values[i] ?? ""} onChange={e => update(values.map((v, j) => j === i ? e.target.value : v))}>
      <option value="">เลือกสถานะ</option>
      {[...documentScale.keys()].map(status => <option key={status}>{status}</option>)}
    </select>
  </label>);
}

export function MonthlySheetFields({ sheet, onChange }) {
  function update(key, value) { onChange({ ...sheet, [key]: value }); }
  function updateEvidence(key, value) { update("evidence", { ...sheet.evidence, [key]: value }); }
  return <div className="monthly-fields">
    {sections.map(({ title, start, end }, sectionIndex) => <fieldset key={title}>
      <legend>{title}</legend>
      {items.slice(start, end).map((label, offset) => {
        const i = start + offset;
        const number = (sectionIndex + 1) + "." + (offset + 1);
        return <div className="monthly-question" key={label}>
          <label className="monthly-score"><span>{number} {label}</span>
            <select required value={sheet.scores[i]}
              onChange={e => update("scores", sheet.scores.map((v, j) => j === i ? (e.target.value ? Number(e.target.value) : "") : v))}>
              <option value="">เลือก</option>{ratings.map(n => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
          {sheet.scores[i] === 1 && <label className="monthly-field">วันที่และเหตุการณ์ประกอบข้อ {number}
            <textarea required rows={2} value={sheet.evidence[i + 1] ?? ""} onChange={e => updateEvidence(i + 1, e.target.value)}/>
          </label>}
        </div>;
      })}
    </fieldset>)}
    <fieldset><legend>Logbook และ operative note</legend><MonthlyDocumentFields values={sheet.logs} update={v => update("logs", v)}/></fieldset>
    <fieldset><legend>การมาปฏิบัติงานและ Red flag</legend>
      <label className="monthly-field">ขาดงานโดยไม่ลา (วัน)<input type="number" min="0" max="31" step="1" required
        value={sheet.absent_days} onChange={e => update("absent_days", e.target.value)}/></label>
      <label className="monthly-check"><input type="checkbox" checked={sheet.red_flag} onChange={e => update("red_flag", e.target.checked)}/>พบ Red flag</label>
      {sheet.red_flag && <label className="monthly-field">วันที่และเหตุการณ์ Red flag<textarea required rows={2}
        value={sheet.evidence.red_flag ?? ""} onChange={e => updateEvidence("red_flag", e.target.value)}/></label>}
    </fieldset>
  </div>;
}

// Decision and comments are written at review, after the evaluator signs the sheet.
export function MonthlyDecisionFields({ value, update, fixedOutcome }) {
  const field = (key, next) => update({ ...value, [key]: next });
  return <>
    {fixedOutcome ? <p><strong>ผลตามเกณฑ์ประจำเดือน · {fixedOutcome}</strong></p>
      : <label>มติของหน่วย<select required value={value.outcome ?? ""} onChange={e => field("outcome", e.target.value)}>
        <option value="">เลือก</option>{outcomes.map(o => <option key={o}>{o}</option>)}</select></label>}
    <label>เหตุผลที่จะแสดงให้ Resident<textarea required maxLength={fixedOutcome ? 3000 : undefined} value={value.reason ?? ""} onChange={e => field("reason", e.target.value)}/></label>
    <label>คำแนะนำ<textarea maxLength={fixedOutcome ? 3000 : undefined} value={value.feedback ?? ""} onChange={e => field("feedback", e.target.value)}/></label>
  </>;
}

export function MonthlySignedSummary({ sheet }) {
  return <div className="monthly-signed">
    {sections.map(({ title, start, end }, group) => {
      const scores = sheet.scores.slice(start, end);
      return <details key={title}><summary>{title} · {scores.reduce((a,b) => a + b, 0)}/{scores.length * 5}</summary>
        <dl>{scores.map((score, j) => <div key={j}><dt>{group + 1}.{j + 1} {items[start + j]}</dt>
          <dd>{score}/5</dd>{score === 1 && <dd className="monthly-evidence">{sheet.evidence[start + j + 1]}</dd>}</div>)}</dl></details>;
    })}
    <dl>{documentLabels.map((label, i) => <div key={label}><dt>{label}</dt><dd>{sheet.logs[i]}</dd></div>)}
      <div><dt>ขาดงานโดยไม่ลา</dt><dd>{sheet.absent_days} วัน</dd></div>
      <div><dt>Red flag</dt><dd>{sheet.red_flag ? "พบ" : "ไม่พบ"}</dd>
        {sheet.red_flag && <dd className="monthly-evidence">{sheet.evidence.red_flag}</dd>}</div></dl>
  </div>;
}
