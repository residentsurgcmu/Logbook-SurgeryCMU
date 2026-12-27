import React, { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ChevronIcon, QrIcon, SettingsIcon } from "../components/Icons";
import { mailboxEnabled } from "../communicationConfig";
import { assessmentLabel } from "../assessmentLabel";
import "./assessmentPages.css";
import { ActionDialog, useDraftGuard } from "./ActionDialog";
import { flushSync } from "react-dom";
import {
  cancelAssessmentRequest,
  completeAssessmentRequest,
  editPendingAssessmentRequest,
  requestAssessment,
  setMyStaffAvailability,
} from "../residentApi";
import {
  bangkokDate,
  criteriaBelowLevel,
  evaluateRequestRules,
  friendlyAssessmentError,
  levelThreshold,
  thaiDate,
} from "../residentAssessmentRules";
import { visibleRuleWarnings } from "../ruleMessageFilter";
import AssessmentSearchSelect, { matchesAssessmentSearch } from "../components/AssessmentSearchSelect";

const localDate = () =>
  new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Bangkok" });
const dateLabel = (value) =>
  value
    ? new Intl.DateTimeFormat("th-TH", {
        dateStyle: "medium",
        timeZone: "Asia/Bangkok",
      }).format(new Date(`${value}T12:00:00+07:00`))
    : "—";
const timeLabel = (value) =>
  value
    ? new Intl.DateTimeFormat("th-TH", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "Asia/Bangkok",
      }).format(new Date(value))
    : "—";
export const requestStatusLabel = (status) =>
  status === "completed"
    ? "ประเมินแล้ว"
    : status === "cancelled"
      ? "ยกเลิก"
      : "รอประเมิน";
const attemptLabel = (request, template) =>
  template?.max_attempts
    ? `ครั้งที่ ${request.attempt_number} จาก ${template.max_attempts}`
    : `ครั้งที่ ${request.attempt_number}`;

export function ScoreLegend({ template }) {
  // Folding is decided by CSS (phone only); on desktop the legend is always shown.
  const [open, setOpen] = useState(false);
  const legendId = useId();
  return (
    <div className="score-legend-fold" data-open={open ? "true" : "false"}>
      <button
        type="button"
        className="score-legend-toggle"
        aria-expanded={open}
        aria-controls={legendId}
        onClick={() => setOpen((current) => !current)}
      >
        ความหมายของระดับ {open ? "▲" : "▼"}
      </button>
      <div className="score-legend" id={legendId} aria-label="ความหมายของระดับคะแนน">
        <span>
          <strong>{template?.template_type}</strong> ={" "}
          {template?.template_type === "EPA"
            ? "Entrustable Professional Activities"
            : "Procedure-Based Assessment"}
        </span>
        {(template?.score_legend || []).map(([code, meaning]) => (
          <span key={code}>
            <strong>{code}</strong> = {meaning}
          </span>
        ))}
      </div>
    </div>
  );
}

export function ScoreGrid({
  template,
  scores,
  onScore,
  comments,
  onComment,
  selfScores,
  showMissing = false,
}) {
  // Which comment boxes the user opened on a phone. A box that already holds text stays open.
  const [openComments, setOpenComments] = useState({});
  const selfByCriterion = new Map(
    (selfScores || []).map((row) => [row.criterion_id, row]),
  );
  const answered = template.criteria.filter((criterion) => scores[criterion.id]).length;
  function openComment(id) {
    // Open and focus inside the tap itself: iOS Safari only raises the keyboard for a focus() made in the gesture.
    flushSync(() => setOpenComments((current) => ({ ...current, [id]: true })));
    document.getElementById(`comment-${id}`)?.focus();
  }
  return (
    <div
      className="criterion-list"
      style={{ "--score-count": template.score_options.length }}
    >
      <p className="criterion-progress" aria-live="polite">
        ให้คะแนนแล้ว {answered}/{template.criteria.length}
      </p>
      <div className="criterion-head">
        <span>เกณฑ์ประเมิน</span>
        {template.score_options.map((score) => (
          <b key={score}>{score}</b>
        ))}
        <span>ข้อเสนอแนะ</span>
      </div>
      {template.criteria.map((criterion) => {
        const commentOpen = Boolean(openComments[criterion.id] || comments[criterion.id]);
        const missing = showMissing && !scores[criterion.id];
        return (
          <div
            className="criterion-row"
            key={criterion.id}
            data-comment-open={commentOpen ? "true" : "false"}
            data-unanswered={missing ? "true" : undefined}
          >
            <div>
              <small>{criterion.criterion_code}</small>
              {missing && <small className="criterion-missing">ยังไม่ได้เลือกระดับ</small>}
              <p>{criterion.criterion_text}</p>
              {selfByCriterion.has(criterion.id) && (
                <small className="self-score-hint">
                  Resident: {selfByCriterion.get(criterion.id).score}
                  {selfByCriterion.get(criterion.id).comment
                    ? ` · ${selfByCriterion.get(criterion.id).comment}`
                    : ""}
                </small>
              )}
            </div>
            {template.score_options.map((score) => (
              <label className="score-radio" key={score}>
                <input
                  type="radio"
                  name={`score-${criterion.id}`}
                  value={score}
                  checked={scores[criterion.id] === score}
                  onChange={() => onScore(criterion.id, score)}
                />
                <span>{score}</span>
              </label>
            ))}
            {!commentOpen && (
              <button
                type="button"
                className="criterion-comment-toggle"
                aria-label={`เพิ่มข้อเสนอแนะ ${criterion.criterion_code}`}
                onClick={() => openComment(criterion.id)}
              >
                + ข้อเสนอแนะ
              </button>
            )}
            <input
              id={`comment-${criterion.id}`}
              aria-label={`ข้อเสนอแนะ ${criterion.criterion_code}`}
              value={comments[criterion.id] || ""}
              onChange={(event) => onComment(criterion.id, event.target.value)}
              maxLength="1000"
              placeholder="ข้อเสนอแนะ (ถ้ามี)"
            />
          </div>
        );
      })}
    </div>
  );
}

