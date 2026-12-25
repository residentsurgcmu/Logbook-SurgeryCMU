import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  createResidentExamMpl,
  deleteResidentExamDraft,
  listExamStandards,
  saveResidentExamResults,
  setResidentExamPublication,
} from "../residentApi";
import { fullScoreError, groupExamRecords, mplError, outcomeLabel, participantOutcome, PGY_LEVELS, residentChoices, resultKey, scoresDiffer } from "../examScoring";
import ExamExportButton from "./ExamExportButton";
import { MplInputs } from "./ExamMplFields";
import ExamScoreEditor from "./ExamScoreEditor";
import ExamStandards from "./ExamStandards";
import ManagedExams from "./ManagedExams";

const thaiDate = (value) =>
  new Intl.DateTimeFormat("th-TH", {
    dateStyle: "medium",
    timeZone: "Asia/Bangkok",
  }).format(new Date(`${value}T12:00:00+07:00`));
// Mirrors the server rule in save_resident_exam_results so the Admin sees
// which Resident's cell is wrong instead of a generic English error.
export function examScoreError(value, maxScore) {
  const text = String(value ?? "").trim();
  if (!/^[0-9]{1,8}(\.[0-9]{1,2})?$/.test(text)) return "ต้องเป็นตัวเลขไม่ติดลบ ทศนิยมไม่เกิน 2 ตำแหน่ง";
  if (maxScore != null && Number(text) > Number(maxScore)) return `ต้องไม่เกินคะแนนเต็ม ${maxScore}`;
  return "";
}

const today = () =>
  new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone: "Asia/Bangkok",
  }).format(new Date());
const eventTypeLabel = (type) =>
  type === "xray_anatomy" ? "X-ray & Anatomy" : "MCQ";

function MplCell({ result, mpl, max }) {
  if (!result) return "—";
  return (
    <>
      <strong>{result.score}</strong>{max != null ? ` / ${max}` : ""}
      <br />
      <small>{mpl != null ? `MPL ${mpl}` : "ยังไม่ตั้งเกณฑ์"}</small>
      <span className={`exam-outcome ${result.outcome || "none"}`}>{outcomeLabel(result.outcome, result.outcomeSource)}</span>
    </>
  );
}

