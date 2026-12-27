import Chan from "./Chan";
import MonthlyEvaluation from "./MonthlyEvaluation";
import { UpcomingCalendar } from "./ResidentCalendar";
import React, { useId, useMemo, useState } from "react";
import { buildMySpace, PBA_TARGET, PBA_YEAR_TARGET, STUCK_TEXT } from "../mySpace";
import { assessmentDisplayName, assessmentTopic } from "../mySpacePresentation";
import { SettingsIcon } from "../components/Icons";
import AssessmentTopicIcon from "../components/AssessmentTopicIcon";
import { academicYearStart, thaiDate } from "../residentAssessmentRules";
import RoundHistory, { RoundHistorySummary, useRoundHistory } from "./RoundHistory";
import { LegacyResidentExams } from "./ResidentExams";
import { PersonalExamTab } from "./ManagedExams";
import MySpaceXrayRadar from "./MySpaceXrayRadar";
import MySpaceLayoutSettings from "./MySpaceLayoutSettings";
import ResidentStudioCard from "./ResidentStudioCard";
import { MY_SPACE_CARD_LABELS, MY_SPACE_CARD_ORDER, loadMySpacePreferences, saveMySpacePreferences, withMySpaceCardSize } from "../mySpaceLayouts";

const Assistant = React.lazy(() => import("./residentBook/Assistant"));
const TABS = [["overview", "ภาพรวม"], ["book","Logbook"], ["monthly", "ผลรายเดือน", "รายเดือน"], ["assessment", "EPA / PBA", "EPA/PBA"], ["exams", "ผลสอบ"], ["attendance", "การประชุม", "ประชุม"]];
function MyExamResults({ workspace }) {
  const [legacy, setLegacy] = useState(false);
  return <>
    <div className="journey-links" role="group" aria-label="ประเภทผลสอบ">
      <button type="button" aria-pressed={!legacy} onClick={() => setLegacy(false)}>X-ray &amp; Anatomy</button>
      <button type="button" aria-pressed={legacy} onClick={() => setLegacy(true)}>MCQ / รายการสอบเดิม</button>
    </div>
    {legacy ? <LegacyResidentExams workspace={workspace}/> : <PersonalExamTab key={workspace.user.id} userId={workspace.user.id} />}
  </>;
}
const statusText = { reached: "ถึงเกณฑ์แล้ว", finished: "ประเมินเสร็จแล้ว", waiting: "รอประเมิน", stuck: "ใช้ครบจำนวนครั้ง", open: "ยังไม่ถึงเกณฑ์", empty: "ยังไม่ส่ง", unknown: "ยังโหลดไม่ได้" };

function TopicLabel({ item }) {
  const topic = assessmentTopic(item.code);
  return <><span className="ms-topic-icon"><AssessmentTopicIcon topic={topic.icon} code={item.code} /></span><span className="ms-form-name"><small>{item.code} · {topic.label}</small><strong>{assessmentDisplayName(item.code, item.title)}</strong></span></>;
}
function Status({ state }) {
  return <span className={`ms-status ms-status-${state}`}>{statusText[state]}</span>;
}
function FormRow({ item, epa = false }) {
  return <details className="ms-form-row">
    <summary><TopicLabel item={item} /><Status state={item.state} /><span className="ms-expand" aria-hidden="true">+</span></summary>
    <div className="ms-form-detail">
      {epa ? item.state === "unknown" ? <p>ยังโหลดความคืบหน้าไม่ได้ ลองรีเฟรชหน้านี้</p> : <>
        <p>ใช้แล้ว {item.used} จาก {item.cap == null ? "ไม่จำกัด" : item.cap} ครั้ง · ปีการศึกษานี้ {item.perYear == null ? `${item.thisYear} ครั้ง` : `${item.thisYear}/${item.perYear}`}</p>
        {item.belowCount > 0 && <p>ข้อที่ยังต่ำกว่า {item.level}: {item.belowCount} ข้อ</p>}
        {item.state === "stuck" && <p className="ms-stuck">{STUCK_TEXT}</p>}
        {item.state === "waiting" && <p>รอ Staff ประเมิน</p>}
        {item.state === "reached" && <p>ถึงเกณฑ์การประเมินแล้ว</p>}
      </> : <p>{item.state === "finished" ? "มีผลประเมินแล้ว นับเป็น 1 เรื่องโดยไม่ซ้ำแบบ" : item.state === "waiting" ? "ส่งคำขอแล้ว อยู่ระหว่างรอ Staff ประเมิน" : "ยังไม่มีผลประเมินที่บันทึกแล้ว"}</p>}
    </div>
  </details>;
}
function Progress({ label, count, total, unit, children }) {
  return <div className="ms-progress-item"><div className="ms-progress-heading"><h3>{label}</h3><span className="ms-fraction">{count == null ? "—" : count}<small> / {total} {unit}</small></span></div>
    {count != null && <div className="ms-progress-track" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={total} aria-valuenow={Math.min(count, total)}><span style={{ width: `${Math.min(100, count / total * 100)}%` }} /></div>}
    <div className="ms-progress-meta">{children}</div>
  </div>;
}

