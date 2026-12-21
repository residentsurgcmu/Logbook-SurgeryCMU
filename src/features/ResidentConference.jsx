import FridayExport from "./FridayExport";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { caseErrorMessage, caseAgeLabel, caseSexLabel, caseUnitLabel, CASE_TYPES, CASE_UNITS, conferenceWeek, conferenceWeekForCase, conferenceWindow } from "../residentCases";
import { bangkokIsoDate, shiftIsoDate } from "../roundSchedule";
import { loadAdmissionCases, loadCaseMedia, loadCasePeople, loadCasesByIds, loadConferenceSession, resetConferenceAgenda, saveConferenceAgenda } from "../residentCasesApi";
import { exportWeekDeck } from "../casePptxExport";
import { agendaCandidates, buildAgenda, canManageConference, conferenceRangeProblem, includedRows, moveId, moveToIndex } from "../conferenceAgenda";
import ConferenceProjector from "./ConferenceProjector";
import ConferenceToolbar from "./ConferenceToolbar";
import FridayDiscussionSession from "./FridayDiscussionSession";
import { ConferenceDesk, ProjectedCaseDetail, ProjectedCasePhotos } from "./ConferenceDesk";
import "./conferenceDesk.css";
import CasePhoto from "./CasePhoto";
import ConferenceDateFilter from "../components/ConferenceDateFilter";
import { includesConferenceDay } from "../conferenceDisplayDates";
import { DownloadIcon, PhotoIcon } from "../components/Icons";
import { CaseModal, CaseNotes, CaseTreatmentSummary, CaseTypeChip, CaseTypeDot, CaseTypeLegend, personName, thaiDate } from "./CaseParts";

function ConferenceCaseIndicators({ row, onOpenDeck }) {
  const count = row.media_count;
  return <div className="case-table-indicators">
    <CaseTypeDot type={row.treatment_type} />
    {count > 0 && <button type="button" className="secondary-button case-photo-deck"
      title={`เปิด Deck · ${count} รูป`} aria-label={`เปิด Deck เคส ${row.case_code} · ${count} รูป`} onClick={onOpenDeck}>
      <PhotoIcon size={17} />
    </button>}
  </div>;
}