function EventResultTable({ event, participants = event.participants }) {
  if (!participants.length) return null;
  const computed = event.scoringMode === "mpl";
  return (
    <div className="resident-table-wrap">
      <table className="exam-result-table">
        <thead>
          <tr>
            <th>Resident</th>
            <th>PGY</th>
            {event.type === "mcq" ? (
              computed ? <th>คะแนน / ผล</th> : (
                <>
                  <th>คะแนน</th>
                  <th>ผล</th>
                </>
              )
            ) : (
              event.parts.map((part) => <th key={part.id}>{part.name}</th>)
            )}
          </tr>
        </thead>
        <tbody>
          {participants.map((participant) => {
            const mcqKey = resultKey(participant.id, null);
            const mcqResult = event.results.get(mcqKey);
            return (
              <tr key={participant.id}>
                <td>{participant.name}</td>
                <td>{participant.pgy ? `PGY ${participant.pgy}` : "—"}</td>
                {event.type === "mcq" ? (
                  computed ? (
                    <td><MplCell result={mcqResult} mpl={event.mpls.get(mcqKey)} max={event.maxScore} /></td>
                  ) : (
                    <>
                      <td>
                        {mcqResult?.score ?? "—"}
                        {event.maxScore != null ? ` / ${event.maxScore}` : ""}
                      </td>
                      <td>{outcomeLabel(mcqResult?.outcome)}</td>
                    </>
                  )
                ) : (
                  event.parts.map((part) => {
                    const key = resultKey(participant.id, part.id);
                    return computed ? (
                      <td key={part.id}><MplCell result={event.results.get(key)} mpl={event.mpls.get(key)} max={part.maxScore} /></td>
                    ) : (
                      <td key={part.id}>
                        {outcomeLabel(
                          event.results.get(resultKey(participant.id, part.id))?.outcome,
                        )}
                      </td>
                    );
                  })
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function NewExamForm({ residents, standards, onCreated }) {
  const [type, setType] = useState("xray_anatomy");
  const [date, setDate] = useState(today());
  const [title, setTitle] = useState("X-ray & Anatomy");
  const [maxScore, setMaxScore] = useState("");
  const blankPart = () => ({ name: "", maxScore: "", mpl: {} });
  const [parts, setParts] = useState([blankPart()]);
  const [mcqMpl, setMcqMpl] = useState({});
  const [participantIds, setParticipantIds] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // Copy the central standards into this exam (editable for this exam only). A section
  // the Admin has already touched is never overwritten by late-loading standards, and
  // switching the exam type keeps both sections' values.
  const editedParts = useRef(false);
  const editedMcq = useRef(false);
  const changeParts = (updater) => { editedParts.current = true; setParts(updater); };
  const changeMaxScore = (value) => { editedMcq.current = true; setMaxScore(value); };
  const changeMcqMpl = (value) => { editedMcq.current = true; setMcqMpl(value); };
  useEffect(() => {
    if (!editedMcq.current) {
      const standard = standards.find((item) => item.examType === "mcq");
      setMaxScore(standard?.maxScore ?? "");
      setMcqMpl({ ...(standard?.mpl || {}) });
    }
    if (!editedParts.current) {
      const copied = standards
        .filter((item) => item.examType === "xray_anatomy")
        .map((item) => ({ name: item.partName, maxScore: item.maxScore, mpl: { ...item.mpl } }));
      setParts(copied.length ? copied : [blankPart()]);
    }
  }, [standards]);
  const residentIds = useMemo(() => residents.map((resident) => resident.id), [residents]);
  // Pre-select everyone once. Refilling an empty selection on every workspace
  // refresh undid "ยกเลิกทั้งหมด" and silently created the exam for all.
  const participantsFilled = useRef(false);
  useEffect(() => {
    if (participantsFilled.current || !residentIds.length) return;
    participantsFilled.current = true;
    setParticipantIds((current) => (current.length ? current : residentIds));
  }, [residentIds]);

  const toggleParticipant = (id) =>
    setParticipantIds((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
    );
  const changeType = (nextType) => {
    setType(nextType);
    setTitle(nextType === "mcq" ? "MCQ" : "X-ray & Anatomy");
    setError("");
  };
  async function submit(event) {
    event.preventDefault();
    const cleanedParts = parts.map((part) => ({ ...part, name: part.name.trim() }));
    if (!participantIds.length) return setError("กรุณาเลือก Resident ที่เข้าสอบอย่างน้อย 1 คน");
    if (!title.trim()) return setError("กรุณาระบุชื่อข้อสอบ");
    if (type === "mcq") {
      const maxProblem = fullScoreError(maxScore);
      if (maxProblem) return setError(maxProblem);
      for (const pgy of PGY_LEVELS) {
        const problem = mplError(mcqMpl[pgy], maxScore);
        if (problem) return setError(`MCQ PGY ${pgy}: ${problem}`);
      }
    } else {
      if (!cleanedParts.length || cleanedParts.some((part) => !part.name))
        return setError("กรุณาระบุ part X-ray & Anatomy ทุกช่อง");
      if (new Set(cleanedParts.map((part) => part.name.toLowerCase())).size !== cleanedParts.length)
        return setError("ชื่อ part X-ray & Anatomy ห้ามซ้ำกัน");
      for (const part of cleanedParts) {
        const maxProblem = fullScoreError(part.maxScore);
        if (maxProblem) return setError(`${part.name}: ${maxProblem}`);
        for (const pgy of PGY_LEVELS) {
          const problem = mplError(part.mpl[pgy], part.maxScore);
          if (problem) return setError(`${part.name} PGY ${pgy}: ${problem}`);
        }
      }
    }
    setBusy(true);
    setError("");
    try {
      const eventId = await createResidentExamMpl({
        type,
        date,
        title,
        maxScore,
        parts: type === "mcq" ? [{ name: "MCQ", mpl: mcqMpl }] : cleanedParts,
        participantIds,
      });
      await onCreated(eventId);
    } catch (nextError) {
      setError(nextError.message || "สร้างรายการสอบไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="resident-panel exam-create-form" onSubmit={submit}>
      <div className="section-heading">
        <h2>สร้างรายการสอบ</h2>
        <p>รายการใหม่เป็น Draft และจะยังไม่แสดงต่อ Resident หรือ Staff</p>
      </div>
      <div className="resident-form-grid">
        <label>
          ประเภทข้อสอบ
          <select value={type} onChange={(event) => changeType(event.target.value)}>
            <option value="xray_anatomy">X-ray &amp; Anatomy</option>
            <option value="mcq">MCQ</option>
          </select>
        </label>
        <label>
          วันที่สอบ
          <input type="date" value={date} onChange={(event) => setDate(event.target.value)} required />
        </label>
        <label className="wide">
          ชื่อข้อสอบ
          <input value={title} onChange={(event) => setTitle(event.target.value)} maxLength="160" required />
        </label>
        {type === "mcq" ? (
          <div className="wide exam-parts">
            <label>
              คะแนนเต็ม
              <input type="number" inputMode="decimal" min="0.01" step="0.01" value={maxScore} onChange={(event) => changeMaxScore(event.target.value)} required />
            </label>
            <strong>MPL ตามชั้นปี (เฉพาะรอบนี้)</strong>
            <MplInputs values={mcqMpl} maxScore={maxScore} label="MCQ" onChange={changeMcqMpl} />
          </div>
        ) : (
          <div className="wide exam-parts">
            <strong>Part X-ray &amp; Anatomy (คะแนนเต็ม และ MPL ตามชั้นปี)</strong>
            {parts.map((part, index) => (
              <div key={index} className="exam-part-row exam-part-row-mpl">
                <input aria-label={`Part ${index + 1}`} value={part.name} maxLength="120" placeholder="เช่น Upper GI, Breast" onChange={(event) => changeParts((current) => current.map((item, position) => position === index ? { ...item, name: event.target.value } : item))} />
                <input aria-label={`คะแนนเต็ม Part ${index + 1}`} type="number" inputMode="decimal" min="0.01" step="0.01" placeholder="คะแนนเต็ม" value={part.maxScore} onChange={(event) => changeParts((current) => current.map((item, position) => position === index ? { ...item, maxScore: event.target.value } : item))} />
                <MplInputs values={part.mpl} maxScore={part.maxScore} label={part.name || `Part ${index + 1}`} onChange={(mpl) => changeParts((current) => current.map((item, position) => position === index ? { ...item, mpl } : item))} />
                {parts.length > 1 && <button type="button" className="text-button" onClick={() => changeParts((current) => current.filter((_, position) => position !== index))}>ลบ</button>}
              </div>
            ))}
            <button type="button" className="secondary-button" onClick={() => changeParts((current) => [...current, blankPart()])}>เพิ่ม part</button>
          </div>
        )}
        <fieldset className="wide exam-participants">
          <legend>Resident ที่เข้าสอบ</legend>
          <div className="button-row">
            <button type="button" className="secondary-button" onClick={() => setParticipantIds(residentIds)}>เลือกทั้งหมด</button>
            <button type="button" className="secondary-button" onClick={() => setParticipantIds([])}>ยกเลิกทั้งหมด</button>
          </div>
          <div className="exam-participant-list">
            {residents.map((resident) => (
              <label key={resident.id} className="exam-participant-option">
                <input type="checkbox" checked={participantIds.includes(resident.id)} onChange={() => toggleParticipant(resident.id)} />
                <span>{resident.name} · PGY {resident.pgy}</span>
              </label>
            ))}
          </div>
        </fieldset>
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
      <button className="primary-button" disabled={busy}>{busy ? "กำลังสร้าง…" : "สร้าง Draft"}</button>
    </form>
  );
}

function ExamEditor({ event, onRefresh, onDeleted }) {
  const expectedCells = useMemo(
    () =>
      event.participants.flatMap((participant) =>
        event.type === "mcq"
          ? [{ resident: participant, part: null }]
          : event.parts.map((part) => ({ resident: participant, part })),
      ),
    [event],
  );
  const [cells, setCells] = useState({});
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  useEffect(() => {
    const initial = {};
    expectedCells.forEach(({ resident, part }) => {
      const current = event.results.get(resultKey(resident.id, part?.id));
      initial[resultKey(resident.id, part?.id)] = {
        score: current?.score ?? "",
        outcome: current?.outcome ?? "",
      };
    });
    setCells(initial);
    setError("");
    setMessage("");
  }, [event.id, event.status]);
  const setCell = (key, changes) =>
    setCells((current) => ({ ...current, [key]: { ...current[key], ...changes } }));
  const payload = (requireComplete) => {
    const records = [];
    for (const { resident, part } of expectedCells) {
      const value = cells[resultKey(resident.id, part?.id)] || {};
      const hasScore = event.type !== "mcq" || value.score !== "";
      const hasOutcome = Boolean(value.outcome);
      if (!hasScore && !hasOutcome) {
        if (requireComplete) throw new Error("กรุณากรอกผลให้ครบทุก Resident ก่อนเผยแพร่");
        continue;
      }
      if (!hasScore || !hasOutcome)
        throw new Error("กรุณากรอกคะแนนและผลให้ครบในรายการที่เริ่มกรอกแล้ว");
      if (event.type === "mcq") {
        const scoreError = examScoreError(value.score, event.maxScore);
        if (scoreError) throw new Error(`คะแนนของ ${resident.name || "Resident"}: ${scoreError}`);
      }
      records.push({
        residentId: resident.id,
        partId: part?.id || null,
        score: event.type === "mcq" ? String(value.score) : null,
        outcome: value.outcome,
      });
    }
    return records;
  };
  async function save() {
    setBusy("save");
    setError("");
    setMessage("");
    try {
      await saveResidentExamResults(event.id, payload(false));
      await onRefresh();
      setMessage("บันทึก Draft แล้ว");
    } catch (nextError) {
      setError(nextError.message || "บันทึกผลสอบไม่สำเร็จ");
    } finally {
      setBusy("");
    }
  }
  async function publish() {
    setBusy("publish");
    setError("");
    setMessage("");
    try {
      await saveResidentExamResults(event.id, payload(true));
      await setResidentExamPublication(event.id, true);
      await onRefresh();
      setMessage("เผยแพร่ผลสอบแล้ว");
    } catch (nextError) {
      setError(nextError.message || "เผยแพร่ผลสอบไม่สำเร็จ");
    } finally {
      setBusy("");
    }
  }
  async function returnToDraft() {
    if (!window.confirm("นำผลสอบกลับเป็น Draft เพื่อแก้ไข? Resident และ Staff จะไม่เห็นผลจนเผยแพร่อีกครั้ง")) return;
    setBusy("draft");
    setError("");
    setMessage("");
    try {
      await setResidentExamPublication(event.id, false);
      await onRefresh();
      setMessage("นำผลสอบกลับเป็น Draft แล้ว");
    } catch (nextError) {
      setError(nextError.message || "ไม่สามารถนำกลับ Draft ได้");
    } finally {
      setBusy("");
    }
  }
  async function removeDraft() {
    if (!window.confirm(`ลบ Draft "${event.title}" วันที่ ${thaiDate(event.date)} (${event.participants.length} คน)? ผลที่กรอกไว้จะหายถาวร`)) return;
    setBusy("delete");
    setError("");
    setMessage("");
    try {
      await deleteResidentExamDraft(event.id);
      await onDeleted?.({ title: event.title });
    } catch (nextError) {
      setError(nextError.message || "ลบ Draft ไม่สำเร็จ");
      setBusy("");
    }
  }
  const disabled = event.status !== "draft" || Boolean(busy);
  const unsaved = expectedCells.some(({ resident, part }) => {
    const key = resultKey(resident.id, part?.id);
    const saved = event.results.get(key);
    const typed = cells[key];
    if (!typed) return false;
    return (event.type === "mcq" && scoresDiffer(typed.score, saved?.score)) || (typed.outcome || "") !== (saved?.outcome || "");
  });
  return (
    <section className="resident-panel exam-editor">
      <div className="section-heading">
        <h2>{event.title}</h2>
        <p>{eventTypeLabel(event.type)} · {thaiDate(event.date)} · <span className={`status-chip ${event.status}`}>{event.status === "published" ? "เผยแพร่แล้ว" : "Draft"}</span></p>
      </div>
      <div className="resident-table-wrap">
        <table className="exam-editor-table">
          <thead>
            <tr>
              <th>Resident</th><th>PGY</th>
              {event.type === "mcq" ? <><th>คะแนน / {event.maxScore}</th><th>ผล</th></> : event.parts.map((part) => <th key={part.id}>{part.name}</th>)}
            </tr>
          </thead>
          <tbody>
            {event.participants.map((participant) => (
              <tr key={participant.id}>
                <td>{participant.name}</td><td>PGY {participant.pgy}</td>
                {event.type === "mcq" ? (() => {
                  const key = resultKey(participant.id, null);
                  const value = cells[key] || {};
                  return <><td><input aria-label={`คะแนน ${participant.name}`} type="number" inputMode="decimal" min="0" max={event.maxScore} step="0.01" value={value.score} disabled={disabled} onChange={(event) => setCell(key, { score: event.target.value })} /></td><td><select aria-label={`ผล ${participant.name}`} value={value.outcome} disabled={disabled} onChange={(event) => setCell(key, { outcome: event.target.value })}><option value="">เลือกผล</option><option value="pass">ผ่าน</option><option value="remediation">ต้องซ่อม</option></select></td></>;
                })() : event.parts.map((part) => {
                  const key = resultKey(participant.id, part.id);
                  const value = cells[key] || {};
                  return <td key={part.id}><select aria-label={`ผล ${part.name} ของ ${participant.name}`} value={value.outcome} disabled={disabled} onChange={(event) => setCell(key, { outcome: event.target.value })}><option value="">เลือกผล</option><option value="pass">ผ่าน</option><option value="remediation">ต้องซ่อม</option></select></td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
      {message && <p className="form-success" role="status">{message}</p>}
      <div className="button-row">
        {event.status === "draft" ? <><button type="button" className="secondary-button" disabled={Boolean(busy)} onClick={save}>{busy === "save" ? "กำลังบันทึก…" : "บันทึก Draft"}</button><button type="button" className="primary-button" disabled={Boolean(busy)} onClick={publish}>{busy === "publish" ? "กำลังเผยแพร่…" : "เผยแพร่ผลสอบ"}</button></> : <button type="button" className="secondary-button" disabled={Boolean(busy)} onClick={returnToDraft}>{busy === "draft" ? "กำลังดำเนินการ…" : "นำกลับ Draft เพื่อแก้ไข"}</button>}
        <ExamExportButton event={event} disabled={Boolean(busy) || unsaved} hint={unsaved ? "มีข้อมูลที่ยังไม่บันทึก กดบันทึก Draft ก่อนส่งออก Excel" : ""} />
        {event.status === "draft" && <button type="button" className="danger-button" disabled={Boolean(busy)} onClick={removeDraft}>{busy === "delete" ? "กำลังลบ…" : "ลบ Draft นี้"}</button>}
      </div>
    </section>
  );
}

function ExamResults({ events, user }) {
  const [pgy, setPgy] = useState("");
  const [residentId, setResidentId] = useState("");
  const [outcomeFilter, setOutcomeFilter] = useState("");
  const residents = useMemo(() => residentChoices(events), [events]);
  const visibleEvents = events.map((event) => ({
    ...event,
    participants: event.participants.filter((participant) =>
      (!pgy || Number(participant.pgy) === Number(pgy))
      && (!residentId || participant.id === residentId)
      && (!outcomeFilter || participantOutcome(event, participant) === outcomeFilter),
    ),
  })).filter((event) => event.participants.length);
  return <>
    {user.role === "staff" && <section className="resident-panel exam-filters"><h2>ตัวกรองผลสอบ</h2><div className="round-filter-grid"><label>ชั้นปี (PGY)<select value={pgy} onChange={(event) => setPgy(event.target.value)}><option value="">ทุกชั้นปี</option>{[1, 2, 3, 4].map((year) => <option key={year} value={year}>PGY {year}</option>)}</select></label><label>Resident<select value={residentId} onChange={(event) => setResidentId(event.target.value)}><option value="">Resident ทุกคน</option>{residents.filter((resident) => !pgy || Number(resident.pgy) === Number(pgy)).map((resident) => <option key={resident.id} value={resident.id}>{resident.name} · PGY {resident.pgy}</option>)}</select></label><label>ผล<select value={outcomeFilter} onChange={(event) => setOutcomeFilter(event.target.value)}><option value="">ทั้งหมด</option><option value="pass">ผ่านทุก part</option><option value="fail">ไม่ผ่านอย่างน้อย 1 part</option></select></label></div></section>}
    {visibleEvents.map((event) => <section className="resident-panel exam-published-result" key={event.id}><div className="section-heading"><h2>{event.title}</h2><p>{eventTypeLabel(event.type)} · {thaiDate(event.date)}</p></div><EventResultTable event={event} /></section>)}
    {!visibleEvents.length && <section className="resident-panel empty"><h2>ยังไม่มีผลสอบที่เผยแพร่</h2><p>ผลสอบจะแสดงเมื่อ Admin เผยแพร่ครบทั้งชุดแล้ว</p></section>}
  </>;
}

export function LegacyResidentExams({ workspace, onRefresh }) {
  const events = useMemo(() => groupExamRecords(workspace.examRecords), [workspace.examRecords]);
  const [selectedId, setSelectedId] = useState("");
  const [view, setView] = useState("exams");
  const [notice, setNotice] = useState("");
  const [standards, setStandards] = useState([]);
  const [standardsError, setStandardsError] = useState("");
  const admin = workspace.user.role === "admin";
  const residents = useMemo(() => workspace.profiles.filter((profile) => profile.pgy), [workspace.profiles]);
  const selected = events.find((event) => event.id === selectedId) || events[0];
  useEffect(() => {
    if (!admin) return undefined;
    let alive = true;
    listExamStandards()
      .then((list) => alive && setStandards(list))
      .catch((nextError) => alive && setStandardsError(nextError.message || "โหลดเกณฑ์ MPL ไม่สำเร็จ"));
    return () => { alive = false; };
  }, [admin]);
  const afterDelete = async (deleted) => { setSelectedId(""); setNotice(`ลบ Draft "${deleted.title}" แล้ว`); await onRefresh(); };
  if (!admin) return <ExamResults events={events} user={workspace.user} />;
  return <div className="exam-layout">
    <div className="button-row exam-view-switch" role="tablist">
      <button type="button" role="tab" aria-selected={view === "exams"} className={view === "exams" ? "primary-button" : "secondary-button"} onClick={() => setView("exams")}>รายการสอบ</button>
      <button type="button" role="tab" aria-selected={view === "standards"} className={view === "standards" ? "primary-button" : "secondary-button"} onClick={() => setView("standards")}>เกณฑ์ MPL</button>
    </div>
    {standardsError && <p className="form-error" role="alert">{standardsError}</p>}
    {view === "standards" ? <ExamStandards standards={standards} onSaved={setStandards} /> : <>
      <NewExamForm residents={residents} standards={standards} onCreated={async (eventId) => { setNotice(""); setSelectedId(eventId); await onRefresh(); }} />
      <section className="resident-panel exam-event-picker"><h2>รายการสอบ</h2><label>เลือกข้อสอบ<select value={selected?.id || ""} onChange={(event) => { setNotice(""); setSelectedId(event.target.value); }}>{events.map((event) => <option key={event.id} value={event.id}>{thaiDate(event.date)} · {event.title} · {event.participants.length} คน · {event.status === "published" ? "เผยแพร่แล้ว" : "Draft"}</option>)}</select></label>{!events.length && <p className="muted-empty">ยังไม่มีรายการสอบ</p>}</section>
      {notice && <p className="form-success" role="status">{notice}</p>}
      {selected && (selected.scoringMode === "mpl" ? <ExamScoreEditor key={selected.id} event={selected} onRefresh={onRefresh} onDeleted={afterDelete} scoreError={examScoreError} /> : <ExamEditor key={selected.id} event={selected} onRefresh={onRefresh} onDeleted={afterDelete} />)}
    </>}
  </div>;
}

export default function ResidentExams({ workspace, onRefresh }) {
  const [mode, setMode] = useState("managed");
  return <div className="exam-layout"><div className="button-row" role="tablist" aria-label="ระบบผลสอบ">
    <button type="button" role="tab" aria-selected={mode === "managed"} className={mode === "managed" ? "primary-button" : "secondary-button"} onClick={() => setMode("managed")}>{workspace.user.role === "admin" ? "X-ray & Anatomy · นำเข้า Excel" : "ผล X-ray & Anatomy"}</button>
    <button type="button" role="tab" aria-selected={mode === "legacy"} className={mode === "legacy" ? "primary-button" : "secondary-button"} onClick={() => setMode("legacy")}>MCQ / รายการสอบเดิม</button>
  </div>{mode === "managed" ? <ManagedExams key={workspace.user.id} user={workspace.user} /> : <LegacyResidentExams workspace={workspace} onRefresh={onRefresh} />}</div>;
}