const BOARD_STEPS = ["MCQ/MEQ ครั้งที่ 1", "MCQ/MEQ ครั้งที่ 2", "Oral Exam"];
const METRICS = [
  ["EPA", "epaReached", "epaTotal", "ข้อถึงเกณฑ์"],
  ["PBA", "pbaFinished", "pbaTarget", "เรื่องประเมินเสร็จ"],
];

function Metrics({ counters, rings = false }) {
  return <div className={rings ? "ms-training-rings" : "ms-board-checklist"}>
    {[...METRICS.map(([name, countKey, totalKey, description]) => ({
      name, count: counters[countKey], total: counters[totalKey], description,
    })), { name: "Board Review", count: null, total: 3, description: "รอทะเบียนผลสอบที่ยืนยันแล้ว" }].map(({ name, count, total, description }) =>
      <section key={name} className="ms-training-metric">
        {rings && <svg aria-hidden="true" className="ms-training-ring" viewBox="0 0 80 80">
          <circle cx="40" cy="40" r="33" className={count == null ? "ms-ring-unknown" : "ms-ring-track"} />
          {count > 0 && <circle cx="40" cy="40" r="33" className="ms-ring-fill" pathLength="100"
            strokeDasharray={`${Math.min(100, 100 * count / total)} 100`} transform="rotate(-90 40 40)" />}
        </svg>}
        <h3>{name}</h3>
        <p>{count == null ? <strong>รอข้อมูล</strong> : <strong>{count}/{total}</strong>} · {description}</p>
        {name === "Board Review" && (rings ?
          <details className="ms-board-steps"><summary>รายการสอบ ({BOARD_STEPS.length})</summary>
            <ol>{BOARD_STEPS.map((step) => <li key={step}>{step}</li>)}</ol>
          </details> : <ol>{BOARD_STEPS.map((step) => <li key={step}>{step}</li>)}</ol>)}
      </section>)}
  </div>;
}

function LayoutCard({ card, size, onToggle, children }) {
  const label = MY_SPACE_CARD_LABELS[card];
  const collapsed = size === "collapsed";
  const contentId = useId();
  return <section className={`ms-layout-card ms-layout-card-${size || "default"} ms-layout-card-${card}`}>
    <button className="ms-card-toggle" type="button" title={`${collapsed ? "ขยาย" : "ย่อ"} ${label}`}
      aria-label={`${collapsed ? "ขยาย" : "ย่อ"} ${label}`} aria-expanded={!collapsed} aria-controls={contentId} onClick={onToggle}>
      {collapsed && <strong>{label}</strong>}<span aria-hidden="true">{collapsed ? "⌄" : "⌃"}</span>
    </button>
    <div id={contentId} className="ms-card-content" hidden={collapsed}>{!collapsed && children}</div>
  </section>;
}

export default function ResidentMySpace(props) {
  return <ResidentMySpaceAccount key={props.workspace.user.id} {...props} />;
}