// One Friday conference. The agenda = cases admitted in the date range (automatic) minus the cases an organiser
// left out, plus older cases they added, in the order they chose. The organiser's changes are saved per meeting
// date, so everyone sees the same list. Table = the list; Deck = present one case at a time.
export default function ResidentConference({ user, initialCase = null }) {
  const [returnRoom] = useState(() => {
    const params=new URLSearchParams(location.search);
    return params.has("fridayControl") && /^\d{4}-\d{2}-\d{2}$/.test(params.get("fridayDate"))
      ? {id:params.get("fridayControl"),day:params.get("fridayDate")} : null;
  });
  const [discussion,setDiscussion]=useState(returnRoom ? {kind:"resume",id:returnRoom.id} : null);
  const [task, setTask] = useState(initialCase ? "prepare" : "present");
  const [weekStart, setWeekStart] = useState(
    // An admission on or after Friday is presented at the following Friday conference; with
    // no case selected, open the week that contains (or just ended before) today.
    () => (initialCase ? conferenceWeekForCase(initialCase.admit_date) : conferenceWeek(returnRoom?.day || bangkokIsoDate())).start,
  );
  const [session, setSession] = useState(null);          // saved agenda for this meeting date, or null (= automatic)
  const [cases, setCases] = useState(null);              // cases for the range + the added older ones
  const [people, setPeople] = useState([]);
  const [requestedView, setView] = useState(initialCase ? "deck" : "table");
  const [projectorSize, setProjectorSize] = useState(5);
  const [splitAvailable, setSplitAvailable] = useState(false);
  const [splitSelected, setSplitSelected] = useState(false);
  const panel = useRef(null);
  const deckPane = useRef(null);
  const view = requestedView === "split" && !splitAvailable ? (splitSelected ? "deck" : "table") : requestedView;
  const split = view === "split";
  const showDeck = view === "deck" || (split && splitSelected);
  const presenting = ["projector", "projectorDeck", "projectorPhoto"].includes(view);
  const [compactDesk, setCompactDesk] = useState(() => window.matchMedia("(max-width:750px)").matches);
  useEffect(() => {
    const query = window.matchMedia("(max-width:750px)");
    const update = () => setCompactDesk(query.matches);
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  const needsDeckMedia = showDeck || view === "projectorDeck" || view === "projectorPhoto";
  useEffect(() => {
    if (typeof ResizeObserver !== "function") return;
    const host = panel.current.closest(".conference-main") || panel.current;
    const tallEnough = window.matchMedia("(min-height: 620px)");
    let width = 0;
    const update = () => setSplitAvailable(width >= 1284 && tallEnough.matches);
    const observer = new ResizeObserver(([entry]) => { width = entry.contentRect.width; update(); });
    observer.observe(host);
    tallEnough.addEventListener("change", update);
    return () => {
      observer.disconnect();
      tallEnough.removeEventListener("change", update);
    };
  }, []);
  const [typeFilter, setTypeFilter] = useState("all");
  const [unitFilter, setUnitFilter] = useState("all");
  const [photoFilter, setPhotoFilter] = useState("all");
  const [dateFilter, setDateFilter] = useState({ start: "", end: "" });
  const [index, setIndex] = useState(0);
  const [mediaResult, setMedia] = useState(null);
  const [mediaVersion, setMediaVersion] = useState(0);
  const [photo, setPhoto] = useState(0);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [exporting, setExporting] = useState(false);
  const [editing, setEditing] = useState(false);
  const pendingId = useRef(initialCase?.id || null);
  const seq = useRef(0);
  const mediaSeq = useRef(0);

  const week = useMemo(() => conferenceWeek(weekStart), [weekStart]);
  const meetingDate = week.end;
  const defaultRange = useMemo(() => conferenceWindow(week.start), [week.start]);
  const range = session ? { from: session.range_from, to: session.range_to } : defaultRange;
  const canManage = canManageConference(user);

  useEffect(() => { loadCasePeople().then(setPeople).catch((nextError) => setError(caseErrorMessage(nextError))); }, []);

  const load = useCallback(async () => {
    const mine = ++seq.current;
    setCases(null);
    setError("");
    try {
      const saved = await loadConferenceSession(meetingDate);
      const from = saved?.range_from || defaultRange.from;
      const to = saved?.range_to || defaultRange.to;
      const [inRange, extra] = await Promise.all([
        loadAdmissionCases({ from, to }),
        saved?.added_case_ids?.length ? loadCasesByIds(saved.added_case_ids) : Promise.resolve([]),
      ]);
      if (mine !== seq.current) return;
      const byId = new Map([...inRange, ...extra].map((row) => [row.id, row]));
      setSession(saved);
      setCases([...byId.values()]);
    } catch (nextError) {
      if (mine === seq.current) setError(caseErrorMessage(nextError));
    }
  }, [meetingDate, defaultRange.from, defaultRange.to]);
  useEffect(() => { load(); }, [load]);

  const agenda = useMemo(
    () => buildAgenda({ cases: cases || [], from: range.from, to: range.to, excluded: session?.excluded_case_ids || [], added: session?.added_case_ids || [], order: session?.case_order || [] }),
    [cases, range.from, range.to, session],
  );
  const included = useMemo(() => includedRows(agenda), [agenda]);
  const shown = useMemo(() => included.filter((row) =>
    (typeFilter === "all" || (typeFilter === "unset" ? !row.treatment_type : row.treatment_type === typeFilter)) &&
    (unitFilter === "all" || row.unit_name === unitFilter) &&
    (photoFilter === "all" || (row.media_count > 0) === (photoFilter === "with")) &&
    includesConferenceDay(dateFilter, row.admit_date)), [included, typeFilter, unitFilter, dateFilter, photoFilter]);
  const addedIds = useMemo(() => new Set(agenda.filter((item) => item.source === "added").map((item) => item.row.id)), [agenda]);

  function changeWeek(start) {
    if (start === weekStart) return;
    setWeekStart(start);
    setDateFilter({ start: "", end: "" });
    resetSelection();
  }

  // A case chosen from "New admissions" opens in Deck at that case.
  useEffect(() => {
    if (!cases || !pendingId.current) return;
    const wanted = shown.findIndex((row) => row.id === pendingId.current);
    const missing = wanted < 0;
    pendingId.current = null;
    if (wanted >= 0) setIndex(wanted);
    else if (missing) setError("ไม่พบเคสที่เลือกในรายการประชุมสัปดาห์นี้ (อาจถูกยกเว้น ถูกลบ หรือถูกย้ายไปแล้ว)");
  }, [cases, shown]);

  const current = shown[Math.min(index, Math.max(shown.length - 1, 0))] || null;
  useEffect(() => {
    if (split && deckPane.current) deckPane.current.scrollTop = 0;
  }, [split, current?.id]);
  const preview = compactDesk && task === "present" && !presenting && !discussion && current?.media_count > 0;
  const needsMedia = needsDeckMedia || preview;
  const currentMedia = mediaResult?.caseId === current?.id ? mediaResult : null;
  const media = currentMedia?.rows || [];
  const reloadMedia = () => { setMedia(null); setMediaVersion(n => n + 1); };
  useEffect(() => {
    const mine = ++mediaSeq.current;

    if (!current || !needsMedia) return;
    loadCaseMedia(current.id)
      .then((rows) => { if (mine === mediaSeq.current) setMedia({ caseId: current.id, rows }); })
      .catch((nextError) => {
        if (mine === mediaSeq.current) setMedia({ caseId: current.id, rows: [], error: caseErrorMessage(nextError) });
      });
    return () => { ++mediaSeq.current; };
  }, [current?.id, needsMedia, mediaVersion]);
  useEffect(() => { setPhoto(0); }, [current?.id, needsMedia]);

  function resetSelection() {
    setIndex(0);
    setSplitSelected(false);
  }

  function openDeck(position) {
    setIndex(position);
    if (split) setSplitSelected(true);
    else setView("deck");
  }

  function openSplit() {
    setSplitSelected(view === "deck" ? Boolean(current) : splitSelected);
    setView("split");
  }

  const filtersActive = typeFilter !== "all" || unitFilter !== "all" || photoFilter !== "all" || Boolean(dateFilter.start || dateFilter.end);
  async function exportWeek(rows, filtered = false) {
    if (exporting || !rows.length) return;
    setExporting(true);
    setError("");
    setNotice("");
    try {
      const week = filtered && dateFilter.start
        ? { start: dateFilter.start, end: dateFilter.end || dateFilter.start }
        : { start: range.from, end: range.to };
      const missing = await exportWeekDeck({ ...week, filtered }, rows, people);
      if (missing) setError(`ดาวน์โหลด PowerPoint แล้ว แต่ใส่ภาพไม่ได้ ${missing} ภาพ`);
    } catch (nextError) {
      setError(caseErrorMessage(nextError));
    } finally {
      setExporting(false);
    }
  }

  const label = `ประชุมวันศุกร์ที่ ${thaiDate(meetingDate)}`;
  const prepare = task === "prepare";
  function projectCase(position) {
    setIndex(position);
    setView("projectorDeck");
  }
  function switchTask(next) {
    if (next === task) return;
    setTask(next);
    setView("table");
  }
  const changed = session && (session.excluded_case_ids.length || session.added_case_ids.length || session.case_order.length);
  const deck = cases && showDeck && current && (
    <section ref={deckPane} className="conf-deck-pane" aria-label="Deck" tabIndex={split ? 0 : undefined}>
      <div className="case-weekbar">
        <select aria-label="เลือกเคส" value={Math.min(index, shown.length - 1)} onChange={(event) => setIndex(Number(event.target.value))}>
          {shown.map((row, position) => <option key={row.id} value={position}>{row.case_code} · {row.diagnosis}</option>)}
        </select>
        <button type="button" className="secondary-button" disabled={index === 0} onClick={() => setIndex(index - 1)}>ก่อนหน้า</button>
        <strong>{Math.min(index, shown.length - 1) + 1} / {shown.length}</strong>
        <button type="button" className="secondary-button" disabled={index >= shown.length - 1} onClick={() => setIndex(index + 1)}>ถัดไป</button>
      </div>
      <div className="case-split">
        <div>
          <p><span className="case-count">{current.case_code}</span> <span className="case-count">{caseUnitLabel(current.unit_name)}</span> <CaseTypeChip type={current.treatment_type} /></p>
          <h2>{current.diagnosis}</h2>
          <p className="case-muted">{caseSexLabel(current.sex)} {caseAgeLabel(current.age_years)} · รับไว้ {thaiDate(current.admit_date)} · Owner: {personName(people, current.owner_id)}</p>
          <div className="case-field"><small>Management</small>{current.management || "ยังไม่ระบุ"}</div>
          <div className="case-field"><small>Operation</small>{current.operation || "ยังไม่ระบุ"}</div>
        </div>
        <div>
          <div className="case-present-image">
            {media[photo] ? <CasePhoto key={current.id} src={media[photo].url}
              label={media[photo].caption || `ภาพที่ ${photo + 1}`} photos={media} startIndex={photo}
              onRefresh={reloadMedia} /> : currentMedia?.error
              ? <button type="button" className="secondary-button" onClick={reloadMedia}>โหลดรูปล่าสุด</button>
              : <span>{currentMedia ? "ยังไม่มีภาพแนบ" : "กำลังโหลดภาพ…"}</span>}
          </div>
          <div className="button-row">
            {media.map((item, position) => <button key={item.id} type="button" className={position === photo ? "primary-button" : "secondary-button"} onClick={() => setPhoto(position)}>ภาพ {position + 1}</button>)}
          </div>
        </div>
      </div>
      <CaseNotes key={`${current.id}|${meetingDate}`} caseId={current.id} user={user} people={people} meetingDate={meetingDate} />
    </section>
  );
  return (
    <section ref={panel} className={`resident-panel case-present conference-control${split ? " case-present--split" : ""}`}>
      <ConferenceToolbar label={label} detail={cases ? `${shown.length} เคส${filtersActive ? ` จาก ${included.length} เคส` : ""}` : "กำลังโหลดรายการ"}
        disabled={!shown.length} onPresent={() => setDiscussion({kind:"table"})} />
      <div className="conf-task-switch" role="group" aria-label="งานประชุม">
        <button type="button" aria-pressed={task === "present"} onClick={() => switchTask("present")}>คุมการนำเสนอ</button>
        <button type="button" aria-pressed={task === "prepare"} onClick={() => switchTask("prepare")}>เตรียมรายการ</button>
      </div>
      {prepare && <div className="conf-prep-tools">
        <FridayExport key={user.id+":"+user.role+":"+meetingDate} user={user} day={meetingDate} range={defaultRange} rows={cases ? included : null} filtered={filtersActive} onReload={load} />
      <div className="case-weekbar">
        <div className="case-week-navigation">
        <button type="button" className="secondary-button" onClick={() => changeWeek(shiftIsoDate(weekStart, -7))}>สัปดาห์ก่อน</button>
        <button type="button" className="secondary-button" onClick={() => changeWeek(shiftIsoDate(weekStart, 7))}>สัปดาห์ถัดไป</button>
        <button type="button" className="link-button" onClick={() => changeWeek(conferenceWeek(bangkokIsoDate()).start)}>สัปดาห์นี้</button>
        </div><div className="case-week-actions">
        {canManage && <button type="button" className="secondary-button" disabled={!cases} onClick={() => setEditing(true)}>จัดรายการประชุม</button>}
        <button type="button" className="secondary-button" onClick={()=>setDiscussion({kind:"settings"})}>รอบประชุมและ Moderator</button>
        <button type="button" className="secondary-button" disabled={!shown.length} onClick={()=>setView("projector")}>นำเสนอตารางพร้อมแผน</button>
        <button type="button" className="secondary-button conf-export" disabled={exporting || !included.length} onClick={() => exportWeek(included)}><DownloadIcon size={16} /> ส่งออก PowerPoint ทั้งวาระ ({included.length} เคส)</button>
        {filtersActive && <button type="button" className="secondary-button" disabled={exporting || !shown.length}
          onClick={() => exportWeek(shown, true)}>ส่งออกเฉพาะที่แสดง ({shown.length} เคส)</button>}
        {exporting && <span role="status">กำลังสร้างไฟล์ PowerPoint…</span>}
        </div>
      </div>
      <small className="case-muted">
        รวมเคสที่รับตั้งแต่ {thaiDate(range.from)} ถึง {thaiDate(range.to)}
        {session ? (changed ? ` · จัดรายการแล้ว (ยกเว้น ${session.excluded_case_ids.length} · เพิ่มเคสเก่า ${session.added_case_ids.length})` : " · ช่วงวันที่ที่บันทึกไว้") : " · รายการอัตโนมัติ"}
      </small></div>}
      {error && <p className="form-error" role="alert">{error}</p>}
      {notice && <p className="form-success" role="status">{notice}</p>}
      {!cases && !error && <p className="case-muted">กำลังโหลดเคส…</p>}

      {cases && (
        <>
          {prepare && <div className="conf-controls">
            <div className="case-view-switch" role="group" aria-label="รูปแบบการแสดงรายการประชุม">
              <button type="button" className={view === "table" ? "active" : ""} aria-pressed={view === "table"} onClick={() => setView("table")}>Table</button>
              <button type="button" className={view === "deck" ? "active" : ""} aria-pressed={view === "deck"} onClick={() => setView("deck")}>Deck</button>
              {splitAvailable && <button type="button" className={split ? "active" : ""} aria-pressed={split} onClick={openSplit}>Table + Deck</button>}
            </div>
            <label>Type<select value={typeFilter} onChange={(event) => { setTypeFilter(event.target.value); resetSelection(); }}><option value="all">ทุก Type</option>{CASE_TYPES.map(([value, name]) => <option key={value} value={value}>{name}</option>)}<option value="unset">ยังไม่ระบุ</option></select></label>
            <label>หน่วย<select value={unitFilter} onChange={(event) => { setUnitFilter(event.target.value); resetSelection(); }}><option value="all">ทุกหน่วย</option>{CASE_UNITS.map((name) => <option key={name} value={name}>{caseUnitLabel(name)}</option>)}</select></label>
            <label>ภาพแนบ<select value={photoFilter} onChange={(event) => { setPhotoFilter(event.target.value); resetSelection(); }}>
              <option value="all">ทุกเคส</option><option value="with">มีภาพแนบ</option><option value="without">ไม่มีภาพแนบ</option>
            </select></label>
            <ConferenceDateFilter key={weekStart} value={dateFilter} initialDate={range.from}
              onChange={(value) => { setDateFilter(value); resetSelection(); }} />
          </div>}
          {included.length === 0 && <p className="case-muted">ไม่มีเคสในรายการประชุมสัปดาห์นี้{canManage && (prepare ? ' กด "จัดรายการประชุม" เพื่อเพิ่มเคส' : ' เปิด “เตรียมรายการ” เพื่อจัดเคส')}</p>}
          {included.length > 0 && shown.length === 0 && <p className="case-muted">ไม่มีเคสที่ตรงกับตัวกรอง</p>}
        </>
      )}

      {discussion && <FridayDiscussionSession key={meetingDate} day={meetingDate} start={discussion} rows={shown} people={people} user={user}
        onExit={caseId=>{const pos=shown.findIndex(row=>row.id===caseId);if(pos>=0)setIndex(pos);setDiscussion(null);}}/>}
      {presenting && <ConferenceProjector rows={shown} index={index} setIndex={setIndex}
        size={projectorSize} setSize={setProjectorSize} onExit={() => setView("table")}
        onDeck={projectCase} onBack={() => setView("projector")} showingDeck={view === "projectorDeck"}
        onPhoto={position => { setIndex(position); setView("projectorPhoto"); }}
        photoViewer={view === "projectorPhoto" && current && <ProjectedCasePhotos key={current.id}
          mediaState={currentMedia} onClose={() => setView("projector")} onRefresh={reloadMedia} />}>
        {view === "projectorDeck" && current && <>
          <ProjectedCaseDetail row={current} index={Math.min(index, shown.length - 1)} total={shown.length}
            media={media} mediaState={currentMedia} photo={photo} onSelectPhoto={setPhoto} onRefresh={reloadMedia} />
          <details key={current.id} className="conf-discussion"><summary>ข้ออภิปราย / Learning points</summary>
            <CaseNotes caseId={current.id} user={user} people={people} meetingDate={meetingDate} />
          </details>
        </>}
      </ConferenceProjector>}
      {!prepare && cases && shown.length > 0 && <ConferenceDesk rows={shown} index={Math.min(index, shown.length - 1)} onSelect={setIndex} onOpenDeck={pos=>setDiscussion({kind:"case",caseId:shown[pos].id})} preview={preview} mediaState={currentMedia} onRefresh={reloadMedia} />}
      {prepare && <div className={split ? "conf-workspace conf-workspace-split" : "conf-workspace"}>
        {cases && (view === "table" || split || presenting) && shown.length > 0 && (
          <section className="conf-agenda-pane" aria-label="ตารางประชุม">
            <CaseTypeLegend />
            <div className="resident-table-wrap conf-desktop-table" tabIndex={split ? 0 : undefined} aria-label={split ? "เลื่อนตารางเคส" : undefined}>
              <table className="case-table conf-table">
                <thead><tr><th>ลำดับ</th><th>เคส / วันที่รับ</th><th>Diagnosis</th>{!split && <><th>Management / Operation</th><th>หน่วย / Owner</th></>}<th>Type</th>{!split && <th />}</tr></thead>
                <tbody>
                  {shown.map((row, position) => (
                    <tr key={row.id} className={split && splitSelected && current?.id === row.id ? "conf-selected-row" : undefined}>
                      <td data-label="ลำดับ">{position + 1}</td>
                      <td data-label="เคส"><div className="case-cell"><strong>{row.case_code}</strong>{addedIds.has(row.id) && <span className="case-count">เพิ่มเอง</span>}<br /><small>{thaiDate(row.admit_date)}</small></div></td>
                      <td data-label="Diagnosis"><div className="case-cell">
                        {split ? <button type="button" className="link-button conf-select-case" aria-pressed={splitSelected && current?.id === row.id}
                          aria-label={`เลือกเคส ${row.case_code} · ${row.diagnosis}`} onClick={() => openDeck(position)}>{row.diagnosis}</button> : row.diagnosis}
                        <br /><small>{caseSexLabel(row.sex)} · {caseAgeLabel(row.age_years)}</small></div></td>
                      {!split && <>
                        <td data-label="Management / Operation"><CaseTreatmentSummary row={row} /></td>
                        <td data-label="หน่วย / Owner"><div className="case-cell">{caseUnitLabel(row.unit_name)}<br /><small>{personName(people, row.owner_id)}</small></div></td>
                      </>}
                      <td data-label="Type"><ConferenceCaseIndicators row={row} onOpenDeck={() => openDeck(position)} /></td>
                      {!split && <td><button type="button" className="secondary-button" onClick={() => openDeck(position)}>เปิด Deck</button></td>}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!split && <div className="resident-table-wrap conf-mobile-table">
              <table aria-label="รายการประชุมแบบย่อ">
                <thead><tr><th scope="col">ลำดับ</th><th scope="col">เคส / วันที่รับ</th></tr></thead>
                <tbody>
                  {shown.map((row, position) => (
                    <tr key={row.id}>
                      <td>{position + 1}</td>
                      <td>
                        <div className="conf-mobile-case">
                          <details>
                            <summary><span><strong>{row.case_code}</strong> · {thaiDate(row.admit_date)}
                              {addedIds.has(row.id) && <span className="case-count">เพิ่มเอง</span>}
                            </span></summary>
                            <div className="conf-mobile-details">
                              <dl>
                                <dt>Diagnosis</dt><dd>{row.diagnosis} · {caseSexLabel(row.sex)} · {caseAgeLabel(row.age_years)}</dd>
                                <dt>หน่วย / Owner</dt><dd>{caseUnitLabel(row.unit_name)} · {personName(people, row.owner_id)}</dd>
                                <dt>การรักษา</dt><dd><CaseTreatmentSummary row={row} /></dd>
                              </dl>
                              <button type="button" className="secondary-button" onClick={() => openDeck(position)}>เปิด Deck</button>
                            </div>
                          </details>
                          <ConferenceCaseIndicators row={row} onOpenDeck={() => openDeck(position)} />
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>}
          </section>
        )}

        {cases && split && shown.length > 0 && !splitSelected && <section className="conf-deck-pane conf-deck-empty" aria-label="Deck">
          <h2>Deck</h2><p>เลือกเคสจากตารางด้านซ้ายเพื่อดูรายละเอียด ภาพ และข้ออภิปราย</p>
        </section>}

        {deck}
      </div>}

      {editing && (
        <AgendaEditor
          meetingDate={meetingDate}
          session={session}
          defaultRange={defaultRange}
          people={people}
          onClose={() => setEditing(false)}
          onSaved={async (message) => { setEditing(false); setNotice(message); resetSelection(); await load(); }}
          onConflict={async (nextError) => { setEditing(false); await load(); setError(caseErrorMessage(nextError)); }}
        />
      )}
    </section>
  );
}

// "จัดรายการประชุม": works on a draft; nothing is saved until "บันทึกรายการ" (Cancel throws the draft away).
// The list is a stack of item boxes: drag the handle to reorder (mouse or finger), or use the arrow buttons / keyboard.
const HandleIcon = () => (
  <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false">
    <path d="M7 9l5-5 5 5M9.5 12h5M7 15l5 5 5-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);
const ADD_LIMIT = 50;

function AgendaEditor({ meetingDate, session, defaultRange, people, onClose, onSaved, onConflict }) {
  const [pool, setPool] = useState(null);                  // every case, so older ones can be picked
  const [loadError, setLoadError] = useState("");
  const [from, setFrom] = useState(session?.range_from || defaultRange.from);
  const [to, setTo] = useState(session?.range_to || defaultRange.to);
  const [excluded, setExcluded] = useState(session?.excluded_case_ids || []);
  const [added, setAdded] = useState(session?.added_case_ids || []);
  const [order, setOrder] = useState(session?.case_order || []);
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [drag, setDrag] = useState(null);                  // { id, dy, over } while a box is being dragged
  const listRef = useRef(null);
  const dragRef = useRef(null);

  useEffect(() => {
    loadAdmissionCases().then(setPool).catch((nextError) => setLoadError(caseErrorMessage(nextError)));
  }, []);
  const rangeProblem = conferenceRangeProblem(from, to);
  const candidates = useMemo(() => (pool && !rangeProblem ? agendaCandidates({ cases: pool, from, to }) : []), [pool, from, to, rangeProblem]);
  const draft = useMemo(
    () => (pool && !rangeProblem ? buildAgenda({ cases: pool, from, to, excluded, added, order }) : []),
    [pool, from, to, excluded, added, order, rangeProblem],
  );
  const listed = draft.filter((item) => !item.excluded);
  const listedIds = listed.map((item) => item.row.id);
  const excludedIds = draft.filter((item) => item.excluded).map((item) => item.row.id);
  const commitOrder = (ids) => setOrder([...ids, ...excludedIds]);

  // Cases that can still be put on the list: in-range ones that were taken off, and every older case.
  const addable = useMemo(() => candidates.filter((c) => (c.outside ? !added.includes(c.row.id) : excluded.includes(c.row.id))), [candidates, added, excluded]);
  const needle = search.trim().toLowerCase();
  const addableShown = addable.filter((c) => !needle || `${c.row.diagnosis} ${c.row.case_code}`.toLowerCase().includes(needle));
  const inRangeIds = useMemo(() => new Set(candidates.filter((c) => !c.outside).map((c) => c.row.id)), [candidates]);

  const takeOff = (row) => {
    if (busy) return;
    commitOrder(listedIds.filter((id) => id !== row.id));
    if (inRangeIds.has(row.id)) setExcluded((list) => (list.includes(row.id) ? list : [...list, row.id]));
    else setAdded((list) => list.filter((id) => id !== row.id));
  };
  const putOn = (row) => {
    if (busy) return;
    // goes to the end of the list
    setOrder([...listedIds, row.id, ...excludedIds.filter((id) => id !== row.id)]);
    if (inRangeIds.has(row.id)) setExcluded((list) => list.filter((id) => id !== row.id));
    else setAdded((list) => (list.includes(row.id) ? list : [...list, row.id]));
  };
  const step = (id, direction) => { if (!busy) commitOrder(moveId(listedIds, id, direction)); };

  // ---- dragging (pointer events: one code path for mouse, pen and finger; the handle has touch-action:none)
  function startDrag(event, id, index) {
    if (busy || (event.button != null && event.button !== 0)) return;
    const list = listRef.current;
    if (!list) return;
    const boxes = [...list.querySelectorAll("[data-box]")];
    const rects = boxes.map((box) => { const r = box.getBoundingClientRect(); return { top: r.top, height: r.height }; });
    dragRef.current = { id, index, startY: event.clientY, startScroll: list.scrollTop, rects, pointerId: event.pointerId, raf: 0, lastY: event.clientY };
    event.currentTarget.setPointerCapture?.(event.pointerId);
    setDrag({ id, dy: 0, over: index });
  }
  function overIndexFor(state, dy) {
    const { rects, index } = state;
    const center = rects[index].top + rects[index].height / 2 + dy;
    let best = index;
    let bestDistance = Infinity;
    rects.forEach((rect, position) => {
      const distance = Math.abs(rect.top + rect.height / 2 - center);
      if (distance < bestDistance) { best = position; bestDistance = distance; }
    });
    return best;
  }
  function updateDrag(clientY) {
    const state = dragRef.current;
    if (!state) return;
    state.lastY = clientY;
    const list = listRef.current;
    const dy = clientY - state.startY + (list ? list.scrollTop - state.startScroll : 0);
    setDrag({ id: state.id, dy, over: overIndexFor(state, dy) });
  }
  function autoScroll() {
    const state = dragRef.current;
    const list = listRef.current;
    if (!state || !list) return;
    const bounds = list.getBoundingClientRect();
    const edge = 44;
    let speed = 0;
    if (state.lastY < bounds.top + edge) speed = -Math.ceil((bounds.top + edge - state.lastY) / 6);
    else if (state.lastY > bounds.bottom - edge) speed = Math.ceil((state.lastY - (bounds.bottom - edge)) / 6);
    if (speed) { list.scrollTop += speed; updateDrag(state.lastY); }
    state.raf = requestAnimationFrame(autoScroll);
  }
  function moveDrag(event) {
    const state = dragRef.current;
    if (!state || event.pointerId !== state.pointerId) return;
    updateDrag(event.clientY);
    if (!state.raf) state.raf = requestAnimationFrame(autoScroll);
  }
  function endDrag(event, commit) {
    const state = dragRef.current;
    if (!state || (event && event.pointerId !== state.pointerId)) return;
    cancelAnimationFrame(state.raf);
    dragRef.current = null;
    const list = listRef.current;
    const dy = list ? event.clientY - state.startY + (list.scrollTop - state.startScroll) : 0;
    const over = overIndexFor(state, dy);
    setDrag(null);
    if (commit && over !== state.index) commitOrder(moveToIndex(listedIds, state.id, over));
  }
  useEffect(() => {
    // Escape while dragging cancels the drag instead of closing the dialog
    const onKey = (event) => {
      if (event.key === "Escape" && dragRef.current) {
        event.stopPropagation();
        cancelAnimationFrame(dragRef.current.raf);
        dragRef.current = null;
        setDrag(null);
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);
  useEffect(() => () => { if (dragRef.current) cancelAnimationFrame(dragRef.current.raf); }, []);

  function handleKey(event, id) {
    if (busy) return;
    if (event.key === "ArrowUp") { event.preventDefault(); step(id, -1); }
    else if (event.key === "ArrowDown") { event.preventDefault(); step(id, 1); }
  }
  const boxShift = (index) => {
    if (!drag) return undefined;
    const from = listedIds.indexOf(drag.id);
    if (index === from) return { transform: `translateY(${drag.dy}px)`, zIndex: 3, transition: "none" };
    const height = dragRef.current?.rects[from]?.height || 0;
    if (from < drag.over && index > from && index <= drag.over) return { transform: `translateY(${-height}px)` };
    if (from > drag.over && index < from && index >= drag.over) return { transform: `translateY(${height}px)` };
    return undefined;
  };

  async function save() {
    if (busy || rangeProblem) return;
    setBusy(true);
    setError("");
    try {
      await saveConferenceAgenda({
        meetingDate, from, to,
        excluded: excluded.filter((id) => inRangeIds.has(id)),
        added: added.filter((id) => !inRangeIds.has(id)),
        order: listedIds,
        expectedUpdatedAt: session?.updated_at || null,
      });
      await onSaved("บันทึกรายการประชุมแล้ว");
    } catch (nextError) {
      if (/CONFERENCE_CONFLICT/.test(String(nextError?.message || nextError))) await onConflict(nextError);
      else setError(caseErrorMessage(nextError));
    } finally {
      setBusy(false);
    }
  }
  async function reset() {
    if (busy || !session) return;
    if (!window.confirm("กลับไปใช้รายการอัตโนมัติ? (ลบเฉพาะที่จัดไว้ ไม่ลบเคสใด ๆ)")) return;
    setBusy(true);
    setError("");
    try {
      await resetConferenceAgenda(meetingDate, session.updated_at);
      await onSaved("กลับเป็นรายการอัตโนมัติแล้ว");
    } catch (nextError) {
      if (/CONFERENCE_CONFLICT/.test(String(nextError?.message || nextError))) await onConflict(nextError);
      else setError(caseErrorMessage(nextError));
    } finally {
      setBusy(false);
    }
  }

  return (
    <CaseModal title="จัดรายการประชุม" onClose={() => { if (!busy) onClose(); }}>
      <fieldset className="conf-fieldset" disabled={busy}>
      <p className="case-muted">ลากไอคอนด้านซ้ายของแต่ละกล่องเพื่อเรียงลำดับ (หรือใช้ปุ่มลูกศร) · กด "บันทึกรายการ" จึงจะมีผล และทุกคนจะเห็นรายการเดียวกัน</p>
      {loadError && <p className="form-error" role="alert">{loadError}</p>}
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="conf-range">
        <label>รับตั้งแต่<input type="date" value={from} max={to || undefined} onChange={(event) => setFrom(event.target.value)} /></label>
        <label>ถึงวันที่<input type="date" value={to} min={from || undefined} onChange={(event) => setTo(event.target.value)} /></label>
        {(from !== defaultRange.from || to !== defaultRange.to) && <button type="button" className="secondary-button" disabled={busy}
          onClick={() => { setFrom(defaultRange.from); setTo(defaultRange.to); }}>ใช้ช่วงศุกร์–พฤหัสบดี</button>}
      </div>
      {rangeProblem && <p className="form-error" role="alert">{rangeProblem}</p>}
      {!pool && !loadError && <p className="case-muted">กำลังโหลดเคส…</p>}
      {pool && !rangeProblem && (
        <>
          <h4>ในรายการประชุม ({listed.length} เคส)</h4>
          {listed.length === 0 && <p className="case-muted">ยังไม่มีเคสในรายการ เพิ่มเคสจากด้านล่าง</p>}
          <ol className="conf-boxes" ref={listRef} aria-label="เคสในรายการประชุม" data-dragging={drag ? "true" : undefined}>
            {listed.map((item, position) => (
              <li key={item.row.id} data-box data-id={item.row.id} className={`conf-box${drag?.id === item.row.id ? " dragging" : ""}`} style={boxShift(position)}>
                <button
                  type="button"
                  className="conf-handle"
                  aria-label={`ลากเพื่อเรียงลำดับ ${item.row.case_code} (หรือกดลูกศรขึ้น-ลงบนคีย์บอร์ด)`}
                  onPointerDown={(event) => startDrag(event, item.row.id, position)}
                  onPointerMove={moveDrag}
                  onPointerUp={(event) => endDrag(event, true)}
                  onPointerCancel={(event) => endDrag(event, false)}
                  onKeyDown={(event) => handleKey(event, item.row.id)}
                ><HandleIcon /></button>
                <span className="conf-box-no">{position + 1}</span>
                <div className="conf-box-main">
                  <strong>{item.row.diagnosis}</strong>
                  <small>{item.row.case_code} · {thaiDate(item.row.admit_date)} · {caseUnitLabel(item.row.unit_name)}{item.source === "added" ? " · เพิ่มเอง" : ""}</small>
                </div>
                <CaseTypeChip type={item.row.treatment_type} />
                <div className="conf-box-actions">
                  <button type="button" className="conf-step" disabled={position === 0} onClick={() => step(item.row.id, -1)} aria-label={`เลื่อน ${item.row.case_code} ขึ้น`}>▲</button>
                  <button type="button" className="conf-step" disabled={position === listed.length - 1} onClick={() => step(item.row.id, 1)} aria-label={`เลื่อน ${item.row.case_code} ลง`}>▼</button>
                  <button type="button" className="link-button" onClick={() => takeOff(item.row)} aria-label={`เอา ${item.row.case_code} ออกจากรายการ`}>เอาออก</button>
                </div>
              </li>
            ))}
          </ol>

          <h4>เพิ่มเคสอื่น ({addable.length})</h4>
          <label className="conf-search">ค้นหา<input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Diagnosis หรือรหัสเคส" /></label>
          <ul className="conf-addlist">
            {addableShown.slice(0, ADD_LIMIT).map((candidate) => (
              <li key={candidate.row.id}>
                <div>
                  <strong>{candidate.row.diagnosis}</strong>
                  <small>{candidate.row.case_code} · {thaiDate(candidate.row.admit_date)} · {caseUnitLabel(candidate.row.unit_name)} · {candidate.outside ? "นอกช่วงวัน" : "ถูกเอาออก"}</small>
                </div>
                <button type="button" className="secondary-button" onClick={() => putOn(candidate.row)} aria-label={`เพิ่ม ${candidate.row.case_code} เข้ารายการ`}>+ เพิ่ม</button>
              </li>
            ))}
            {addableShown.length === 0 && <li className="case-muted">{addable.length ? "ไม่พบเคสที่ตรงกับคำค้น" : "ไม่มีเคสอื่นให้เพิ่ม"}</li>}
            {addableShown.length > ADD_LIMIT && <li className="case-muted">แสดง {ADD_LIMIT} รายการแรก ใช้ช่องค้นหาเพื่อกรอง</li>}
          </ul>
        </>
      )}
      </fieldset>
      {busy && <p className="case-muted" role="status">กำลังบันทึก… กรุณารอสักครู่ ระหว่างนี้แก้ไขหรือปิดหน้าต่างไม่ได้</p>}
      <div className="button-row conf-editor-actions">
        {session && <button type="button" className="link-button" disabled={busy} onClick={reset}>กลับเป็นรายการอัตโนมัติ</button>}
        <button type="button" className="secondary-button" disabled={busy} onClick={onClose}>ยกเลิก</button>
        <button type="button" className="primary-button" disabled={busy || Boolean(rangeProblem) || !pool} onClick={save}>{busy ? "กำลังบันทึก…" : "บันทึกรายการ"}</button>
      </div>
    </CaseModal>
  );
}