export function OutcomeSelect({ template, value, onChange, label }) {
  return (
    <label>
      {label}
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        required
      >
        <option value="">เลือกผลสรุป</option>
        {(template?.outcome_options || []).map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    </label>
  );
}

function RuleMessages({ rules, hideAlreadyMet = false }) {
  const warnings = visibleRuleWarnings(rules, { hideAlreadyMet });
  if (!rules.reasons.length && !warnings.length) return null;
  return (
    <div className="rule-messages" aria-live="polite">
      {rules.reasons.map((item) => (
        <p className="rule-blocked" key={item.code}>
          ✗ {item.text}
        </p>
      ))}
      {warnings.map((item) => (
        <p className="rule-warning" key={item.code}>
          △ {item.text}
        </p>
      ))}
    </div>
  );
}

// Progress toward the level for the chosen EPA form: the criteria still below L4 in the latest assessment.
function LevelProgressNotice({ progress, template }) {
  const threshold = levelThreshold(template);
  if (!threshold || !progress) return null;
  if (progress.met)
    return (
      <p className="level-notice level-met">
        ✓ แบบนี้ถึงเกณฑ์แล้ว (ทุกข้อในใบประเมินใบเดียวได้ {threshold.label} ขึ้นไป) · ไม่จำเป็นต้องส่งเพิ่ม (ส่งได้ถ้ายังเหลือครั้งและอยากดูพัฒนาการ)
      </p>
    );
  const below = progress.latest_below || [];
  if (!progress.latest_assessment_date || !below.length) return null;
  return (
    <div className="level-notice">
      <p>
        <strong>ข้อที่ยังต่ำกว่า {threshold.label}</strong> ในการประเมินครั้งล่าสุด ({below.length} ข้อ):
      </p>
      <ul>
        {below.map((item, index) => (
          <li key={index}>
            {item.criterion} <span>({item.score})</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

// Shown on one assessment result for the Resident who was assessed.
function BelowLevelCallout({ template, assessment, criteria }) {
  const result = criteriaBelowLevel(template, assessment?.resident_assessment_scores || [], criteria);
  if (!result) return null;
  if (result.reached)
    return (
      <p className="level-notice level-met">
        ✓ ใบนี้ทุกข้อได้ {result.threshold} ขึ้นไป (ถึงเกณฑ์)
      </p>
    );
  return (
    <div className="level-notice">
      <p>
        <strong>ข้อที่ยังต่ำกว่า {result.threshold}</strong> ในใบนี้ ({result.below.length} ข้อ):
      </p>
      <ul>
        {result.below.map((item) => (
          <li key={item.id}>
            {item.text} <span>({item.score})</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function StaffAvailabilityCard({ workspace, onSaved }) {
  const me = (workspace.registeredStaff || []).find((person) => person.user_id === workspace.user.id);
  const today = bangkokDate();
  const until = me?.unavailable_until && me.unavailable_until >= today ? me.unavailable_until : "";
  const [date, setDate] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function save(value) {
    setBusy(true);
    setError("");
    try {
      await setMyStaffAvailability(value);
      setDate("");
      await onSaved();
    } catch (nextError) {
      setError(nextError.message || "บันทึกไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="resident-panel staff-availability">
      <h2>การรับประเมินของคุณ</h2>
      <p className="attempt-note">
        {until ? `ตอนนี้แจ้งไม่สะดวกรับการประเมินถึง ${thaiDate(until)} (Resident จะเลือกคุณไม่ได้)` : "ตอนนี้รับการประเมินตามปกติ"}
      </p>
      <div className="availability-row">
        <label>
          แจ้งไม่สะดวกถึงวันที่
          <input type="date" value={date} min={today} onChange={(event) => setDate(event.target.value)} />
        </label>
        <button className="secondary-button" type="button" disabled={busy || !date} onClick={() => save(date)}>
          บันทึก
        </button>
        {until && (
          <button className="secondary-button" type="button" disabled={busy} onClick={() => save(null)}>
            กลับมารับการประเมิน
          </button>
        )}
      </div>
      <p className="source-note">
        ไม่ต้องระบุเหตุผล · ใช้เมื่อไม่สะดวกรับการประเมินชั่วคราว ระบบไม่จำกัดจำนวนที่ Staff รับต่อปี
      </p>
      {error && <p className="form-error">{error}</p>}
    </section>
  );
}

export function ResidentRequestForm({ workspace, onSaved, onOpenQr, exitState }) {
  const { templates, registeredStaff, requests, user } = workspace;
  const [templateId, setTemplateId] = useState(templates[0]?.id || "");
  const [staffId, setStaffId] = useState("");
  const [date, setDate] = useState(localDate());
  const [activity, setActivity] = useState("");
  const [context, setContext] = useState("");
  const [scores, setScores] = useState({});
  const [comments, setComments] = useState({});
  const [selfOutcome, setSelfOutcome] = useState("");
  const [selfComment, setSelfComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [nextTemplate, setNextTemplate] = useState("");
  const [saved, setSaved] = useState({ staffId, date });
  const hasSelfAssessment = Boolean(selfOutcome || selfComment.trim() || Object.keys(scores).length || Object.values(comments).some(v => v.trim()));
  const dirty = Boolean(hasSelfAssessment || activity.trim() || context.trim() || staffId !== saved.staffId || date !== saved.date);
  useDraftGuard(exitState, "request", dirty, busy);
  function changeTemplate(id) {
    setTemplateId(id);
    setScores({});
    setComments({});
    setSelfOutcome("");
    setSelfComment("");
    setNextTemplate("");
  }
  const template = templates.find((item) => item.id === templateId);
  const today = bangkokDate();
  const past = requests.filter(
    (item) => item.template_id === templateId && item.status !== "cancelled",
  );
  const pending = past.some((item) => item.status === "pending");
  const progress = (workspace.epaProgress || []).find((item) => item.template_id === templateId) || null;
  const rules = useMemo(
    () =>
      evaluateRequestRules({
        template,
        requests,
        assessments: workspace.assessments || [],
        residentId: user.id,
        progress,
        staffId,
        staff: registeredStaff,
      }),
    [template, requests, workspace.assessments, user.id, progress, staffId, registeredStaff],
  );
  const blocked = rules.reasons.length > 0;
  const previous = [...past]
    .filter((item) => item.status === "completed")
    .sort((a, b) => b.attempt_number - a.attempt_number)[0];
  const previousStaff =
    previous &&
    ((workspace.allProfiles || workspace.profiles).find((item) => item.id === previous.staff_id)?.name ||
      previous.previous_staff_name);
  async function submit(event) {
    event.preventDefault();
    if (busy || nextTemplate) return;
    if (blocked) return setError(rules.reasons[0].text);
    if (!template || !registeredStaff.some((person) => person.user_id === staffId) || !activity.trim())
      return setError("กรุณาเลือกแบบประเมิน Staff และชื่อกิจกรรม");
    if (
      template.requires_self_assessment &&
      template.criteria.some((criterion) => !scores[criterion.id])
    )
      return setError("กรุณาประเมินตนเองทุกข้อก่อนส่ง Staff");
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const result = await requestAssessment({
        templateId,
        staffId,
        date,
        context,
        activity,
        selfOutcome,
        selfComment,
        selfScores: template.requires_self_assessment
          ? template.criteria.map((criterion) => ({
              criterionId: criterion.id,
              score: scores[criterion.id],
              comment: comments[criterion.id] || "",
            }))
          : [],
      });
      setMessage(
        result.emailSent
          ? "ส่งแบบประเมินและอีเมลแจ้ง Staff แล้ว"
          : "ส่งแบบประเมินและ notification ในระบบแล้ว กรุณาตรวจสอบการแจ้งอีเมลกับ Admin",
      );
      setSaved({ staffId, date });
      setActivity("");
      setContext("");
      setScores({});
      setComments({});
      setSelfOutcome("");
      setSelfComment("");
      await onSaved();
    } catch (nextError) {
      setError(friendlyAssessmentError(nextError.message) || "ส่งแบบประเมินไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }
  const heading = (
    <div className="page-heading request-qr-heading assessment-page-heading">
      <div>
        <h1>ส่งแบบประเมิน</h1>
        <p>EPA / PBA{user.pgy ? ` · PGY ${user.pgy}` : ""}</p>
      </div>
      <button className="secondary-button" type="button" onClick={onOpenQr}><QrIcon size={18} /> QR ของฉัน</button>
    </div>
  );
  if (!templates.length)
    return (
      <>
        {heading}
        <section className="resident-panel empty">
          <h2>ยังไม่มีแบบประเมิน</h2>
          <p>ยังส่งคำขอ EPA / PBA ไม่ได้ {mailboxEnabled
            ? "กด “แจ้งปัญหาหน้านี้” ด้านล่าง แล้วระบุชื่อแบบประเมินและชั้นปีของคุณ"
            : "กรุณาแจ้งชื่อแบบประเมินและชั้นปีของคุณให้ฝ่ายการศึกษาตรวจสอบ"}</p>
        </section>
      </>
    );
  return (
    <>
    {heading}
    <form className="resident-panel assessment-form assessment-request" onSubmit={submit}>
      <div className="request-section-title">
        <h2>แบบและผู้ประเมิน</h2>
        <p data-testid="attempt-note">
          ครั้งที่ {rules.attempt?.number ?? past.length + 1}
          {rules.attempt?.cap ? ` จาก ${rules.attempt.cap}` : ""}
          {rules.attempt?.perYear ? ` · ปีการศึกษานี้ ${rules.attempt.yearUsed}/${rules.attempt.perYear}` : ""}
        </p>
      </div>
      <div className="resident-form-grid request-fields">
        <AssessmentSearchSelect
          label="แบบประเมิน"
          placeholder="ค้นหารหัสหรือชื่อแบบประเมิน"
          value={templateId}
          disabled={busy}
          options={templates.map((item) => {
            const { code, title: name } = assessmentLabel(item);
            return {
              value: item.id, code, name,
              label: `${item.template_code} · ${name}`,
            };
          })}
          renderSelection={({ code, name }) => (
            <><strong className="assessment-code">{code}</strong><span>{name}</span></>
          )}
          onChange={(id) => {
            if (id === templateId) return;
            if (hasSelfAssessment) setNextTemplate(id);
            else changeTemplate(id);
          }}
        />
        <AssessmentSearchSelect
          label="Staff ผู้ประเมิน"
          placeholder="ค้นหาชื่อหรือหน่วย Staff"
          value={staffId}
          disabled={busy}
          options={registeredStaff.map((person) => {
            const away = person.unavailable_until && person.unavailable_until >= today;
            return {
              value: person.user_id,
              label: [person.full_name, person.unit_name, away && `ไม่สะดวกถึง ${thaiDate(person.unavailable_until)}`].filter(Boolean).join(" · "),
              disabled: Boolean(away),
            };
          })}
          onChange={setStaffId}
          renderSelection={({ label }) => <span>{label}</span>}
        />
      </div>
      <p className="request-hint">
        เลือก Staff ที่ลงทะเบียนแล้ว{template?.requires_self_assessment ? " และประเมินตนเองก่อนส่ง" : ""}
        {previousStaff ? ` · ครั้งก่อนประเมินโดย ${previousStaff}` : ""}
      </p>
      <h2 className="request-activity-title">ข้อมูลกิจกรรม</h2>
      <div className="resident-form-grid request-fields">
        <label>
          วันที่ทำกิจกรรม
          <input
            type="date"
            value={date}
            max={localDate()}
            onChange={(event) => setDate(event.target.value)}
            required
          />
        </label>
        <label>
          ชื่อกิจกรรม/หัตถการ
          <input
            value={activity}
            onChange={(event) => setActivity(event.target.value)}
            maxLength="240"
            required
          />
        </label>
        <label className="wide">
          บริบททางคลินิกแบบไม่ระบุตัวตน
          <textarea
            value={context}
            onChange={(event) => setContext(event.target.value)}
            maxLength="500"
            rows="2"
            placeholder="ห้ามระบุข้อมูลผู้ป่วย"
          />
        </label>
      </div>
      {template && (
        <>
          <RuleMessages rules={rules} hideAlreadyMet={Boolean(levelThreshold(template) && progress?.met)} />
          <LevelProgressNotice progress={progress} template={template} />
          {template.template_type === "PBA" && (
            <p className="source-note pba-guidance">
              {(template.recommended_pgy || []).includes(user.pgy)
                ? `แนะนำสำหรับ PGY ${user.pgy}`
                : `แบบนี้ไม่ได้อยู่ในรายการแนะนำของ PGY ${user.pgy} แต่ยังเลือกประเมินได้`}{" "}
              · แนวทาง PBA แนะนำอย่างน้อย 4 หัตถการที่แตกต่างกัน
            </p>
          )}
          <ScoreLegend template={template} />
          {template.requires_self_assessment && (
            <section className="self-assessment-section">
              <h3>Resident ประเมินตนเอง</h3>
              <p>ผลนี้จะให้ Staff ที่เลือกเห็นก่อนประเมิน</p>
              <ScoreGrid
                template={template}
                scores={scores}
                onScore={(id, score) =>
                  setScores((current) => ({ ...current, [id]: score }))
                }
                comments={comments}
                onComment={(id, value) =>
                  setComments((current) => ({ ...current, [id]: value }))
                }
              />
              <div className="resident-form-grid footer-fields">
                <OutcomeSelect
                  template={template}
                  label="ผลสรุปของ Resident"
                  value={selfOutcome}
                  onChange={setSelfOutcome}
                />
                <label className="wide">
                  ความเห็นของ Resident
                  <textarea
                    value={selfComment}
                    onChange={(event) => setSelfComment(event.target.value)}
                    maxLength="2000"
                    rows="3"
                  />
                </label>
              </div>
            </section>
          )}
        </>
      )}
      {error && <p className="form-error">{error}</p>}
      {message && <p className="form-success">{message}</p>}
      {nextTemplate && <ActionDialog title="เปลี่ยนแบบประเมินหรือไม่" danger
        cancel="ใช้แบบเดิม" confirm="เปลี่ยนแบบประเมิน"
        onCancel={() => setNextTemplate("")} onConfirm={() => changeTemplate(nextTemplate)}>
        <p>คะแนนและความเห็นที่ประเมินตนเองไว้จะหายไป ข้อมูลกิจกรรมและผู้ประเมินจะยังอยู่</p>
      </ActionDialog>}
      <button
        className="primary-button"
        disabled={busy || pending || blocked || !registeredStaff.length}
      >
        {busy
          ? "กำลังส่ง…"
          : pending
            ? "มีคำขอรอประเมินอยู่"
            : blocked
              ? "ส่งไม่ได้ตามกติกา"
              : "ส่งให้ Staff ประเมิน"}
      </button>
    </form>
    </>
  );
}

export function StaffEvaluationForm({
  request,
  templates,
  profiles,
  onSaved,
  onCancel,
  exitState,
}) {
  const [outcome, setOutcome] = useState("");
  const [comment, setComment] = useState("");
  const [scores, setScores] = useState({});
  const [comments, setComments] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [showMissing, setShowMissing] = useState(false);
  const [missingTick, setMissingTick] = useState(0);
  const [reviewing, setReviewing] = useState(false);
  const dirty = Boolean(outcome || comment || Object.keys(scores).length || Object.values(comments).some(Boolean));
  useDraftGuard(exitState, "edited", dirty, busy);
  const template = templates.find((item) => item.id === request.template_id);
  const resident = profiles.find((item) => item.id === request.resident_id);
  // The error line sits below the fold once the sign button is sticky, so bring the first empty row into view.
  useEffect(() => {
    if (!missingTick) return;
    document.querySelector('.criterion-row[data-unanswered="true"]')?.scrollIntoView({ block: "center" });
  }, [missingTick]);
  function submit(event) {
    event.preventDefault();
    if (busy || reviewing) return;
    if (template.criteria.some((criterion) => !scores[criterion.id])) {
      setShowMissing(true);
      setMissingTick((tick) => tick + 1);
      return setError("กรุณาเลือกระดับทุกข้อก่อนลงนาม");
    }
    setError("");
    setReviewing(true);
  }
  async function sign() {
    if (!reviewing || busy) return;
    setBusy(true);
    try {
      await completeAssessmentRequest({
        requestId: request.id,
        outcome,
        comment,
        scores: template.criteria.map((criterion) => ({
          criterionId: criterion.id,
          score: scores[criterion.id],
          comment: comments[criterion.id] || "",
        })),
        expectedDetails: [request.assessment_date, request.procedure_or_activity, request.clinical_context],
      });
      if (exitState) exitState.current = "";
      await onSaved();
    } catch (nextError) {
      setReviewing(false);
      setError(/REQUEST_EDIT_CONFLICT/.test(nextError?.message)
        ? "Resident แก้รายละเอียดคำขอแล้ว กรุณาโหลดรายการล่าสุดและตรวจข้อมูลก่อนลงนาม"
        : nextError.message || "บันทึกผลประเมินไม่สำเร็จ");
      // The error line sits above the sticky bar and may be off screen mid-form.
      requestAnimationFrame(() => document.querySelector("form.assessment-form .form-error")?.scrollIntoView({ block: "center" }));
    } finally {
      setBusy(false);
    }
  }
  if (!template)
    return <section className="resident-panel empty">ไม่พบแบบประเมิน</section>;
  return (
    <form className="resident-panel assessment-form" onSubmit={submit}>
      <div className="section-heading">
        <h2>
          {template.template_code} · {template.title}
        </h2>
        <p>
          Resident: {resident?.name || "—"} · PGY {resident?.pgy || "—"} ·{" "}
          {attemptLabel(request, template)} · ส่งเมื่อ{" "}
          {timeLabel(request.submitted_at)}
        </p>
      </div>
      <div className="request-summary">
        <div>
          <small>วันที่กิจกรรม</small>
          <strong>{dateLabel(request.assessment_date)}</strong>
        </div>
        <div>
          <small>กิจกรรม</small>
          <strong>{request.procedure_or_activity}</strong>
        </div>
        {request.previous_staff_name && (
          <div>
            <small>ครั้งก่อนประเมินโดย</small>
            <strong>{request.previous_staff_name}</strong>
          </div>
        )}
      </div>
      <ScoreLegend template={template} />
      {template.requires_self_assessment && (
        <section className="self-assessment-section">
          <h3>ผลประเมินตนเองของ Resident</h3>
          <p>
            ส่งเมื่อ {timeLabel(request.self_submitted_at)} · ผลสรุป{" "}
            {request.self_overall_outcome || "—"}
          </p>
          {request.self_comment && <p>{request.self_comment}</p>}
        </section>
      )}
      <ScoreGrid
        template={template}
        scores={scores}
        onScore={(id, score) =>
          setScores((current) => ({ ...current, [id]: score }))
        }
        comments={comments}
        onComment={(id, value) =>
          setComments((current) => ({ ...current, [id]: value }))
        }
        selfScores={request.resident_self_assessment_scores}
        showMissing={showMissing}
      />
      <div className="resident-form-grid footer-fields">
        <OutcomeSelect
          template={template}
          label="ผลสรุปของ Staff"
          value={outcome}
          onChange={setOutcome}
        />
        <label className="wide">
          ความเห็นของ Staff
          <textarea
            value={comment}
            onChange={(event) => setComment(event.target.value)}
            maxLength="2000"
            rows="3"
          />
        </label>
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="button-row assessment-actions">
        <button className="primary-button" disabled={busy} aria-haspopup="dialog">
          {busy ? "กำลังบันทึก…" : "ลงนามและบันทึกผล"}
        </button>
        <button className="secondary-button" type="button" onClick={onCancel}>
          กลับ
        </button>
      </div>
      {reviewing && <ActionDialog title="ตรวจผลก่อนลงนาม" cancel="กลับไปตรวจ" confirm="ยืนยันลงนาม"
        onCancel={() => setReviewing(false)} onConfirm={sign} busy={busy}
        details={[
          ["Resident", resident?.name],
          ["แบบประเมิน", template.template_code + " · " + template.title],
          ["กิจกรรม", request.procedure_or_activity],
          ["วันที่ทำกิจกรรม", dateLabel(request.assessment_date)],
          ["ผลสรุปของ Staff", outcome],
        ]}>
        <p>เมื่อลงนามแล้ว ระบบจะบันทึกผลและแจ้งให้ Resident ทราบ</p>
      </ActionDialog>}
    </form>
  );
}

export function ResidentRequestHistory({ workspace, onRefresh, onBackToMySpace, initialPending = false }) {
  const [pendingOnly, setPendingOnly] = useState(initialPending);
  const section = useRef(null);
  const editor = useRef(null);
  const fromMySpace = Boolean(onBackToMySpace);
  useLayoutEffect(() => {
    if (fromMySpace && section.current) {
      section.current.focus({ preventScroll: true });
      section.current.scrollIntoView({ block: "start" });
    }
  }, [fromMySpace]);
  const [cancellingId, setCancellingId] = useState("");
  const [error, setError] = useState("");
  const [original, setOriginal] = useState(null);
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState(false);
  const owner = workspace.user.id;
  const owned = workspace.requests.filter(row => row.resident_id === owner);
  const pending = owned.filter(row => row.status === "pending");
  const rows = pendingOnly ? pending : owned;
  function beginEdit(request) {
    setError("");
    setOriginal(request);
    setDraft({ date: request.assessment_date, activity: request.procedure_or_activity, context: request.clinical_context || "" });
  }
  async function saveEdit(event) {
    event.preventDefault();
    if (saving || !original || original.resident_id !== owner) return;
    setSaving(true);
    setError("");
    try {
      await editPendingAssessmentRequest(original, draft);
    } catch (error) {
      setError(/REQUEST_NOT_PENDING|REQUEST_EDIT_CONFLICT/.test(error?.message)
        ? "สถานะหรือข้อมูลคำขอเปลี่ยนแล้ว กรุณาปิดฟอร์มและโหลดรายการล่าสุด"
        : "แก้ไขคำขอไม่สำเร็จ กรุณาตรวจวันที่และข้อมูลแล้วลองใหม่");
      return;
    } finally { setSaving(false); }
    setOriginal(null);
    setDraft(null);
    try { await onRefresh?.(); } catch { setError("บันทึกแล้ว แต่โหลดรายการล่าสุดไม่ได้"); }
  }
  const names = new Map(
    (workspace.allProfiles || workspace.profiles).map((person) => [person.id, person.name]),
  );
  // A pending request blocks a new one for the same template, so the Resident
  // needs a way out when the chosen Staff can no longer assess (e.g. left).
  async function cancel(request) {
    if (cancellingId) return;
    if (!window.confirm(`ยกเลิกคำขอ ${request.resident_template_definitions?.template_code || ""} นี้หรือไม่?`)) return;
    setCancellingId(request.id);
    setError("");
    try {
      await cancelAssessmentRequest(request.id);
      await onRefresh?.();
    } catch (nextError) {
      setError(nextError.message || "ยกเลิกคำขอไม่สำเร็จ");
    } finally {
      setCancellingId("");
    }
  }
  useLayoutEffect(() => {
    if (original && editor.current) {
      editor.current.querySelector("input")?.focus({ preventScroll: true });
      editor.current.scrollIntoView({ block: "nearest" });
    }
  }, [original?.id]);
  if (!workspace.requests.length && !fromMySpace) return null;
  return (
    <section className="resident-panel submitted-requests" ref={section} tabIndex={-1} aria-label="สถานะแบบประเมินที่ส่ง">
      <div className="submitted-requests-heading"><h2>สถานะแบบประเมินที่ส่ง</h2>
        {onBackToMySpace && <button type="button" className="link-button" onClick={onBackToMySpace}>← {initialPending ? "กลับหน้าแรก" : "กลับ My Space"}</button>}
      </div>
      {fromMySpace && <div className="inbox-switch" role="group" aria-label="เลือกสถานะคำขอ">
        <button type="button" aria-pressed={pendingOnly} onClick={() => setPendingOnly(true)}>รอประเมิน ({pending.length})</button>
        <button type="button" aria-pressed={!pendingOnly} onClick={() => setPendingOnly(false)}>ทุกสถานะ ({owned.length})</button>
      </div>}
      {error && <p className="form-error" role="alert">{error}</p>}
      {draft && original.resident_id === owner && <form className="resident-form-grid" ref={editor} onSubmit={saveEdit}>
        <h3 className="wide">แก้ไขคำขอ {original.resident_template_definitions?.template_code}</h3>
        <p className="wide">แก้ได้เฉพาะวันที่ หัวข้อ และบริบทของคำขอที่รอประเมิน ผู้ประเมินและคะแนนเดิมยังคงอยู่</p>
        <label>วันที่ประเมิน<input type="date" required max={localDate()} disabled={saving} value={draft.date}
          onChange={e => setDraft({ ...draft, date: e.target.value })} /></label>
        <label>หัตถการ / กิจกรรม<input required maxLength={240} disabled={saving} value={draft.activity}
          onChange={e => setDraft({ ...draft, activity: e.target.value })} /></label>
        <label className="wide">บริบทเพิ่มเติม<textarea maxLength={500} disabled={saving} value={draft.context}
          onChange={e => setDraft({ ...draft, context: e.target.value })} /><small>ห้ามใส่ HN หรือข้อมูลระบุตัวผู้ป่วย</small></label>
        <div className="button-row wide"><button type="button" className="secondary-button" disabled={saving} onClick={() => { setOriginal(null); setDraft(null); setError(""); }}>ปิดฟอร์ม</button>
          <button type="submit" className="primary-button" disabled={saving}>{saving ? "กำลังบันทึก…" : "บันทึกการแก้ไข"}</button></div>
      </form>}
      {rows.length === 0 ? <p>{pendingOnly ? "ไม่มีคำขอที่รอประเมิน" : "ยังไม่มีคำขอที่ส่ง"}</p> : <div className="resident-table-wrap">
        <table className="submitted-requests-table" role="table">
          <thead>
            <tr>
              <th scope="col">ส่งเมื่อ</th>
              <th scope="col">แบบประเมิน</th>
              <th scope="col">ครั้งที่</th>
              <th scope="col">Staff</th>
              <th scope="col">ครั้งก่อน</th>
              <th scope="col">สถานะ</th>
              <th scope="col"><span className="visually-hidden">จัดการคำขอ</span></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((request) => (
              <tr key={request.id}>
                <td className="sent-at"><span className="sent-field" aria-hidden="true">ส่งเมื่อ</span>{timeLabel(request.submitted_at)}</td>
                <td className="sent-activity">
                  {request.resident_template_definitions?.template_code} ·{" "}
                  {request.procedure_or_activity}
                </td>
                <td className="sent-attempt"><span className="sent-field" aria-hidden="true">ครั้งที่</span>{request.attempt_number}</td>
                <td className="sent-staff"><span className="sent-field" aria-hidden="true">Staff</span>{names.get(request.staff_id) || "—"}</td>
                <td className="sent-previous"><span className="sent-field" aria-hidden="true">Staff ครั้งก่อน</span>{request.previous_staff_name || "—"}</td>
                <td className="sent-status">
                  <span className={`status-chip ${request.status}`}>
                    {requestStatusLabel(request.status)}
                  </span>
                </td>
                <td className="sent-actions">
                  {request.status === "pending" && request.resident_id === owner &&
                    <button type="button" className="secondary-button" disabled={saving || Boolean(cancellingId)} onClick={() => beginEdit(request)}>แก้ไขคำขอ</button>}
                  {request.status === "pending" && (
                    <button
                      type="button"
                      className="secondary-button"
                      disabled={saving || Boolean(cancellingId)}
                      onClick={() => cancel(request)}
                    >
                      {cancellingId === request.id ? "กำลังยกเลิก…" : "ยกเลิกคำขอ"}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>}
    </section>
  );
}

export function AssessmentHistory({
  workspace,
  initialAssessmentId,
  onBackToInbox,
  staffFocus = "completed",
  onStaffFocus,
}) {
  const { assessments, requests, templates, user } = workspace;
  const profiles = workspace.allProfiles || workspace.profiles;
  const [pgy, setPgy] = useState("");
  const [residentId, setResidentId] = useState("");
  const [templateId, setTemplateId] = useState("");
  const [selectedId, setSelectedId] = useState(initialAssessmentId);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filtersId = useId();
  const [search, setSearch] = useState("");
  const isResident = user.role === "resident";
  const selected = selectedId && assessments.find(row => row.id === selectedId && (!isResident || row.resident_id === user.id));
  const filterCount = Number(Boolean(pgy)) + Number(Boolean(templateId));
  useEffect(() => {
    if (user.role === "staff")
      document
        .getElementById(`staff-history-${staffFocus}`)
        ?.scrollIntoView({ block: "start" });
  }, [staffFocus, user.role]);
  const profileById = useMemo(
    () => new Map(profiles.map((person) => [person.id, person])),
    [profiles],
  );
  // The Staff who signed this assessment. Names resolve for the Resident being assessed too
  // (counterpart names), and stay readable after an account is deactivated.
  const evaluatorName = (item) => profileById.get(item.evaluator_id)?.name || "ไม่พบชื่อ Staff";
  const relatedIds = new Set([
    ...requests.map((request) => request.resident_id),
    ...assessments.map((item) => item.resident_id),
  ]);
  // Assessments are filtered by the PGY stored with each one, so a Resident
  // belongs to a PGY if they are in it now OR have assessments from that year.
  const matchesPgy = (person) =>
    !pgy ||
    String(person.pgy) === pgy ||
    assessments.some(
      (item) => item.resident_id === person.id && String(item.resident_pgy) === pgy,
    );
  const related = [...relatedIds]
    .map((id) => profileById.get(id))
    .filter(Boolean)
    .filter(matchesPgy);
  const byAssessment = new Map(
    requests
      .filter((request) => request.assessment_id)
      .map((request) => [request.assessment_id, request]),
  );
  const templateById = new Map(templates.map((item) => [item.id, item]));
  const visible = assessments.filter((item) => {
    if (isResident && item.resident_id !== user.id) return false;
    if ((pgy && String(item.resident_pgy) !== pgy) ||
      (residentId && item.resident_id !== residentId) ||
      (templateId && item.template_id !== templateId)) return false;
    if (!isResident || !search.trim()) return true;
    const template = item.resident_template_definitions || templateById.get(item.template_id);
    return matchesAssessmentSearch(search, template?.template_code, template?.title, evaluatorName(item),
      byAssessment.get(item.id)?.procedure_or_activity, item.assessment_date, dateLabel(item.assessment_date));
  });
  const chooseResident = (id) => {
    setResidentId(id);
    onStaffFocus?.("completed");
    setSelectedId(null);
  };
  if (selected) {
    const template = templates.find((item) => item.id === selected.template_id) || selected.resident_template_definitions;
    const request = byAssessment.get(selected.id);
    return (
      <>
      {isResident && <div className="page-heading assessment-page-heading"><h1>ผลการประเมินของฉัน</h1></div>}
      <section className="resident-panel assessment-result-detail">
        <button
          className="secondary-button"
          type="button"
          onClick={onBackToInbox || (() => setSelectedId(null))}
        >
          {onBackToInbox ? "กลับไปการแจ้งเตือน" : "กลับไปประวัติ"}
        </button>
        <h2>
          {template?.template_code} · {assessmentLabel(template).title}
        </h2>
        <p>
          {profileById.get(selected.resident_id)?.name || "—"} · PGY{" "}
          {selected.resident_pgy} · {timeLabel(selected.signed_at)} ·{" "}
          {request && attemptLabel(request, template)}
        </p>
        <p className="assessment-evaluator">ผู้ประเมิน (Staff): <strong>{evaluatorName(selected)}</strong></p>
        {request?.previous_staff_name && (
          <p>ครั้งก่อนประเมินโดย {request.previous_staff_name}</p>
        )}
        <ScoreLegend template={template} />
        {user.role === "resident" && (
          <BelowLevelCallout
            template={template}
            assessment={selected}
            criteria={template?.allCriteria || template?.criteria || []}
          />
        )}
        {request?.self_submitted_at && (
          <div className="self-assessment-section">
            <h3>Resident ประเมินตนเอง · {request.self_overall_outcome}</h3>
            {request.self_comment && <p>{request.self_comment}</p>}
          </div>
        )}
        <div className="resident-table-wrap assessment-result-scores">
          <table>
            <thead>
              <tr>
                <th>เกณฑ์</th>
                {request?.self_submitted_at && <th>Resident</th>}
                <th>Staff</th>
              </tr>
            </thead>
            <tbody>
              {(template?.allCriteria || template?.criteria || [])
                // Only criteria scored on this assessment: one re-created after
                // signing is a different row and must not show as unscored.
                .filter(
                  (criterion) =>
                    selected.resident_assessment_scores?.some(
                      (row) => row.criterion_id === criterion.id,
                    ) ||
                    request?.resident_self_assessment_scores?.some(
                      (row) => row.criterion_id === criterion.id,
                    ),
                )
                .map((criterion) => {
                const self = request?.resident_self_assessment_scores?.find(
                  (row) => row.criterion_id === criterion.id,
                );
                const staff = selected.resident_assessment_scores?.find(
                  (row) => row.criterion_id === criterion.id,
                );
                return (
                  <tr key={criterion.id}>
                    <td>{criterion.criterion_text}</td>
                    {request?.self_submitted_at && (
                      <td>
                        <span className="result-score-label" aria-hidden="true">Resident </span>
                        <strong>{self?.score || "—"}</strong>
                        {self?.comment && <p>{self.comment}</p>}
                      </td>
                    )}
                    <td>
                      <span className="result-score-label" aria-hidden="true">Staff </span>
                      <strong>{staff?.score || "—"}</strong>
                      {staff?.comment && <p>{staff.comment}</p>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p>
          <strong>ผลสรุป Staff:</strong> {selected.overall_outcome || "—"}{" "}
          {selected.overall_comment}
        </p>
      </section>
      </>
    );
  }
  return (
    <>
    {isResident && (
      <div className="page-heading assessment-page-heading">
        <div>
          <h1>ผลการประเมินของฉัน</h1>
          <p role="status">EPA / PBA · {visible.length} รายการ</p>
        </div>
      </div>
    )}
    <div className="dashboard-stack">
      {user.role === "staff" && (
        <section className="resident-panel" id="staff-history-related">
          <h2>Resident ที่เกี่ยวข้อง</h2>
          <div className="history-filters">
            <label>
              ชั้นปี
              <select
                value={pgy}
                onChange={(event) => {
                  setPgy(event.target.value);
                  setResidentId("");
                }}
              >
                <option value="">ทุกชั้นปี</option>
                {[1, 2, 3, 4].map((year) => (
                  <option key={year} value={year}>
                    PGY {year}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {related.length ? (
            <div className="related-residents">
              {related.map((person) => (
                <button
                  className="related-resident"
                  key={person.id}
                  type="button"
                  onClick={() => chooseResident(person.id)}
                >
                  <strong>{person.name}</strong>
                  <span>
                    PGY {person.pgy} · รอ{" "}
                    {
                      requests.filter(
                        (request) =>
                          request.resident_id === person.id &&
                          request.status === "pending",
                      ).length
                    }{" "}
                    · ประเมินแล้ว{" "}
                    {
                      assessments.filter(
                        (item) => item.resident_id === person.id,
                      ).length
                    }
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <p className="muted-empty">ไม่พบ Resident ที่เกี่ยวข้อง</p>
          )}
        </section>
      )}
      <section className="resident-panel assessment-history" id="staff-history-completed">
        {!isResident && <h2>{user.role === "staff" ? "ฉันประเมินแล้ว" : "ผลการประเมิน"}</h2>}
        {isResident && (
          <div className="assessment-history-search">
            <input type="search" value={search} onChange={(event) => setSearch(event.target.value)}
              aria-label="ค้นหาผลประเมินของฉัน" placeholder="ค้นหาผลประเมิน" />
            <button type="button" className="secondary-button" aria-controls={filtersId}
              aria-expanded={filtersOpen} onClick={() => setFiltersOpen(open => !open)}>
              <SettingsIcon size={18} /> ตัวกรอง{filterCount > 0 ? ` (${filterCount})` : ""}
            </button>
          </div>
        )}
        <div className="history-filters" id={filtersId} hidden={isResident && !filtersOpen}>
          <label>
            ชั้นปี
            <select
              value={pgy}
              onChange={(event) => {
                setPgy(event.target.value);
                setResidentId("");
              }}
            >
              <option value="">ทุกชั้นปี</option>
              {[1, 2, 3, 4].map((year) => (
                <option key={year} value={year}>
                  PGY {year}
                </option>
              ))}
            </select>
          </label>
          {!isResident && (
            <label>
              Resident
              <select
                value={residentId}
                onChange={(event) => setResidentId(event.target.value)}
              >
                <option value="">ทุกคน</option>
                {related.map((person) => (
                  <option key={person.id} value={person.id}>
                    {person.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            หัวข้อ EPA/PBA
            <select
              value={templateId}
              onChange={(event) => setTemplateId(event.target.value)}
            >
              <option value="">ทุกหัวข้อ</option>
              {["EPA", "PBA"].map((type) => (
                <optgroup label={type} key={type}>
                  {templates
                    .filter((item) => item.template_type === type)
                    .map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.template_code} · {assessmentLabel(item).title}
                      </option>
                    ))}
                </optgroup>
              ))}
            </select>
          </label>
          <button
            className="secondary-button"
            type="button"
            onClick={() => {
              setPgy("");
              setResidentId("");
              setTemplateId("");
              setSearch("");
            }}
          >
            ล้างตัวกรอง
          </button>
        </div>
        {visible.length ? (
          <div className="resident-table-wrap history-results">
            <table aria-label={isResident ? "ผลการประเมินของฉัน" : "ผลการประเมิน"}>
              <thead>
                <tr>
                  <th>วันที่</th>
                  {!isResident && <th>Resident</th>}
                  <th>PGY</th>
                  <th>แบบประเมิน</th>
                  <th>ครั้งที่</th>
                  <th>ผู้ประเมิน (Staff)</th>
                  <th>ผล Staff</th>
                  <th aria-label="รายละเอียด"></th>
                </tr>
              </thead>
              <tbody>
                {visible.map((item) => {
                  const request = byAssessment.get(item.id);
                  const definition = item.resident_template_definitions || templateById.get(item.template_id);
                  const { code, title } = assessmentLabel(definition);
                  const date = dateLabel(item.assessment_date);
                  const person = profileById.get(item.resident_id)?.name || "—";
                  return (
                    <tr key={item.id}>
                      <td className="history-date">{date}</td>
                      {!isResident && <td className="history-resident">{person}</td>}
                      <td className="history-pgy"><span>PGY </span>{item.resident_pgy || "—"}</td>
                      <td className="history-template">
                        <strong className="assessment-code">{code}</strong>{" "}
                        <span>{title}</span>
                      </td>
                      <td className="history-attempt" data-empty={!request?.attempt_number || undefined}><span>ครั้งที่ </span>{request?.attempt_number || "—"}</td>
                      <td className="history-evaluator">{evaluatorName(item)}</td>
                      <td className="history-outcome"><strong>{item.overall_outcome || "—"}</strong></td>
                      <td className="history-action">
                        <button className="secondary-button" type="button"
                          aria-label={`ดูรายละเอียด ${code} ${date}${isResident ? "" : ` ${person}`}`}
                          onClick={() => setSelectedId(item.id)}>
                          ดูรายละเอียด <ChevronIcon size={16} />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="muted-empty">ไม่พบผลการประเมินตามตัวกรอง</p>
        )}
      </section>
    </div>
    </>
  );
}
