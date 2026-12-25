import React, {useId, useRef, useState} from "react";
import {documentLabels, documentScale, items, monthlyGroups, redFlagLabels, scoreMeanings, sections} from "../monthlyAssessment";
import {dayLabel, flagCode, incidentList, scoreNumber, sheetProgress} from "../monthlySheet";
import "./monthlySheet.css";

export {emptyMonthlySheet} from "../monthlySheet";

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

function ChoiceBoxes({label, name, options, value, onChange, scores = false}) {
  return <div className={"msheet-choices" + (scores ? " is-score" : "")} role="radiogroup" aria-label={label}>
    {options.map((option, i) => <label className="msheet-choice" key={option}>
      <input type="radio" name={name} value={option} checked={value === option}
        aria-label={scores ? option + " คะแนน · " + scoreMeanings[i] : option} onChange={() => onChange(option)}/>
      <span>{option}{value === option && <i aria-hidden="true">✓</i>}</span>
    </label>)}
  </div>;
}

export function MonthlyDocumentFields({values, update}) {
  const id = useId();
  return monthlyGroups[4].items.map(([label], i) => <div className="msheet-doc" key={label}>
    <p><small>5.{i + 1}</small> {label}</p>
    <ChoiceBoxes name={id + "-doc-" + i} label={label} options={[...documentScale.keys()]} value={values[i]}
      onChange={next => update(values.map((v,j) => i === j ? next : v))}/>
  </div>);
}

function IncidentFields({name, value = {}, update}) {
  return <div className="msheet-event">
    <label>วันที่เกิดเหตุ<span className="msheet-date">
      <input aria-label={"วันที่เกิดเหตุ " + name} type="date" value={value.date || ""}
        onChange={e => update({...value, date: e.target.value})}/>
      {value.date && <span aria-hidden="true">{dayLabel(value.date)}</span>}
    </span></label>
    <label>เหตุการณ์ที่สังเกต<textarea aria-label={"เหตุการณ์ที่สังเกต " + name} rows={2} maxLength={1200}
      placeholder="บันทึกข้อเท็จจริง โดยเว้นข้อมูลระบุตัวผู้ป่วย" value={value.text || ""}
      onChange={e => update({...value, text: e.target.value})}/></label>
  </div>;
}

function AttendanceFields({sheet, onChange}) {
  const evidence = sheet.evidence;
  const flags = evidence.flags;
  const checked = Object.keys(flags || {});
  function updateFlags(next) {
    onChange({...sheet, red_flag: Object.keys(next || {}).length > 0, evidence: {...evidence, flags: next}});
  }
  function toggle(key) {
    const next = {...flags};
    if (next[key]) delete next[key]; else next[key] = {date: "", text: ""};
    updateFlags(Object.keys(next).length ? next : null);
  }
  return <>
    <label className="msheet-days">ขาดงานโดยไม่ลา (วัน)
      <input type="number" min="0" max="31" step="1" inputMode="numeric" value={sheet.absent_days}
        onChange={e => onChange({...sheet, absent_days: e.target.value})}/>
    </label>
    <div className="msheet-warning"><strong>Red flag คือพฤติกรรมร้ายแรง</strong>
      <p>หากพบข้อใด ให้บันทึกวันที่และเหตุการณ์เพื่อส่งคณะกรรมการพิจารณาโดยไม่ขึ้นกับคะแนนรวม</p></div>
    {evidence.red_flag && <p className="msheet-warning">บันทึกจากใบเดิม · {evidence.red_flag}</p>}
    <label className="msheet-check is-none">
      <input type="checkbox" checked={flags != null && !checked.length}
        onChange={e => updateFlags(e.target.checked ? {} : null)}/>ไม่พบพฤติกรรมตามรายการ</label>
    <p className="msheet-flag-label">พฤติกรรมที่พบ <small>เลือกได้หลายข้อ</small></p>
    {redFlagLabels.map((label, i) => {
      const key = flagCode(i);
      return <label className={"msheet-check" + (flags?.[key] ? " is-marked" : "")} key={key}>
        <input type="checkbox" checked={Boolean(flags?.[key])} onChange={() => toggle(key)}/>
        <span><b>{key}</b> {label}</span>
      </label>;
    })}
    {redFlagLabels.map((_, i) => {
      const key = flagCode(i);
      return flags?.[key] && <div className="msheet-note" key={key}><strong>บันทึกเหตุการณ์ข้อ {key}</strong>
        <IncidentFields name={key} value={flags[key]} update={v => updateFlags({...flags, [key]: v})}/>
      </div>;
    })}
  </>;
}