function ResidentMySpaceAccount({ bookPause, exitState, monthlyNotice, onReadNotice, noticeReadError, workspace, onOpenHistory, onOpenRequest, onOpenSubmittedRequests, submittedRequestsLink, onNavigate }) {
  const [noticeTarget, setNoticeTarget] = useState(monthlyNotice);
  const yearStart = academicYearStart(new Date());
  const [tab, setTab] = useState(monthlyNotice ? "monthly" : "overview"), [filter, setFilter] = useState("all"), [allPba, setAllPba] = useState(false);
  const attendance = useRoundHistory(workspace.user.id);
  const accountId = workspace.user.id;
  const [preferences, setPreferences] = useState(() => loadMySpacePreferences(accountId));
  const [draft, setDraft] = useState(null);
  const [storageFailed, setStorageFailed] = useState(false);
  const id = useId();
  const { layout } = preferences;
  const plain = layout === "board";
  const [started,start] = useState(false);
  const pilot = workspace.user.role === "resident" && workspace.logbookPilot === true;
  React.useLayoutEffect(() => {
    if (!pilot) {
      start(false);
      if (tab === "book") setTab("overview");
    }
  }, [pilot, tab]);
  const sections = pilot ? TABS : TABS.filter(([key])=>key!=="book");
  function applyPreferences(next) {
    setPreferences(next);
    setStorageFailed(!saveMySpacePreferences(accountId, next));
  }
  function toggleCard(card) {
    const size = preferences.cards[layout]?.[card] || "default";
    applyPreferences(withMySpaceCardSize(preferences, layout, card,
      size === "collapsed" ? preferences.expandedSizes[layout]?.[card] || "default" : "collapsed"));
  }
  const data = useMemo(() => buildMySpace({ user: workspace.user, requests: workspace.requests, assessments: workspace.assessments,
    templates: workspace.templates, epaProgress: workspace.epaProgress,
    profiles: workspace.allProfiles || workspace.profiles || [], now: new Date() }), [workspace]);
  const { counters } = data;
  const matches = (item) => filter === "all" || (filter === "waiting" ? item.state === "waiting" : filter === "finished" ? ["reached", "finished"].includes(item.state) : ["empty", "open", "stuck"].includes(item.state));
  const epa = data.board.epa.filter(matches), pba = data.board.pba.forms.filter(matches);
  function clearNoticeUrl() {
    const url = new URL(window.location.href);
    if (!url.searchParams.has("monthlyNotice")) return;
    url.searchParams.delete("monthlyNotice");
    window.history.replaceState(window.history.state, "", url);
  }
  const changeTab = (next) => {
    if (noticeTarget && next !== "monthly") {
      clearNoticeUrl();
      setNoticeTarget(null);
    }
    if(next==="book"){ if(!pilot) return; start(true); }
    setTab(next); setFilter("all"); setAllPba(false);
  };
  const openWaiting = () => { setTab("assessment"); setFilter("waiting"); setAllPba(true); };
  const attendanceSummary = <><p className="ms-muted">{data.year.label}</p><RoundHistorySummary history={attendance} yearStart={yearStart} /></>;
  const waiting = <section className="ms-card" aria-labelledby={`${id}-waiting`}><div className="ms-card-heading"><h2 id={`${id}-waiting`}>รอการประเมิน</h2></div>
    {data.waitingList.length === 0 ? <p className="ms-empty">ตอนนี้ไม่มีแบบที่รอ Staff ประเมิน</p> : <ul className="ms-activity-list">{data.waitingList.slice(0, 3).map((item) => <li key={item.id}><TopicLabel item={item} /><div className="ms-activity-meta">Staff: {item.staffName} · ส่งเมื่อ {thaiDate(item.submittedAt)} · รอมา {item.daysWaiting} วัน</div></li>)}</ul>}
    {data.waitingList.length > 3 && <p className="ms-muted">ยังมีอีก {data.waitingList.length - 3} คำขอ</p>}
    <button type="button" className="ms-link" ref={submittedRequestsLink} onClick={onOpenSubmittedRequests}>ดูคำขอที่ส่งและแก้ไข →</button>
    {data.waitingList.length > 0 && <button type="button" className="ms-link ms-link-quiet" onClick={openWaiting}>ดูสถานะตามเกณฑ์ EPA / PBA →</button>}
  </section>;
  const recent = <section className="ms-card" aria-labelledby={`${id}-recent`}><h2 id={`${id}-recent`}>กิจกรรมล่าสุด</h2>
    {data.recent.length === 0 ? <p className="ms-empty">ยังไม่มีผลการประเมิน</p> : <ul className="ms-activity-list">{data.recent.slice(0, 3).map((item) => <li key={item.id}><TopicLabel item={item} /><div className="ms-activity-meta">{thaiDate(item.date)} · Staff: {item.staffName}</div></li>)}</ul>}
    <button type="button" className="ms-link ms-link-quiet" onClick={onOpenHistory}>ดูผลการประเมินทั้งหมด →</button>
  </section>;

  const progress = <section className="ms-card" aria-labelledby={`${id}-progress`}><div className="ms-card-heading"><h2 id={`${id}-progress`}>ความก้าวหน้าของฉัน</h2></div>
        {layout === "daily" ? <><Progress label="EPA ถึงเกณฑ์" count={counters.epaReached} total={counters.epaTotal} unit="ข้อ"><span>ประเมินเสร็จปีนี้ (EPA) <b>{counters.finishedEpaThisYear}</b> ครั้ง</span><span>รอประเมิน (EPA) <b>{counters.waitingEpa}</b> ครั้ง</span></Progress>
        <Progress label="PBA เสร็จแล้ว" count={counters.pbaFinished} total={counters.pbaTarget} unit="เรื่อง"><span>ประเมินเสร็จปีนี้ (PBA) <b>{counters.finishedPbaThisYear}</b> เรื่อง</span><span>รอประเมิน (PBA) <b>{counters.waitingPba}</b> เรื่อง</span></Progress></> : <Metrics counters={counters} rings />}
        <button type="button" className="ms-link ms-link-quiet" onClick={() => changeTab("assessment")}>ดูเกณฑ์และรายการทั้งหมด →</button>
      </section>;
  const cards = {
    progress, waiting, recent,
    calendar: <UpcomingCalendar key={accountId} userId={accountId} onOpenCalendar={() => onNavigate?.("calendar")} onExams={() => onNavigate?.("exams")} />,
    exams: <section className="ms-card ms-private-summary"><div><h2>ผลการสอบของฉัน</h2><p className="ms-muted">ซ่อนคะแนนอยู่ · เปิดดูเมื่อพร้อม</p></div><button type="button" className="ms-link" onClick={() => changeTab("exams")}>เปิดดู</button></section>,
    radar: <MySpaceXrayRadar key={accountId} userId={accountId} />,
    attendance: <section className="ms-card"><h2>การเข้าร่วมประชุมของฉัน</h2>{attendanceSummary}<p className="ms-muted">ข้อมูลประกอบ ไม่ใช่คะแนน</p><button type="button" className="ms-link ms-link-quiet" onClick={() => changeTab("attendance")}>ดูประวัติประชุม →</button></section>,
    profile: <section className="ms-card ms-achiever-profile"><h2>การ์ด Resident</h2>
      <ResidentStudioCard card={preferences.residentCard} name={data.greeting.name} pgy={data.greeting.pgy} hideAwards={preferences.hideAwards} />
    </section>,
    awards: !preferences.hideAwards && <section className="ms-card"><h2>ผลงานและเหรียญ</h2><p className="ms-muted">ยังไม่มีทะเบียนผลงานที่ยืนยันแล้ว</p></section>,
  };

  return <div className="ms-page">
    <div className="ms-page-heading" data-logbook-pilot={pilot ? "yes" : undefined}>
      <div>
        <h1>My Space</h1>
        <p>{data.greeting.name || "Resident"}{data.greeting.pgy ? ` · PGY ${data.greeting.pgy}` : ""} · {data.year.label}</p>
      </div>
      <div className="ms-tabs" role="tablist" aria-label="หมวดใน My Space">
        {sections.map(([key, label, short], index) => <button type="button" role="tab" key={key} id={`${id}-tab-${key}`} aria-label={label}
          tabIndex={tab === key ? 0 : -1} aria-selected={tab === key} aria-controls={`${id}-panel`} onClick={() => changeTab(key)} onKeyDown={(event) => {
            if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
            event.preventDefault();
            const count = sections.length;
            const next = event.key === "Home" ? 0 : event.key === "End" ? count - 1 : (index + (event.key === "ArrowRight" ? 1 : -1) + count) % count;
            changeTab(sections[next][0]);
            event.currentTarget.parentElement.children[next].focus();
          }}>{short ? <><span className="ms-tab-long">{label}</span><span className="ms-tab-short">{short}</span></> : label}</button>)}
      </div>
      <label className="ms-section-picker">หมวดใน My Space
        <select aria-controls={`${id}-panel`} value={tab} onChange={(event) => changeTab(event.target.value)}>
          {sections.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
      </label>
      {tab === "overview" && <div className="ms-heading-actions">
        {!plain && <button type="button" className="primary-button" onClick={onOpenRequest}>ส่งแบบประเมิน</button>}
        <button type="button" className="secondary-button" onClick={() => setDraft(preferences)}><SettingsIcon size={18} /> จัดหน้า</button>
        <Chan account={accountId} />
      </div>}
    </div>
    {storageFailed && <p role="status" className="ms-note">ใช้รูปแบบนี้ได้ในหน้านี้ แต่เบราว์เซอร์ไม่อนุญาตให้บันทึกการตั้งค่า</p>}
    {draft && <MySpaceLayoutSettings draft={draft} setDraft={setDraft} name={data.greeting.name} pgy={data.greeting.pgy} onClose={() => setDraft(null)} onSave={() => {
      if (draft.layout !== layout) changeTab("overview");
      applyPreferences(draft);
      setDraft(null);
    }} />}
    <div role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-tab-${tab}`}>
      {started && pilot && <div hidden={tab!=="book"}>
        <React.Suspense fallback={<p>กำลังเปิด Logbook…</p>}>
          <Assistant accountId={accountId} bookPause={bookPause} exitState={exitState} reveal={()=>changeTab("book")} />
        </React.Suspense>
      </div>}
      {!plain && (tab === "assessment" || tab === "overview") && <>
        {counters.waitingUnknown > 0 && <p className="ms-note" role="status">มีคำขอรอประเมินที่ระบุประเภท EPA/PBA ไม่ได้ {counters.waitingUnknown} คำขอ กรุณาตรวจรายการในประวัติหรือติดต่อ Admin</p>}
        {!data.epaAvailable && <p className="ms-note" role="status">ยังโหลดความคืบหน้า EPA ไม่ได้ ลองรีเฟรชหน้านี้ ส่วนอื่นยังใช้ได้ตามปกติ</p>}
      </>}
      {tab === "monthly" && <>
        <MonthlyEvaluation key={noticeTarget || accountId} role="resident" noticeId={noticeTarget} onReadNotice={onReadNotice} onChangePeriod={clearNoticeUrl} />
        {noticeTarget && noticeReadError && <p role="alert">{noticeReadError} <button type="button" className="ms-link" onClick={() => onReadNotice([monthlyNotice])}>ลองอีกครั้ง</button></p>}
      </>}
      {tab === "overview" && plain && <div className="ms-board-overview"><article className="ms-board-plain"><h2>Board Checklist</h2><Metrics counters={counters} /></article>{cards.radar}</div>}
      {tab === "overview" && !plain && <div className={`ms-layout-grid ms-layout-${layout}`}>
        {MY_SPACE_CARD_ORDER[layout].filter((card) => cards[card]).map((card) =>
          <LayoutCard key={`${layout}/${card}`} card={card} size={preferences.cards[layout]?.[card]} onToggle={() => toggleCard(card)}>{cards[card]}</LayoutCard>)}
      </div>}
      {tab === "assessment" && <><div className="journey-links">
        <button className="ms-link" type="button" onClick={onOpenSubmittedRequests}>คำขอที่ส่งแล้ว</button>
        <button className="ms-link" type="button" onClick={() => onNavigate("dashboard")}>ดูรายละเอียด EPA / PBA</button>
        <button className="ms-link" type="button" onClick={onOpenHistory}>ดูผลประเมินรายครั้ง</button>
      </div><div className="ms-filters" aria-label="กรองสถานะแบบประเมิน">{[["all", "ทั้งหมด"], ["waiting", "รอประเมิน"], ["unfinished", "ยังไม่เสร็จ"], ["finished", "เสร็จ / ถึงเกณฑ์"]].map(([key, label]) => <button type="button" key={key} className="ms-link" aria-pressed={filter === key} onClick={() => { setFilter(key); setAllPba(false); }}>{label}</button>)}</div>
        <div className="ms-assessment-grid"><section className="ms-card" aria-labelledby={`${id}-board`}><div className="ms-card-heading"><h2 id={`${id}-board`}>เช็กลิสต์ก่อนสอบบอร์ด</h2><span className="ms-muted">EPA {counters.epaReached == null ? "—" : counters.epaReached}/{counters.epaTotal} ข้อ</span></div>
          {epa.map((item) => <FormRow key={item.code} item={item} epa />)}{epa.length === 0 && <p className="ms-empty">ไม่มีแบบ EPA ในสถานะที่เลือก</p>}
          <details className="ms-rules"><summary>วิธีนับ EPA</summary><p>นับต่อปีการศึกษา (เริ่ม 1 ก.ค.) · “ถึงเกณฑ์” = ทุกข้อใน 1 แบบประเมินได้ระดับ L4/L5 (EPA 7 ได้ M/E) · เป้า EPA 7 ข้อ ไม่นับ EPA-8 และ EPA 7 นับ 1 ข้อเมื่อถึงเกณฑ์ทั้ง L1-L2 และ L3</p></details>
        </section><div className="ms-stack"><section className="ms-card"><div className="ms-card-heading"><h2>PBA</h2><span className="ms-muted">{data.board.pba.finished}/{PBA_TARGET} เรื่อง</span></div><p className="ms-muted">มีให้เลือก {data.board.pba.forms.length} แบบ · เป้าหมาย {PBA_TARGET} เรื่อง</p>
          {(allPba ? pba : pba.slice(0, 6)).map((form) => <FormRow key={form.code} item={form} />)}{pba.length === 0 && <p className="ms-empty">ไม่มีแบบ PBA ในสถานะที่เลือก</p>}
          {pba.length > 6 && <button type="button" className="ms-link ms-link-quiet" aria-expanded={allPba} onClick={() => setAllPba((value) => !value)}>{allPba ? "แสดงน้อยลง" : `ดูครบ ${pba.length} แบบตามสถานะที่เลือก`} →</button>}
        </section><section className="ms-card"><h2>เป้าปีการศึกษานี้</h2><p className="ms-muted">{data.year.label} · นับต่อปีการศึกษา (เริ่ม 1 ก.ค.)</p><h3>PBA ปีนี้</h3><p className="ms-attendance-count"><b>{data.plan.pbaThisYear}/{PBA_YEAR_TARGET}</b> เรื่อง</p>
          <details className="ms-rules"><summary>EPA ที่ยังส่งได้ปีนี้ ({data.epaAvailable ? `${data.plan.epaCanSend.length} แบบ` : "รอข้อมูล"})</summary>{!data.epaAvailable ? <p className="ms-empty">ยังโหลดความคืบหน้า EPA ไม่ได้</p> : data.plan.epaCanSend.length === 0 ? <p className="ms-empty">ไม่มีแบบ EPA ที่ต้องส่งเพิ่มในปีนี้</p> : <ul className="ms-plan-list">{data.plan.epaCanSend.map((item) => <li key={item.code}><TopicLabel item={item} /></li>)}</ul>}</details>
          <button type="button" className="ms-link ms-link-quiet" onClick={onOpenRequest}>ไปส่งแบบประเมิน →</button>
        </section></div></div></>}
      {tab === "exams" && <MyExamResults workspace={workspace} />}
      {tab === "attendance" && <section className="ms-card"><h2>การเข้าร่วมประชุมของฉัน</h2><p className="ms-muted">ข้อมูลประกอบ ไม่ใช่คะแนน</p>
        <RoundHistory history={attendance} yearStart={yearStart} />
      </section>}
    </div>
  </div>;
}