export function MonthlySheetFields({sheet, onChange, onComplete, evaluator, initial=0, book, submitLabel = "ตรวจทานก่อนเซ็นชื่อ"}) {
  const [open, setOpen] = useState(initial);
  const [hint, setHint] = useState("");
  const headers = useRef([]);
  const id = useId();
  const progress = sheetProgress(sheet);
  const count = progress.slice(0, 4).reduce((sum, p) => sum + p.count, 0);
  const completed = progress.filter(p => p.done).length;
  const updateEvidence = (key, value) => onChange({...sheet, evidence: {...sheet.evidence, [key]: value}});
  function reveal(index, focus) {
    setOpen(index);
    setHint("");
    if (focus) requestAnimationFrame(() => {
      const el = headers.current[index ?? 0];
      el?.focus({preventScroll: true});
      el?.scrollIntoView({block: "start"});
    });
  }
  function review(e) {
    e.preventDefault();
    const missing = progress.findIndex(p => !p.done);
    if (missing < 0) { onComplete(); return; }
    reveal(missing, true);
    setHint("ยังกรอกหมวด " + (missing + 1) + " ไม่ครบ กรุณาตรวจรายการและบันทึกเหตุการณ์ที่จำเป็น");
  }
  return <div className="msheet">
    <aside className="msheet-rail"><h3>หมวดการประเมิน <small>{completed} / 6</small></h3>
      <nav aria-label="หมวดการประเมิน">{monthlyGroups.map((group, i) => <button key={group.title} type="button"
        aria-current={open === i ? "step" : undefined} onClick={() => reveal(i, true)}>
        <b>{progress[i].done ? "✓" : i + 1}</b>{group.title}</button>)}</nav>
      {evaluator && <div><small>ผู้ประเมิน</small><strong>{evaluator}</strong></div>}
    </aside>
    <form className="msheet-main" noValidate onSubmit={review}>
      <div className="msheet-progress"><div><strong>{book ? `ประเมินครบ ${completed} จาก 6 หมวด` : `ให้คะแนนแล้ว ${count} / 20 ข้อ`}</strong>
        {!book&&<span>ครบ {completed} จาก 6 หมวด</span>}
        <button type="button" onClick={() => reveal(null, true)}>ดูทุกหมวด</button></div>
        <progress value={book?completed:count} max={book?6:20} aria-label={book?"หมวดที่ประเมินครบ":"จำนวนข้อที่ให้คะแนนแล้ว"}/>
        <details hidden={!!book&&open>=4}><summary>ความหมายคะแนน 1–5</summary>
          <ol>{scoreMeanings.map(label => <li key={label}>{label}</li>)}</ol></details>
      </div>
      {hint && <p className="msheet-warning" role="alert">{hint}</p>}
      {monthlyGroups.map((group, g) => {
        const active = open === g;
        const p = progress[g];
        const status = g !== 5 ? p.count + " / " + p.total : p.count ? "พบ " + p.count + " ข้อ" : p.done ? "ไม่พบ" : "รอระบุ";
        return <section hidden={!!book&&open!==null&&!active} className="msheet-section" key={group.title}>
          <h3><button ref={el => { headers.current[g] = el; }} type="button" id={id + "-h" + g}
            aria-controls={id + "-g" + g} aria-expanded={active} onClick={() => reveal(active ? null : g)}>
            <b>{String(g + 1).padStart(2,"0")}</b><strong>{group.title}</strong><small>{p.done && "✓ "}{status}</small><i aria-hidden="true">⌄</i>
          </button></h3>
          <div className="msheet-body" id={id + "-g" + g} aria-labelledby={id + "-h" + g} role="region" hidden={!active}>
            {g < 4 && group.items.map(([label, detail], j) => {
              const i = sections[g].start + j;
              const number = scoreNumber(g, i);
              return <div className="msheet-row" key={number}><div className="msheet-question"><small>{number}</small>
                <div><strong>{label}</strong>{detail && <small>{detail}</small>}</div></div>
                <ChoiceBoxes name={id + "-" + number} label={number + " " + label} options={[1,2,3,4,5]} scores
                  value={sheet.scores[i]} onChange={v => onChange({...sheet, scores: sheet.scores.map((s,k) => k === i ? v : s)})}/>
                {sheet.scores[i] === 1 && <div className="msheet-note"><strong>บันทึกเหตุการณ์ประกอบคะแนน 1</strong>
                  <IncidentFields name={number} value={sheet.evidence[i + 1]} update={v => updateEvidence(i + 1, v)}/></div>}
              </div>;
            })}
            {g === 4 && book}{g === 4 && <MonthlyDocumentFields values={sheet.logs} update={logs => onChange({...sheet, logs})}/>}
            {g === 5 && <AttendanceFields sheet={sheet} onChange={onChange}/>}
            <div className="msheet-next">{g < 5 ? <button type="button" onClick={() => reveal(g + 1, true)}>หมวดถัดไป →</button>
              : <button type="submit">{submitLabel} →</button>}</div>
          </div>
        </section>;
      })}
      <details className="msheet-comments"><summary>ความเห็นเพิ่มเติม</summary>
        {[["strength","จุดเด่น"],["growth","สิ่งที่ต้องพัฒนา"]].map(([key, label]) => <label key={key}>{label}
          <textarea rows={2} maxLength={1600} value={sheet.evidence[key] || ""} onChange={e => updateEvidence(key, e.target.value)}/></label>)}
      </details>
      <button type="submit" className="primary-button msheet-submit">{submitLabel} →</button>
    </form>
  </div>;
}

export function MonthlySignedSummary({sheet}) {
  const evidence = sheet.evidence || {};
  return <div className="monthly-signed">
    {sections.map(({title, start, end}, g) => <details key={title}><summary>{title} · {sheet.scores.slice(start,end).reduce((a,b) => a+b,0)}/{(end-start)*5}</summary>
      <dl>{items.slice(start,end).map((label,j) => <div key={label}><dt>{g+1}.{j+1} {label}</dt><dd>{sheet.scores[start+j]}/5</dd></div>)}</dl></details>)}
    <dl>{documentLabels.map((label,i) => <div key={label}><dt>{label}</dt><dd>{sheet.logs[i]}</dd></div>)}
      <div><dt>ขาดงานโดยไม่ลา</dt><dd>{sheet.absent_days} วัน</dd></div>
      <div><dt>Red flag</dt><dd>{sheet.red_flag ? "พบ · รอคณะกรรมการพิจารณา" : "ไม่พบ"}</dd></div>
    </dl>
    {incidentList(sheet).map(note => <div key={note.label + note.number} className="msheet-note"><strong>
      {note.label} {note.number} {note.date && "· " + dayLabel(note.date)}</strong>
      {note.number.startsWith("6.") && <p>{redFlagLabels[Number(note.number.slice(2)) - 1]}</p>}
      <p className="monthly-evidence">{note.text}</p></div>)}
    {evidence.strength && <p><b>จุดเด่น</b> · {evidence.strength}</p>}
    {evidence.growth && <p><b>สิ่งที่ต้องพัฒนา</b> · {evidence.growth}</p>}
  </div>;
}
