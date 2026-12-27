import SystemSwitcher, { ExternalArrow, SystemLink, systems } from "./systemSwitcher/SystemSwitcher";
import { canSwitch } from "./systemSwitcher/systems.mjs";
import studentIcon from "./systemSwitcher/student.svg?inline";
import IphoneToolbar from "./IphoneToolbar";
import { iphoneHomeScreen } from "./iphoneNavigation";
import AdminNavigation from "./adminHome/AdminNavigation";
import AdminHome from "./adminHome/AdminHome";
import useOverview from "./adminHome/useOverview";
import {RcstFern,rcstEnabled} from "./rcst/Logbook";
import WorkspaceGuide, { HelpTrigger } from "./guide/WorkspaceGuide";
import MonthlyEvaluation from "./MonthlyEvaluation";
import { ElectiveOffice } from "./ElectiveOffice";
import { electiveApi } from "../electiveOfficeApi";
import { CaseModal } from "./CaseParts";
import { ActionDialog } from "./ActionDialog";
import { mailboxEnabled } from "../communicationConfig";
import { SCHEDULE_TITLE } from "../embedLinkRules";
import ResidentCalendar from "./ResidentCalendar";
import RelayMark from "../components/RelayMark";
import { assessmentLabel } from "../assessmentLabel.js";
import "./requestQueue.css";
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  deleteResidentAssessment,
  inviteStaff,
  loadMyCurrentConference,
  markNotificationRead,
  provisionAccount,
  recordHistoricalAssessment,
  saveAssignment,
  syncSourceTemplates,
} from "../residentApi";
import ResidentDashboard from "./ResidentDashboard";
import AdminAttemptPages from "./AdminAttemptPages";
import AdminAccounts from "./AdminAccounts";
import AssessmentSearchSelect from "../components/AssessmentSearchSelect";
import { accountProvisionMessage } from "../adminInviteState.js";
import ResidentCornerHome, { CornerService } from "./ResidentCornerHome";
import ResidentSchedule from "./ResidentSchedule";
import ResidentMySpace from "./ResidentMySpace";
import {
  AssessmentHistory,
  OutcomeSelect,
  ResidentRequestForm,
  ResidentRequestHistory,
  ScoreGrid,
  ScoreLegend,
  StaffAvailabilityCard,
  StaffEvaluationForm,
} from "./ResidentAssessmentViews";
import ResidentExams from "./ResidentExams";
import NotificationPreferences from "./NotificationPreferences";
import AssessmentInbox from "./AssessmentInbox";
import SupportMailbox from "./SupportMailbox";
import { mailboxRequest, mailboxPages } from "../mailbox";
import MonthlyPushSettings from "./MonthlyPushSettings";
import PushDestination from "./PushDestination";
import { buildAssessmentInbox } from "../assessmentInbox";
import AdminFollowupPanel from "./AdminFollowupPanel";
import useAdminFollowup from "./useAdminFollowup";
import { HomeScreenBadgeSettings, useHomeScreenBadge } from "./HomeScreenBadge";
import ShortcutSettings from "./ShortcutSettings";
import { saveMobileShortcuts } from "../residentApi";
import AppearanceSettings from "./AppearanceSettings";
import ResidentCases from "./ResidentCases";
import ResidentConference from "./ResidentConference";
import ResidentExportCenter from "./ResidentExportCenter";
import { RoundAdmin, RoundCheckIn } from "./RoundAttendance";
import { parseRoundToken } from "../roundSchedule";
import "./journey.css";
import { bottomNav, groupNav } from "../navGroups";
import {
  BedIcon,
  BellIcon,
  BookIcon,
  CalendarIcon,
  CameraIcon,
  ChartIcon,
  ChevronIcon,
  CheckIcon,
  ClipboardIcon,
  DownloadIcon,
  FileIcon,
  HomeIcon,
  KeyIcon,
  MailIcon,
  MeetingIcon,
  MenuIcon,
  MicIcon,
  PlusIcon,
  QrIcon,
  ScanIcon,
  ScheduleIcon,
  SettingsIcon,
  UserIcon,
  VideoLibraryIcon,
  XIcon,
  LogoutIcon,
} from "../components/Icons";
import {
  parseResidentQrToken,
  ResidentQrCard,
  StaffQrScanner,
} from "./ResidentQr";

const today = () => new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: "Asia/Bangkok" }).format(new Date());
const readableDate = (value) =>
  new Intl.DateTimeFormat("th-TH", { dateStyle: "medium" }).format(
    new Date(`${value}T00:00:00`),
  );
const readableDateTime = (value) =>
  value
    ? new Intl.DateTimeFormat("th-TH", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "Asia/Bangkok",
      }).format(new Date(value))
    : "—";
const roleLabel = { admin: "Admin", staff: "Staff", resident: "Resident" };

function QueueTemplate({ request }) {
  const { code, title } = assessmentLabel(request.resident_template_definitions);
  const activity = request.procedure_or_activity?.trim();
  return <div className="rq-template">
    {code && <span className="rq-code">{code}</span>} {title}
    {activity && activity !== title && <span className="rq-activity">{activity}</span>}
  </div>;
}

function RequestQueue({ requests, profiles, onSelect, onScan }) {
  const names = new Map(profiles.map((profile) => [profile.id, profile.name]));
  const pending = requests.filter((request) => request.status === "pending");
  const residentName = request => names.get(request.resident_id) || "ไม่พบชื่อ Resident";
  const openLabel = request => `เปิดประเมิน ${residentName(request)} ${request.resident_template_definitions?.template_code || ""} ครั้งที่ ${request.attempt_number}`;
  return (
    <section className="rq-page" aria-labelledby="rq-title">
      <div className="rq-heading">
        <div>
          <h1 id="rq-title">คิวประเมิน</h1>
          <p>รอคุณประเมิน {pending.length} รายการ</p>
        </div>
        <button className="secondary-button rq-scan" type="button" onClick={onScan}><ScanIcon size={19} />สแกน QR</button>
      </div>
      {!pending.length ? (
        <div className="resident-panel empty">
          <h2>ไม่มีแบบประเมินรอดำเนินการ</h2>
          <p>เมื่อ Resident เลือกชื่อคุณและส่งแบบประเมิน รายการจะปรากฏที่นี่</p>
        </div>
      ) : (
        <div className="resident-panel rq-panel">
          <div className="resident-table-wrap queue-table">
            <table aria-label="รายการรอประเมิน">
              <thead><tr>
                <th scope="col">Resident</th>
                <th scope="col">แบบประเมินและกิจกรรม</th>
                <th scope="col">ส่งเมื่อ</th>
                <th scope="col" aria-label="เปิดประเมิน"></th>
              </tr></thead>
              <tbody>
                {pending.map(request => (
                  <tr key={request.id}>
                    <td><strong>{residentName(request)}</strong><small>ครั้งที่ {request.attempt_number}</small></td>
                    <td><QueueTemplate request={request} /></td>
                    <td>{readableDateTime(request.submitted_at)}</td>
                    <td><button type="button" className="rq-open" aria-label={openLabel(request)}
                      onClick={() => onSelect(request)}>เปิดประเมิน <ChevronIcon size={17} /></button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className="queue-cards">
            {pending.map(request => (
              <li className="queue-card" key={request.id}>
                <div className="rq-line"><strong>{residentName(request)}</strong><small>ครั้งที่ {request.attempt_number}</small></div>
                <QueueTemplate request={request} />
                <div className="rq-line">
                  <small>{readableDateTime(request.submitted_at)}</small>
                  <button type="button" className="rq-open" aria-label={openLabel(request)}
                    onClick={() => onSelect(request)}>เปิดประเมิน <ChevronIcon size={17} /></button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

function StaffDirectory({ staffDirectory, onInvite, busyEmail }) {
  return (
    <section className="resident-panel">
      <div className="section-heading">
        <h2>รายชื่อ Staff ที่อนุมัติ</h2>
        <p>
          ส่งคำเชิญได้รายบุคคล ดูผลการส่งและส่งซ้ำได้ใน “บัญชีและคำเชิญ”
        </p>
      </div>
      <div className="resident-table-wrap">
        <table>
          <thead>
            <tr>
              <th>หน่วย</th>
              <th>ชื่อ</th>
              <th>อีเมล</th>
              <th>สถานะ</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {staffDirectory.map((staff) => (
              <tr key={staff.email}>
                <td>{staff.unit_name}</td>
                <td>{staff.full_name}</td>
                <td>{staff.email}</td>
                <td>
                  {!staff.active
                    ? "ไม่เปิดใช้งาน"
                    : staff.auth_user_id
                      ? "ผูกบัญชีแล้ว"
                      : "รอส่งคำเชิญ"}
                </td>
                <td>
                  {staff.active && !staff.auth_user_id && (
                    <button
                      className="secondary-button"
                      type="button"
                      onClick={() => onInvite(staff)}
                      disabled={busyEmail === staff.email}
                    >
                      {busyEmail === staff.email ? "กำลังส่ง…" : "ส่งคำเชิญ"}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function AdminAssessmentDeletion({ workspace, onRefresh }) {
  const [reviewId, setReviewId] = useState(null);
  const residents = workspace.profiles.filter((profile) => profile.pgy);
  const [residentId, setResidentId] = useState(residents[0]?.id || "");
  const [password, setPassword] = useState("");
  const [busyId, setBusyId] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const names = useMemo(
    () =>
      new Map(
        (workspace.allProfiles || workspace.profiles).map((profile) => [
          profile.id,
          profile.name,
        ]),
      ),
    [workspace.allProfiles, workspace.profiles],
  );
  const assessments = useMemo(
    () =>
      workspace.assessments.filter(
        (assessment) => assessment.resident_id === residentId,
      ),
    [workspace.assessments, residentId],
  );

  const review = assessments.find(row => row.id === reviewId);
  async function removeAssessment(assessment) {
    if (!assessment || busyId || !password || assessment.resident_id !== residentId) return;
    setBusyId(assessment.id);
    setError("");
    setMessage("");
    try {
      await deleteResidentAssessment(
        workspace.user,
        assessment.id,
        assessment.resident_id,
        password,
      );
      setPassword("");
      setReviewId(null);
      setMessage("ลบหัตถการที่เลือกออกจากฐานข้อมูลแล้ว โดยไม่กระทบรายการอื่น");
      await onRefresh();
    } catch (nextError) {
      setError(nextError.message || "ลบหัตถการไม่สำเร็จ");
    } finally {
      setBusyId("");
    }
  }

  return (
    <section className="resident-panel admin-assessment-delete">
      <div className="section-heading">
        <h2>ลบหัตถการที่บันทึกแล้ว</h2>
        <p>
          เฉพาะ Admin · ต้องยืนยันรหัสผ่านอีกครั้งก่อนลบข้อมูลจริงจาก Supabase
        </p>
      </div>
      <div className="admin-delete-controls">
        <label>
          Resident
          <select
            value={residentId}
            onChange={(event) => {
              setResidentId(event.target.value);
              setMessage("");
              setError("");
            }}
          >
            <option value="">เลือก Resident</option>
            {residents.map((resident) => (
              <option key={resident.id} value={resident.id}>
                {resident.name} · PGY {resident.pgy}
              </option>
            ))}
          </select>
        </label>
        <label>
          รหัสผ่าน Admin เพื่อยืนยัน
          <input
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete="current-password"
          />
        </label>
      </div>
      {error && <p className="form-error">{error}</p>}
      {message && <p className="form-success">{message}</p>}
      <div className="resident-table-wrap">
        <table>
          <thead>
            <tr>
              <th>วันที่</th>
              <th>แบบประเมิน</th>
              <th>กิจกรรม/หัตถการ</th>
              <th>ผู้ประเมิน</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {assessments.map((assessment) => (
              <tr key={assessment.id}>
                <td>{readableDate(assessment.assessment_date)}</td>
                <td>
                  {assessment.resident_template_definitions?.template_code} ·{" "}
                  {assessment.resident_template_definitions?.title}
                </td>
                <td>{assessment.procedure_or_activity || "—"}</td>
                <td>{names.get(assessment.evaluator_id) || "—"}</td>
                <td>
                  <button
                    className="danger-button"
                    type="button"
                    onClick={() => { setError(""); setReviewId(assessment.id); }}
                    disabled={!password || Boolean(busyId)}
                  >
                    {busyId === assessment.id ? "กำลังลบ…" : "ลบรายการนี้"}
                  </button>
                </td>
              </tr>
            ))}
            {residentId && !assessments.length && (
              <tr>
                <td className="table-empty" colSpan="5">
                  Resident คนนี้ยังไม่มีผลการประเมินที่บันทึกแล้ว
                </td>
              </tr>
            )}
            {!residentId && (
              <tr>
                <td className="table-empty" colSpan="5">
                  กรุณาเลือก Resident
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {review && <ActionDialog title="ลบผลประเมินนี้ถาวรหรือไม่" danger
        details={[
          ["Resident", names.get(review.resident_id)], ["แบบประเมิน", review.resident_template_definitions?.template_code || "EPA/PBA"],
          ["กิจกรรม", review.procedure_or_activity || review.resident_template_definitions?.title],
          ["วันที่", readableDate(review.assessment_date)], ["ผู้ประเมิน", names.get(review.evaluator_id)],
        ]}
        busy={Boolean(busyId)} pending="กำลังลบ…" cancel="กลับไปตรวจ" confirm="ลบผลถาวร"
        onCancel={()=>setReviewId(null)} onConfirm={()=>removeAssessment(review)} error={error}>
        <p>คะแนน ผลประเมิน และข้อมูลที่เชื่อมโยงจะถูกลบออกจากฐานข้อมูลและย้อนกลับไม่ได้</p>
      </ActionDialog>}
    </section>
  );
}

function HistoricalAssessmentEntry({ workspace, onRefresh }) {
  const residents = workspace.profiles.filter((profile) => profile.pgy);
  const staff = workspace.registeredStaff || [];
  const [templateId, setTemplateId] = useState(workspace.templates[0]?.id || "");
  const [residentId, setResidentId] = useState(residents[0]?.id || "");
  const [evaluatorId, setEvaluatorId] = useState(staff[0]?.user_id || "");
  const [date, setDate] = useState(today());
  const [activity, setActivity] = useState("");
  const [context, setContext] = useState("");
  const [outcome, setOutcome] = useState("");
  const [comment, setComment] = useState("");
  const [scores, setScores] = useState({});
  const [comments, setComments] = useState({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const template = workspace.templates.find((item) => item.id === templateId);

  async function submit(event) {
    event.preventDefault();
    if (!template || !residentId || !evaluatorId || !activity.trim() || !outcome)
      return setError("กรุณาระบุ Resident, Staff ผู้ประเมิน, กิจกรรม และผลสรุป");
    if (template.criteria.some((criterion) => !scores[criterion.id]))
      return setError("กรุณากรอกคะแนนทุกเกณฑ์ของแบบประเมิน");
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await recordHistoricalAssessment({
        templateId,
        residentId,
        evaluatorId,
        date,
        activity,
        context,
        outcome,
        comment,
        scores: template.criteria.map((criterion) => ({
          criterionId: criterion.id,
          score: scores[criterion.id],
          comment: comments[criterion.id] || "",
        })),
      });
      setActivity("");
      setContext("");
      setOutcome("");
      setComment("");
      setScores({});
      setComments({});
      setMessage("บันทึกผล EPA/PBA ย้อนหลังแล้ว โดยคง Staff ผู้ประเมินเดิมไว้");
      await onRefresh();
    } catch (nextError) {
      setError(nextError.message || "บันทึก EPA/PBA ย้อนหลังไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="resident-panel assessment-form historical-assessment" onSubmit={submit}>
      <div className="section-heading">
        <h2>บันทึก EPA/PBA ย้อนหลัง</h2>
        <p>Admin เป็นผู้นำเข้า แต่ระบบจะแสดง Staff ที่เลือกเป็นผู้ประเมินเดิม</p>
      </div>
      {!residents.length || !staff.length || !template ? (
        <p className="form-error">ต้องมี Resident, Staff ที่ลงทะเบียน และ catalog EPA/PBA ก่อนบันทึกรายการย้อนหลัง</p>
      ) : <>
        <div className="resident-form-grid">
          <AssessmentSearchSelect
            label="Resident"
            placeholder="ค้นหาชื่อหรือชั้นปี"
            value={residentId}
            disabled={busy}
            options={residents.map((resident) => ({
              value: resident.id,
              label: `${resident.name} · PGY ${resident.pgy}`,
            }))}
            onChange={setResidentId}
          />
          <AssessmentSearchSelect
            label="Staff ผู้ประเมินเดิม"
            placeholder="ค้นหาชื่อหรือหน่วย Staff"
            value={evaluatorId}
            disabled={busy}
            options={staff.map((person) => ({
              value: person.user_id,
              label: [person.full_name, person.unit_name].filter(Boolean).join(" · "),
            }))}
            onChange={setEvaluatorId}
          />
          <label>วันที่ประเมิน<input type="date" value={date} max={today()} onChange={(event) => setDate(event.target.value)} required /></label>
          <AssessmentSearchSelect
            label="แบบประเมิน"
            placeholder="ค้นหารหัสหรือชื่อแบบประเมิน"
            value={templateId}
            disabled={busy}
            options={workspace.templates.map((item) => ({
              value: item.id,
              label: `${item.template_code} · ${item.title}`,
            }))}
            onChange={(id) => {
              if (id === templateId) return;
              setTemplateId(id);
              setScores({});
              setComments({});
              setOutcome("");
            }}
          />
          <label className="wide">กิจกรรม/หัตถการ<input value={activity} maxLength="240" onChange={(event) => setActivity(event.target.value)} required /></label>
          <label className="wide">บริบททางคลินิก (ถ้ามี)<textarea value={context} maxLength="500" onChange={(event) => setContext(event.target.value)} /></label>
          <OutcomeSelect template={template} value={outcome} onChange={setOutcome} label="ผลสรุป" />
          <label>ความเห็นเพิ่มเติม (ถ้ามี)<textarea value={comment} maxLength="2000" onChange={(event) => setComment(event.target.value)} /></label>
        </div>
        <ScoreLegend template={template} />
        <ScoreGrid template={template} scores={scores} onScore={(id, value) => setScores((current) => ({ ...current, [id]: value }))} comments={comments} onComment={(id, value) => setComments((current) => ({ ...current, [id]: value }))} />
        {error && <p className="form-error" role="alert">{error}</p>}
        {message && <p className="form-success" role="status">{message}</p>}
        <button className="primary-button" disabled={busy}>{busy ? "กำลังบันทึก…" : "บันทึกผล EPA/PBA ย้อนหลัง"}</button>
      </>}
    </form>
  );
}

const adminAssessmentPages = {
  catalog: "คลังแบบประเมิน",
  grants: "เพิ่มครั้งประเมิน",
  progress: "ความคืบหน้าและ Excel",
  historical: "บันทึกย้อนหลัง",
  deletion: "ลบผลประเมิน",
};

function Admin({ workspace, onRefresh, accountRoster, onReloadRoster, initialAccount }) {
  const [adminPage, setAdminPage] = useState("accounts");
  const [accountSummary, setAccountSummary] = useState("");
  const [addingAccount, setAddingAccount] = useState(false);
  const [assessmentPage, setAssessmentPage] = useState("catalog");
  const [historicalOpened, setHistoricalOpened] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busyEmail, setBusyEmail] = useState("");
  // A double click must not send two invitations (the second one falls back
  // to a password-reset email). The ref blocks clicks before React re-renders.
  const [formBusy, setFormBusy] = useState("");
  const formBusyRef = useRef("");
  const [account, setAccount] = useState({
    fullName: "",
    email: "",
    role: "resident",
    pgy: "1",
    unitName: "",
  });
  const [assignment, setAssignment] = useState({ staffId: "", residentId: "" });
  const directoryStaffIds = new Set(workspace.staffDirectory.filter(row => row.active).map(row => row.auth_user_id));
  const staffOptions = (accountRoster || [])
    .filter(person => person.active && person.role === "staff" && directoryStaffIds.has(person.user_id))
    .map(person => ({ value: person.user_id, label: [person.full_name, person.unit_name, person.email].filter(Boolean).join(" · ") }));
  const residentOptions = (accountRoster || [])
    .filter(person => person.active && person.role === "resident")
    .map(person => ({ value: person.user_id, label: [person.full_name, person.pgy && `PGY ${person.pgy}`, person.email].filter(Boolean).join(" · ") }));
  const canAssign = staffOptions.some(person => person.value === assignment.staffId) &&
    residentOptions.some(person => person.value === assignment.residentId);
  async function sync() {
    setSyncing(true);
    setError("");
    try {
      await syncSourceTemplates({
        includePerYear: workspace.templates.some((item) => "max_attempts_per_year" in item),
      });
      await onRefresh();
      setMessage("ซิงก์ EPA/PBA source สำเร็จ");
    } catch (nextError) {
      setError(nextError.message);
    } finally {
      setSyncing(false);
    }
  }
  async function addAccount(event) {
    event.preventDefault();
    if (formBusyRef.current) return;
    formBusyRef.current = "account";
    setFormBusy("account");
    setError("");
    try {
      const result = await provisionAccount({
        ...account,
        pgy: Number(account.pgy),
      });
      setMessage("");
      (result.linkedExistingAccount && result.setupMailStatus !== "sent" ? setError : setMessage)(accountProvisionMessage(result));
      setAddingAccount(false);
      setAccount({
        fullName: "",
        email: "",
        role: "resident",
        pgy: "1",
        unitName: "",
      });
      await onRefresh();
    } catch (nextError) {
      setError(nextError.message);
    } finally {
      formBusyRef.current = "";
      setFormBusy("");
    }
  }
  async function assign(event) {
    event.preventDefault();
    if (formBusyRef.current) return;
    if (!canAssign) return;
    formBusyRef.current = "assign";
    setFormBusy("assign");
    setError("");
    try {
      await saveAssignment(assignment.staffId, assignment.residentId);
      setMessage("บันทึกการมอบหมาย Staff แล้ว");
      await onRefresh();
    } catch (nextError) {
      setError(nextError.message);
    } finally {
      formBusyRef.current = "";
      setFormBusy("");
    }
  }
  async function invite(staffMember) {
    setBusyEmail(staffMember.email);
    setError("");
    try {
      const result = await inviteStaff(staffMember.email);
      setMessage("");
      (result.linkedExistingAccount && result.setupMailStatus !== "sent" ? setError : setMessage)(`${staffMember.full_name} · ${accountProvisionMessage(result)}`);
      await onRefresh();
    } catch (nextError) {
      setError(nextError.message);
    } finally {
      setBusyEmail("");
    }
  }
  return (
    <>
      <div className="admin-workspace-heading">
        <div>
          <h1>{{ accounts: "จัดการบัญชี", staff: "รายชื่อและมอบหมาย Staff", assessment: "จัดการ EPA / PBA" }[adminPage]}</h1>
          {adminPage === "accounts" && <p className="account-counts" role="status">{accountSummary}</p>}
        </div>
        {adminPage === "accounts" && accountSummary && <button type="button" className="primary-button"
          aria-expanded={addingAccount} aria-controls="admin-add-account" disabled={Boolean(formBusy)}
          onClick={() => setAddingAccount(open => !open)}>
          {addingAccount ? <><XIcon size={17} /> ปิดฟอร์ม</> : <><PlusIcon size={17} /> เพิ่มบัญชี</>}
        </button>}
      </div>
      <nav className="admin-workspace-tabs" aria-label="ส่วนงาน Admin">
        {Object.entries({
          accounts: "บัญชีและคำเชิญ",
          staff: "มอบหมาย Staff",
          assessment: "EPA / PBA",
        }).map(([id, label]) => <button key={id} type="button" aria-pressed={adminPage === id}
          disabled={Boolean(formBusy || busyEmail || syncing)}
          onClick={() => { setAdminPage(id); setAddingAccount(false); setMessage(""); setError(""); }}>{label}</button>)}
      </nav>
      {(message || error) && <p className={error ? "form-error" : "form-success"} role={error ? "alert" : "status"}>{error || message}</p>}
      {adminPage === "assessment" && <>
        <nav className="resident-panel admin-workspace-nav admin-assessment-nav" aria-label="หน้าย่อยการจัดการ EPA/PBA">
          {Object.entries(adminAssessmentPages).map(([id, label]) => (
            <button key={id} type="button" aria-pressed={assessmentPage === id}
              className={assessmentPage === id ? "primary-button" : "secondary-button"}
              disabled={syncing}
              onClick={() => {
                setAssessmentPage(id);
                if (id === "historical") setHistoricalOpened(true);
                setMessage("");
                setError("");
              }}>{label}</button>
          ))}
        </nav>
        {assessmentPage === "catalog" && <section className="resident-panel admin-summary">
          <div>
            <h2>คลังแบบประเมิน EPA/PBA</h2>
            <p>{workspace.templates.length} แบบประเมิน · สร้างจากไฟล์ใน EPA/ และ PBA/ เท่านั้น</p>
          </div>
          <button type="button" className="primary-button" onClick={sync} disabled={syncing}>
            {syncing ? "กำลังซิงก์…" : "ซิงก์ source catalog"}
          </button>
        </section>}
        {(assessmentPage === "grants" || assessmentPage === "progress") &&
          workspace.user.role === "admin" && <AdminAttemptPages workspace={workspace} page={assessmentPage} />}
        {historicalOpened && <div hidden={assessmentPage !== "historical"}>
          <HistoricalAssessmentEntry workspace={workspace} onRefresh={onRefresh} />
        </div>}
        {assessmentPage === "deletion" && <AdminAssessmentDeletion workspace={workspace} onRefresh={onRefresh} />}
      </>}
      {adminPage === "accounts" && <>
        <section id="admin-add-account" className="resident-panel admin-add-account" hidden={!addingAccount || !accountSummary}>
          <h2>เพิ่มบัญชี Resident / Staff / Admin</h2>
          <form onSubmit={addAccount}>
          <label>
            ชื่อ–นามสกุล
            <input
              value={account.fullName}
              onChange={(event) =>
                setAccount({ ...account, fullName: event.target.value })
              }
              required
            />
          </label>
          <label>
            อีเมล
            <input
              type="email"
              value={account.email}
              onChange={(event) =>
                setAccount({ ...account, email: event.target.value })
              }
              required
            />
          </label>
          <label>
            บทบาท
            <select
              value={account.role}
              onChange={(event) =>
                setAccount({ ...account, role: event.target.value })
              }
            >
              <option value="resident">Resident</option>
              <option value="staff">Staff</option>
              <option value="admin">Admin</option>
            </select>
          </label>
          {account.role === "resident" && (
            <label>
              PGY
              <select
                value={account.pgy}
                onChange={(event) =>
                  setAccount({ ...account, pgy: event.target.value })
                }
              >
                {[1, 2, 3, 4].map((year) => (
                  <option key={year} value={year}>
                    PGY {year}
                  </option>
                ))}
              </select>
            </label>
          )}
          {account.role === "staff" && (
            <label>
              หน่วย
              <input
                value={account.unitName}
                onChange={(event) =>
                  setAccount({ ...account, unitName: event.target.value })
                }
                minLength="2"
                maxLength="80"
                required
              />
            </label>
          )}
          <button className="primary-button" disabled={Boolean(formBusy)}>
            {formBusy === "account" ? "กำลังส่งคำเชิญ…" : "ส่งคำเชิญ"}
          </button>
        </form>
        </section>
        <AdminAccounts onSummaryChange={setAccountSummary} userId={workspace.user.id} onRefresh={onRefresh} refreshKey={workspace}
          initialAccount={initialAccount} onInviteChange={onReloadRoster} />
      </>}
      {adminPage === "staff" && <>
        <form className="resident-panel admin-assignment-form" onSubmit={assign}>
          <h2>มอบหมาย Staff</h2>
          {!accountRoster && <div role="status">กำลังรอรายชื่อบัญชีสำหรับมอบหมาย
            <button type="button" className="text-button" onClick={onReloadRoster}>โหลดรายชื่อใหม่</button>
          </div>}
          <AssessmentSearchSelect label="Staff" options={staffOptions} value={assignment.staffId}
            placeholder="เลือก Staff หรือค้นหาชื่อ หน่วย อีเมล"
            onChange={staffId => setAssignment(current => ({ ...current, staffId }))} disabled={!accountRoster || Boolean(formBusy)} />
          <AssessmentSearchSelect label="Resident" options={residentOptions} value={assignment.residentId}
            placeholder="เลือก Resident หรือค้นหาชื่อ PGY อีเมล"
            onChange={residentId => setAssignment(current => ({ ...current, residentId }))} disabled={!accountRoster || Boolean(formBusy)} />
          <button className="primary-button" disabled={!canAssign || Boolean(formBusy)}>
            {formBusy === "assign" ? "กำลังบันทึก…" : "บันทึกการมอบหมาย"}
          </button>
        </form>
      <StaffDirectory
        staffDirectory={workspace.staffDirectory}
        onInvite={invite}
        busyEmail={busyEmail}
      />
      </>}
    </>
  );
}

function NavBadge({ count }) {
  if (!count) return null;
  return (
    <span className="nav-badge">
      {count > 99 ? "99+" : count}
      <span className="visually-hidden"> รายการ</span>
    </span>
  );
}

const navIcons = {
  home: HomeIcon,
  videos: VideoLibraryIcon,
  schedule: ScheduleIcon,
  calendar: CalendarIcon,
  accounts: KeyIcon,
  appearance: SettingsIcon,
  shortcuts: SettingsIcon,
  request: PlusIcon,
  pending: ClipboardIcon,
  scan: ScanIcon,
  dashboard: ChartIcon,
  qr: QrIcon,
  history: BookIcon,
  cases: BedIcon,
  conference: MicIcon,
  attendance: CheckIcon,
  "round-admin": MeetingIcon,
  notifications: BellIcon,
  mailbox: MailIcon,
  exams: FileIcon,
  export: DownloadIcon,
  admin: SettingsIcon,
  myspace: UserIcon,
};

// Keep Thai word groups intact when a shortcut needs a second line.
const shortcutWords = {
  "กรอกเคสรับใหม่": ["กรอกเคส", "รับใหม่"], "ดูเคสรับใหม่": ["ดูเคส", "รับใหม่"],
  "ส่งประเมิน": ["ส่ง", "ประเมิน"], "รอประเมิน": ["รอ", "ประเมิน"],
  "ผลประเมิน": ["ผล", "ประเมิน"], "เคสรับใหม่": ["เคส", "รับใหม่"],
  "ประชุมศุกร์": ["ประชุม", "ศุกร์"], "แจ้งเตือน": ["แจ้ง", "เตือน"],
  "เช็กชื่อ": ["เช็ก", "ชื่อ"], "ภาพรวม": ["ภาพ", "รวม"],
};

function ShortcutLabel({ label }) {
  const words = shortcutWords[label];
  return <span className="shortcut-label">{words
    ? words.map(word => <span key={word}>{word}</span>)
    : label}</span>;
}

const exitPrompts = {
  residentBook: {title:"ยังมีงานใน Logbook",message:"หากออกตอนนี้ งานที่ยังไม่ได้พักไว้จะหายไป",cancel:"ทำต่อ",confirm:"ออกและล้างงาน"},
  monthlyOffice: { title:"ออกจากหน้าเปิดรอบ?", message:"ตารางและทีมที่ยังไม่ได้เปิดจะหายไป", cancel:"ทำต่อ", confirm:"ออกและทิ้งร่าง" },
  monthly: { title:"ออกจากใบประเมินรายเดือน?", message:"หากออกตอนนี้ คะแนนที่ยังไม่ได้เซ็นชื่อและความเห็นที่ยังไม่ได้ส่งจะหายไป", cancel:"ประเมินต่อ", confirm:"ออกและทิ้งร่าง" },
  edited: { title:"ออกจากใบประเมินที่ยังไม่ได้ลงนาม?", message:"หากออกจากใบประเมินนี้ คะแนนและความเห็นที่กรอกไว้จะหายไป", cancel:"ประเมินต่อ", confirm:"ออกและทิ้งที่กรอก" },
  request: { title:"ทิ้งคำขอประเมินหรือไม่", message:"คำขอนี้ยังไม่ได้ส่งให้ Staff หากออกจากหน้านี้ ข้อมูลที่กรอกไว้จะหายไป", cancel:"กรอกต่อ", confirm:"ทิ้งคำขอ" },
  compose: { title:"ทิ้งร่างเรื่องที่แจ้งหรือไม่", message:"เรื่องนี้ยังไม่ได้ส่งให้ทีมดูแล หากออกจากหน้านี้ ข้อมูลที่กรอกไว้จะหายไป", cancel:"เขียนต่อ", confirm:"ทิ้งร่าง" },
  reply: { title:"ทิ้งร่างคำตอบหรือไม่", message:"หากออกจากหน้านี้ ข้อความที่ยังไม่ได้ส่งจะหายไป", cancel:"เขียนต่อ", confirm:"ทิ้งร่าง" },
};

export default function ResidentPlatform({ playWelcome = false, theme = "horizon", onThemeChange, workspace, onRefresh, onLogout, renderModulePreview }) {
  const routeToken = parseResidentQrToken(window.location.pathname);
  // Read the attendance token once. RoundCheckIn clears it (and the URL) after
  // the first check-in so switching tabs or reloading never re-submits an
  // expired, rotating QR token.
  const [roundToken, setRoundToken] = useState(() => parseRoundToken(window.location.pathname));
  const [mailboxThread,setMailboxThread] = useState(() => mailboxEnabled ? new URLSearchParams(location.search).get("mailboxThread") : null);
  const [mailboxSource,setMailboxSource] = useState("");
  const [mailSupport,setMailSupport] = useState(null);
  useEffect(() => {
    if (!mailboxEnabled || workspace.user.role !== "admin") return;
    let live = true;
    mailboxRequest("access").then(v => { if(live)setMailSupport(v.support); }).catch(() => { if(live)setMailSupport(false); });
    return () => { live=false; };
  },[mailboxEnabled,workspace.user.id,workspace.user.role]);
  const [monthlyNotice, setMonthlyNotice] = useState(() => new URLSearchParams(location.search).get("monthlyNotice"));
  const [pushJob,setPushJob] = useState(() => new URLSearchParams(location.search).get("pushEvent"));
  const [calendarTarget,setCalendarTarget] = useState(null);
  const initialTab = new URLSearchParams(location.search).has("fridayControl") ? "conference" : pushJob ? "push-event" : mailboxThread ? "mailbox" : monthlyNotice ? "monthly-notice" :
    workspace.user.role !== "admin" && roundToken ? "attendance" : workspace.user.role === "staff" && routeToken ? "scan" : "home";
  const [seatStatus, setSeatStatus] = useState(null);
  const [currentConference, setCurrentConference] = useState(null);
  const [conferenceRefresh, setConferenceRefresh] = useState(0);
  useEffect(() => {
    if (workspace.user.role === "admin") return;
    let active = true;
    let request = 0;
    const refresh = async () => {
      const current = ++request;
      try {
        const next = await loadMyCurrentConference();
        if (active && current === request) setCurrentConference(next);
      } catch { /* Attendance stays available if the status request fails. */ }
    };
    refresh();
    const timer = window.setInterval(() => { if (!document.hidden) refresh(); }, 30000);
    const onVisible = () => { if (!document.hidden) refresh(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => { active = false; window.clearInterval(timer); document.removeEventListener("visibilitychange", onVisible); };
  }, [workspace.user.id, workspace.user.role, conferenceRefresh]);
  useEffect(() => {
    if (!currentConference?.effective_end) return;
    const timeout = window.setTimeout(() => setCurrentConference(null),
      Math.max(0, new Date(currentConference.effective_end).getTime() - Date.now()));
    return () => window.clearTimeout(timeout);
  }, [currentConference]);

  const [iphoneToolbar] = useState(() => iphoneHomeScreen(window));
  const [page, setTab] = useState(initialTab);
  const [showQr, setShowQr] = useState(false);
  const fromMySpace = page === "myspace-requests" || page === "pending-requests";
  const submittedRequestsLink = useRef(null);
  const tab = fromMySpace ? "request" : page === "monthly-notice" ? "myspace" : page;
  const [quickAttendanceScan, setQuickAttendanceScan] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [expanded, setExpanded] = useState("การประเมิน");
  const [helpOpen, setHelpOpen] = useState(false);
  const bottomBar = useRef(null);
  useLayoutEffect(() => {
    const bar = bottomBar.current;
    const shell = bar.parentElement;
    const observer = new ResizeObserver(([entry]) => {
      if (entry.contentRect.height) {
        shell.style.setProperty("--bottom-nav-height", Math.ceil(entry.contentRect.height + bar.clientTop) + "px");
      } else {
        shell.style.removeProperty("--bottom-nav-height");
      }
    });
    observer.observe(bar);
    return () => observer.disconnect();
  }, []);
  const menuTrigger = useRef(null);
  const closeMenuButton = useRef(null);
  const [mobileMenu, setMobileMenu] = useState(() => window.matchMedia("(max-width: 900px)").matches);
  useEffect(() => {
    const media = window.matchMedia("(max-width: 900px)");
    const change = () => { setMobileMenu(media.matches); if (!media.matches) setMenuOpen(false); };
    media.addEventListener("change", change);
    return () => media.removeEventListener("change", change);
  }, []);
  const drawerOpen = menuOpen && mobileMenu;
  useLayoutEffect(() => {
    if (drawerOpen) closeMenuButton.current?.focus();
    else if (menuTrigger.current) {
      menuTrigger.current.focus({ preventScroll: true });
      menuTrigger.current = null;
    }
  }, [drawerOpen]);
  function openMenu(event) {
    menuTrigger.current = event.currentTarget;
    setMenuOpen(true);
  }
  const [selectedRequest, setSelectedRequest] = useState(null);
  const bookPause = useRef(null);
  const exitState = useRef("");
  const [pendingExit, setPendingExit] = useState(null);
  function guardExit(next) {
    if (exitState.current === "saving") return;
    const prompt = exitPrompts[exitState.current];
    if (!prompt) return next();
    setMenuOpen(false);
    setPendingExit({ prompt, next });
  }
  const [historyFocus, setHistoryFocus] = useState("completed");
  const [presentCase, setPresentCase] = useState(null);
  const [linkedAccount, setLinkedAccount] = useState(null);
  const [inboxDestination, setInboxDestination] = useState(null);
  const [personalInboxOpen, setPersonalInboxOpen] = useState(false);
  const [readReceipts, setReadReceipts] = useState(() => new Map());
  const [readError, setReadError] = useState("");
  const inboxItems = useMemo(() => buildAssessmentInbox(workspace, workspace.notifications, readReceipts), [workspace, readReceipts]);
  const unreadCount = inboxItems.filter(item => item.isUnread).length;
  const showSwitcher = canSwitch(workspace.user.role, systems.student.url);
  const isAdmin = workspace.user.role === "admin";
  const { worklist, refresh: refreshFollowup } = useAdminFollowup(renderModulePreview ? null : workspace);
  const overview = useOverview(isAdmin && !renderModulePreview ? workspace.user.id : null, tab === "home");
  const notificationsOpen = tab === "notifications";
  const personalInboxVisible = notificationsOpen && (!isAdmin || personalInboxOpen);
  const refreshWorkspace = useRef(onRefresh);
  useEffect(() => { refreshWorkspace.current = onRefresh; }, [onRefresh]);
  useEffect(() => {
    if (!personalInboxVisible || renderModulePreview) return;
    const refreshVisible = () => { if (!document.hidden) void refreshWorkspace.current?.(); };
    refreshVisible();
    document.addEventListener("visibilitychange", refreshVisible);
    return () => document.removeEventListener("visibilitychange", refreshVisible);
  }, [personalInboxVisible, renderModulePreview]);
  const bellCount = isAdmin ? worklist.count : unreadCount;
  const deviceBadge = useHomeScreenBadge(workspace.user.id, bellCount);
  useEffect(() => {
    if (notificationsOpen && isAdmin) refreshFollowup();
  }, [notificationsOpen, isAdmin, refreshFollowup]);
  const historyTitle = {
    resident: "ผลการประเมินของฉัน",
    staff: "ประวัติการประเมิน",
    admin: "ผลการประเมินของ Resident",
  }[workspace.user.role];
  const examsTitle = {
    resident: "ผลการสอบของฉัน", staff: "ผลการสอบ", admin: "การสอบ",
  }[workspace.user.role];
  const casesTitle = isAdmin ? "เคสรับใหม่" : workspace.user.role === "resident" ? "กรอกเคสรับใหม่" : "ดูเคสรับใหม่";
  const conferenceTitle = isAdmin ? "ประชุมวันศุกร์" : "เตรียมนำเสนอเคสวันศุกร์";
  const nav = [
    ["home", "หน้าแรก"],
    ["dashboard", workspace.user.role === "resident" ? "รายละเอียด EPA / PBA" : "ภาพรวม EPA / PBA"],
    ["history", historyTitle],
  ];
  if (workspace.user.role === "resident")
    nav.unshift(["request", "ส่งแบบประเมิน"]);
  if (workspace.user.role === "resident") nav.splice(2, 0, ["qr", "QR ของฉัน"]);
  if (workspace.user.role === "resident") nav.push(["myspace", "My Space"]);
  if (workspace.user.role === "staff")
    nav.unshift(["pending", "รอประเมิน"], ["scan", "สแกน QR"]);
  if (workspace.user.role === "resident" || workspace.user.role === "staff")
    nav.push(["attendance", "เช็กชื่อ / เข้าห้องประชุม"]);
  nav.push(["cases", casesTitle], ["conference", conferenceTitle]);
  nav.push(["calendar", "ปฏิทินกิจกรรม"], ["notifications", "การแจ้งเตือน"]);
  if (mailboxEnabled && (workspace.user.role !== "admin" || mailSupport)) nav.push(["mailbox",mailSupport ? "กล่องร่วมทีมดูแล" : "แจ้งปัญหา / ติดต่อ Admin"]);
  // Counts that need action are badges, not part of the label.
  if (workspace.user.role !== "resident") nav.push(["monthly", "ประเมินรายเดือน"]);
  if (rcstEnabled && workspace.user.role === "admin") nav.push(["rcst", "RCST Logbook"]);
  if (workspace.user.role === "admin") nav.push(["elective", "ประเมิน Elective ภายนอก"]);
  const badges = {
    notifications: bellCount,
    pending:
      workspace.user.role === "staff"
        ? workspace.requests.filter((item) => item.status === "pending").length
        : 0,
  };

  if (workspace.user.role === "admin")
    nav.push(["round-admin", "MM & Grand Round"], ["exams", examsTitle], ["export", "Export ข้อมูล"], ["admin", "จัดการระบบ"]);
  else
    nav.push(["exams", examsTitle]);
  if (isAdmin) nav.push(["videos", "คลังวิดีโอ"], ["schedule", SCHEDULE_TITLE], ["accounts", "บัญชีที่เชื่อมต่อ"]);
  else nav.push(["schedule", SCHEDULE_TITLE]);
  if (onThemeChange) nav.push(["appearance", "ตั้งค่าการแสดงผล"]);
  const canCustomize = workspace.user.role === "resident" || workspace.user.role === "staff";
  if (canCustomize) nav.push(["shortcuts", "จัดเมนูลัด"]);
  const [savedShortcuts, setSavedShortcuts] = useState(workspace.user.shortcuts);
  // Contact stays next to Help even when every section is collapsed.
  const groups = groupNav(nav, workspace.user.role)
    .map(([name, items]) => [name, items.filter(([id]) => id !== "mailbox")])
    .filter(([, items]) => items.length);
  const sidebarTab = workspace.user.role === "resident" && ["history", "dashboard", "exams"].includes(tab) ? "myspace" : tab;
  const activeGroup = groups.find(([, items]) => items.some(([id]) => id === tab))?.[0];
  useLayoutEffect(() => {
    if (!isAdmin && activeGroup && activeGroup !== "ทางลัด") setExpanded(activeGroup);
  }, [tab, activeGroup, drawerOpen, isAdmin]);
  const quickNav = bottomNav(workspace.user.role, nav, savedShortcuts);
  const titles = {
    rcst: "RCST Logbook",
    elective: "ประเมิน Elective ภายนอก",
    shortcuts: "จัดเมนูลัด",
    home: "Resident Corner",
    myspace: "My Space",
    videos: "คลังวิดีโอ",
    calendar: "ปฏิทินสอบและกิจกรรม",
    schedule: SCHEDULE_TITLE,
    accounts: "บัญชีที่เชื่อมต่อ",
    appearance: "ตั้งค่าการแสดงผล",
    dashboard: "Dashboard การประเมิน",
    request: fromMySpace ? "คำขอประเมินที่ส่ง" : "ส่งแบบประเมิน EPA/PBA",
    pending: "คิวประเมิน",
    scan: "สแกน QR ประชุมหรือประเมิน",
    qr: "QR ของฉัน",
    history: historyTitle,
    notifications: "การแจ้งเตือน",
    "push-event": "การแจ้งเตือน",
    mailbox: mailSupport ? "กล่องร่วมทีมดูแล" : "แจ้งปัญหา",
    export: "Export ข้อมูลการประเมิน",
    admin: "จัดการระบบ Resident",
    attendance: "เช็กชื่อ / เข้าห้องประชุม",
    "round-admin": "MM & Grand Round",
    exams: examsTitle,
    cases: casesTitle,
    conference: conferenceTitle,
  };
  const readNotification = useCallback(async (ids) => {
    setReadError("");
    try {
      const saved = await markNotificationRead(ids, workspace.user.id);
      setReadReceipts(previous => {
        const next = new Map(previous);
        for (const row of saved) next.set(row.id, row.read_at);
        return next;
      });
    } catch {
      setReadError("บันทึกสถานะอ่านแล้วไม่สำเร็จ กรุณาลองอีกครั้ง");
    }
  }, [workspace.user.id]);
  function selectMailboxThread(id) {
    const url = new URL(window.location.href);
    if (id) url.searchParams.set("mailboxThread",id); else url.searchParams.delete("mailboxThread");
    window.history.replaceState(window.history.state,"",url);
    setMailboxThread(id); setMailboxSource("");
  }
  function openInboxItem(item) {
    if (mailboxEnabled && item.mailboxThreadId) {
      goTo("mailbox"); selectMailboxThread(item.mailboxThreadId); return;
    }
    if (item.monthlyNoticeId) {
      const url = new URL(window.location.href);
      url.searchParams.set("monthlyNotice", item.monthlyNoticeId);
      window.history.replaceState(window.history.state, "", url);
      setMonthlyNotice(item.monthlyNoticeId);
      setTab("monthly-notice");
      scrollPageToTop();
    } else if (item.request) {
      openScannedRequest(item.request);
      setInboxDestination({ requestId: item.request.id });
    } else if (item.assessmentId) {
      goTo("history");
      setHistoryFocus("completed");
      setInboxDestination({ assessmentId: item.assessmentId });
    }
  }
  function goTo(id, startAttendanceScan = false) {
    if (page === "monthly" && id === page) { setMenuOpen(false); return; }
    // QR and a repeat tap keep the same draft mounted.
    if ((page === "request" && (id === "qr" || id === "request")) ||
        (page === "mailbox" && id === "mailbox" && !mailboxThread)) {
      return openPage(id, startAttendanceScan);
    }
    guardExit(() => openPage(id, startAttendanceScan));
  }
  function resolvePush(target) {
    if (target.kind==="friday_qr") {
      openPage("attendance",false);
    } else if (["grand_7","grand_3"].includes(target.kind)) {
      openPage("calendar",false); setCalendarTarget(target);
    } else if (["epa_request","epa_reminder"].includes(target.kind)) {
      const request=workspace.requests.find(r=>r.id===target.request && r.staff_id===workspace.user.id && r.status==="pending");
      if (!request || !workspace.templates.some(t=>t.id===request.template_id)) return false;
      openPage("pending",false); setSelectedRequest(request); setInboxDestination({requestId:request.id});
    } else if (target.kind==="epa_result") {
      if (!workspace.assessments.some(a=>a.id===target.assessment && a.resident_id===workspace.user.id)) return false;
      openPage("history",false); setHistoryFocus("completed"); setInboxDestination({assessmentId:target.assessment});
    } else return false;
    return true;
  }
  function openPage(id, startAttendanceScan) {
    if (isAdmin && overview.tests && id !== "home") {
      setMenuOpen(false);
      window.alert("กำลังดูบัญชีทดสอบ กรุณากลับไปเลือก Resident จริงที่หน้าแรกก่อนเปิดงาน");
      return;
    }
    if (pushJob) {
      const url=new URL(location.href); url.searchParams.delete("pushEvent");
      window.history.replaceState(window.history.state,"",url); setPushJob(null);
    }
    setCalendarTarget(null);
    if (mailboxThread) selectMailboxThread(null);
    setMailboxSource("");
    if (monthlyNotice) {
      const url = new URL(window.location.href);
      url.searchParams.delete("monthlyNotice");
      window.history.replaceState(window.history.state, "", url);
      setMonthlyNotice(null);
    }
    if (id === "qr" && page === "request" && workspace.user.role === "resident") {
      setMenuOpen(false);
      setShowQr(true);
      return;
    }
    if (id !== "myspace-requests") scrollPageToTop();
    setLinkedAccount(null);
    setInboxDestination(null);
    setQuickAttendanceScan(startAttendanceScan && !currentConference);
    if (id === "conference" && tab !== "conference") setPresentCase(null);
    setTab(id);
    setSelectedRequest(null);
    setMenuOpen(false);
  }
  function returnToMySpace() {
    if (page === "pending-requests") return goTo("home");
    goTo("myspace");
    requestAnimationFrame(() => submittedRequestsLink.current?.focus());
  }
  const openScannedRequest = (request) => {
    setSelectedRequest(request);
    setTab("pending");
  };
  function scrollPageToTop() {
    requestAnimationFrame(() => window.scrollTo({ top: 0, behavior: "instant" }));
  }
  const navigate = (id) => {
    if (!nav.some(([allowed]) => allowed === id)) return;
    goTo(id);
  };
  function startGuide(id, start) {
    if (!nav.some(([allowed]) => allowed === id)) return;
    if (page === id) return start();
    guardExit(() => {
      openPage(id, false);
      start();
    });
  }
  function openFollowupAccount(id, followupIntent) {
    const account = worklist.accounts?.find(row => row.user_id === id);
    if (isAdmin && account) {
      goTo("admin");
      setLinkedAccount({ ...account, followupIntent });
    }
  }
  // These pages own their h1, summary and actions. Keep the shared heading for
  // the separate request list, opened forms and other roles' history views.
  const customHeading = tab === "attendance" || (isAdmin && tab === "home") || tab === "myspace" || tab === "cases" || tab === "calendar" ||
    tab === "admin" || (tab === "pending" && !selectedRequest) ||
    (tab === "request" && !fromMySpace) ||
    (workspace.user.role === "resident" && (tab === "home" || tab === "history"));
  const playLogo = playWelcome && tab === "home";
  const personalInbox = <AssessmentInbox workspace={workspace} items={inboxItems} receipts={readReceipts}
    onRead={readNotification} onOpen={openInboxItem} readError={readError} embedded={isAdmin} />;
  return (
    <div className="resident-app app-shell-v2 corner-shell" data-workspace-theme={theme} data-admin-v2={isAdmin || undefined} data-iphone-toolbar={iphoneToolbar || undefined}>
      <aside className={`app-sidebar${menuOpen ? " open" : ""}`} aria-label="เมนูหลัก" inert={mobileMenu && !drawerOpen}
        onKeyDown={event => { if (drawerOpen && event.key === "Escape") { event.stopPropagation(); setMenuOpen(false); } }}>
        {isAdmin ? <AdminNavigation key={workspace.user.id + "/" + mobileMenu} user={workspace.user}
          nav={nav} tab={tab} badges={{...badges,...overview.badges}} navIcons={navIcons}
          mobile={mobileMenu} visible={!mobileMenu || drawerOpen} closeRef={closeMenuButton}
          close={()=>setMenuOpen(false)} help={()=>{setMenuOpen(false);setHelpOpen(true)}} navigate={navigate} theme={theme}/> : <>
        <div className="app-sidebar-brand">
          <button className="corner-home-logo" type="button" aria-label="กลับหน้าแรก Resident Corner" onClick={() => navigate("home")}>
            <RelayMark theme={theme} play={playLogo && !mobileMenu} />
            <span className="corner-brand-copy">
              <strong>Resident Corner</strong>
              <span>ภาควิชาศัลยศาสตร์ มช.</span>
            </span>
          </button>
          <button type="button" ref={closeMenuButton} className="icon-button app-menu-close" onClick={() => setMenuOpen(false)} aria-label="ปิดเมนู"><XIcon /></button>
        </div>
        <nav className="app-nav" aria-label="เมนู Resident Corner">
          {showSwitcher && <SystemLink className="os-shortcut" to="student" onClick={() => setMenuOpen(false)}>
            <img width="24" height="24" alt="" src={studentIcon}/>ไป Logbook นศพ. <ExternalArrow/>
          </SystemLink>}
          {groups.map(([group, items]) => {
            const direct = group === "ทางลัด";
            const open = direct || expanded === group;
            const count = items.reduce((sum, [id]) => sum + (badges[id] || 0), 0);
            const region = "rc-links-" + items[0][0];
            const reveal = () => {
              setExpanded(open ? "" : group);
              requestAnimationFrame(() => document.getElementById(region)?.parentElement?.scrollIntoView({block:"nearest"}));
            };
            return <div className="app-nav-group rc-group" key={group}>
              {!direct && <button type="button" className="rc-group-toggle" aria-controls={region}
                aria-expanded={open} onClick={reveal}>
                <span>{group}</span>{!open && <NavBadge count={count}/>}
                <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true"><path d="M5 8l5 5 5-5" fill="none" stroke="currentColor" strokeWidth="2"/></svg>
              </button>}
              <div id={region} hidden={!open} className={direct ? "rc-direct" : "rc-children"}>
                {items.map(([id, label]) => {
                  const Icon = navIcons[id] || FileIcon;
                  return <button type="button" key={id} data-page={id}
                    className={sidebarTab === id ? "active" : ""} aria-current={tab === id ? "page" : sidebarTab === id ? "location" : undefined}
                    onClick={() => navigate(id)}>
                    <Icon size={19}/><span className="app-nav-label">{label}</span><NavBadge count={badges[id]}/>
                  </button>;
                })}
              </div>
            </div>;
          })}
        </nav>
        <div className="rc-support">
          <HelpTrigger onClick={() => { setMenuOpen(false); setHelpOpen(true); }} />
          {mailboxEnabled && <button type="button" className="rc-help-trigger" aria-label="แจ้งปัญหา / ติดต่อ Admin"
            aria-current={tab === "mailbox" ? "page" : undefined} onClick={() => navigate("mailbox")}><MailIcon size={18}/>แจ้งปัญหา</button>}
        </div>
        <div className="app-sidebar-foot">SERVICE · LEARNING · TRAINING<br />ห้ามบันทึกข้อมูลระบุตัวผู้ป่วย</div>
        </>}
      </aside>
      {menuOpen && <div className="app-scrim" onClick={() => setMenuOpen(false)} aria-hidden="true" />}
      <div className="app-workspace" inert={drawerOpen}>
        <div className="app-topbar">
          <button type="button" className="icon-button app-menu-button" onClick={openMenu} aria-label="เปิดเมนู" aria-expanded={menuOpen}><MenuIcon /></button>
          <div className="app-crumb"><button type="button" className="corner-home-name" aria-label="กลับหน้าแรก Resident Corner" onClick={() => navigate("home")}>
            <RelayMark theme={theme} className="corner-mobile-logo" play={playLogo && mobileMenu} /><span>Resident Corner</span>
          </button> {tab !== "home" && <span>/ {titles[tab]}</span>}</div>
          <div className="app-user">
            {showSwitcher && <SystemSwitcher current="rc"/>}
            <button type="button" className="corner-bell" onClick={() => navigate("notifications")}
              aria-label={`เปิดการแจ้งเตือน${bellCount == null ? "" : ` · ${bellCount} รายการ`}`}
              aria-current={notificationsOpen ? "page" : undefined} title={isAdmin ? "งานที่ Admin ต้องติดตาม" : "การแจ้งเตือน"}>
              <BellIcon size={22} /><NavBadge count={bellCount} />
            </button>
            {iphoneToolbar ? <IphoneToolbar key={workspace.user.id + "/" + workspace.user.role}
              user={workspace.user.name} role={roleLabel[workspace.user.role]} conference={currentConference?.conference_name}
              tab={tab} nav={nav} guardExit={guardExit} openPage={openPage} onLogout={onLogout}/> : <>
            <span className="header-user-name" title={workspace.user.name}>{workspace.user.name}</span>
            <span className="role-chip" aria-label={roleLabel[workspace.user.role]} title={roleLabel[workspace.user.role]}>
              <span className="wide-role">{roleLabel[workspace.user.role]}</span>
              <span className="compact-role">{roleLabel[workspace.user.role].slice(0, 1)}</span>
            </span>
            <button className="text-button corner-logout" type="button" onClick={() => guardExit(onLogout)} aria-label="ออกจากระบบ" title="ออกจากระบบ">
              <LogoutIcon size={20} /><span>ออกจากระบบ</span>
            </button>
            </>}
          </div>
        </div>
      {currentConference && tab !== "attendance" && !isAdmin &&
        <button className="cc-return" type="button" onClick={()=>navigate("attendance")}>
          <span>●　กลับเข้าประชุม · {currentConference.conference_name}</span>
          <strong>{seatStatus?.id===currentConference.session_id && seatStatus.available ?
            seatStatus.seat ? "ที่นั่ง "+seatStatus.seat : "ยังไม่เลือกที่นั่ง" : ""}　›</strong>
        </button>}
      <main className={tab === "conference" ? "conference-main" : undefined}>
        <WorkspaceGuide key={workspace.user.id + ":" + workspace.user.role} user={workspace.user}
          nav={nav} page={page} navigate={navigate} startGuide={startGuide} isOpen={helpOpen} onClose={() => setHelpOpen(false)} />
        {!customHeading && <div className={tab === "mailbox" && !isAdmin ? "page-heading mb-personal-title" : "page-heading"}>
          <div>
            <h1>{titles[tab]}</h1>
            {tab !== "notifications" && tab !== "push-event" && <p>
              {workspace.user.name}
              {workspace.user.pgy ? ` · PGY ${workspace.user.pgy}` : ""}
            </p>}
          </div>
        </div>}
        {!isAdmin && ["appearance", "shortcuts", "attendance", "conference"].includes(tab) &&
          <div className="journey-links" role="group" aria-label={["appearance","shortcuts"].includes(tab) ? "ตั้งค่า" : "การประชุม"}>
            {(["appearance","shortcuts"].includes(tab) ? [["appearance","การแสดงผล"],["shortcuts","เมนูลัด"]]
              : [["attendance","เช็กชื่อ / เข้าห้อง"],["conference","นำเสนอเคสวันศุกร์"]])
              .filter(([id]) => nav.some(([key]) => key === id))
              .map(([id,text]) => <button key={id} type="button" aria-pressed={tab === id}
                onClick={() => tab !== id && navigate(id)}>{text}</button>)}
          </div>}
        {tab === "home" && isAdmin ? (
          <AdminHome key={workspace.user.id} overview={overview} worklist={worklist} navigate={navigate}
            refreshFollowup={refreshFollowup} canImport={nav.some(([id])=>id==="rcst")}/>
        ) : tab === "home" ? (
          <ResidentCornerHome theme={theme} workspace={workspace} onNavigate={navigate} onOpenPendingRequests={() => goTo("pending-requests")} onOpenRequest={openScannedRequest} adminFollowupCount={worklist.count} personalUnreadCount={unreadCount} />
        ) : tab === "push-event" ? (
          <PushDestination job={pushJob} userId={workspace.user.id} onResolve={resolvePush} onOpenInbox={() => navigate("notifications")}/>
        ) : tab === "mailbox" && mailboxEnabled ? (
          workspace.user.role==="admin" && mailSupport===null ? <p role="status">กำลังเปิดกล่องร่วม…</p> :
          <SupportMailbox user={workspace.user} access={Boolean(mailSupport)} threadId={mailboxThread} source={mailboxSource}
            startNew={Boolean(mailboxSource)} onSelect={selectMailboxThread} onRead={readNotification}
            exitState={exitState} guardExit={guardExit}/>
        ) : tab === "shortcuts" && canCustomize ? (
          <ShortcutSettings role={workspace.user.role} nav={nav} current={quickNav}
            onSave={async ids => {
              await saveMobileShortcuts(workspace.user.role, ids);
              setSavedShortcuts(ids);
            }} />
        ) : tab === "appearance" ? (
          <AppearanceSettings theme={theme} onThemeChange={onThemeChange} />
        ) : tab === "calendar" ? (
          <ResidentCalendar key={workspace.user.id} user={workspace.user} onNavigate={navigate} initialEvent={calendarTarget} />
        ) : tab === "schedule" ? (
          <ResidentSchedule user={workspace.user} onNavigate={navigate} />
        ) : ["videos", "accounts"].includes(tab) ? (
          <CornerService service={tab} onNavigate={navigate} />
        ) : renderModulePreview ? renderModulePreview(tab, () => navigate("home")) : tab === "dashboard" ? (
          <ResidentDashboard
            workspace={workspace}
            onNavigate={goTo}
            onOpenRequest={openScannedRequest}
            onNavigateHistory={(focus) => {
              setHistoryFocus(focus);
              setTab("history");
            }}
          />
        ) : tab === "elective" && workspace.user.role === "admin" ? (
          <ElectiveOffice key={workspace.user.id} api={electiveApi} />
        ) : rcstEnabled && tab === "rcst" && workspace.user.role === "admin" ? (
          <RcstFern key={workspace.user.id} selectedMonth={overview.period} onMonthChange={overview.setPeriod}/>
        ) : tab === "monthly" && workspace.user.role !== "resident" ? (
          <MonthlyEvaluation selectedMonth={overview.period} onMonthChange={overview.setPeriod} userId={workspace.user.id} key={workspace.user.id} exitState={exitState} role={workspace.user.role} evaluator={workspace.user.name}/>
        ) : page === "monthly-notice" && workspace.user.role !== "resident" ? (
          <section className="resident-panel"><h2>ผลรายเดือน</h2><p>ไม่พบรายการที่เปิดได้</p></section>
        ) : tab === "myspace" && workspace.user.role === "resident" ? (
          <ResidentMySpace bookPause={bookPause} exitState={exitState} key={monthlyNotice || "myspace"} monthlyNotice={monthlyNotice} onReadNotice={readNotification}
            noticeReadError={readError}
            onNavigate={navigate}
            workspace={workspace}
            onOpenHistory={() => goTo("history")}
            onOpenRequest={() => goTo("request")}
            submittedRequestsLink={submittedRequestsLink}
            onOpenSubmittedRequests={() => goTo("myspace-requests")}
          />
        ) : tab === "cases" ? (
          <ResidentCases
            user={workspace.user}
            onPresent={(row) => {
              setPresentCase(row);
              setTab("conference");
            }}
          />
        ) : tab === "conference" ? (
          <ResidentConference key={presentCase?.id || "week"} user={workspace.user} initialCase={presentCase} />
        ) : tab === "export" ? (
          <ResidentExportCenter workspace={workspace} />
        ) : tab === "round-admin" ? (
          <RoundAdmin user={workspace.user} />
        ) : tab === "exams" ? (
          <ResidentExams workspace={workspace} onRefresh={onRefresh} />
        ) : tab === "attendance" ? (
          <RoundCheckIn
            token={roundToken}
            user={workspace.user}
            quickScan={quickAttendanceScan && !currentConference}
            onQuickScanStarted={() => setQuickAttendanceScan(false)}
            onCheckedIn={() => setConferenceRefresh((value) => value + 1)}
            conference={currentConference} seatStatus={seatStatus} onStatus={setSeatStatus}
            onTokenUsed={() => {
              setRoundToken("");
              window.history.replaceState({}, document.title, "/");
            }}
          />
        ) : tab === "qr" ? (
          <ResidentQrCard user={workspace.user} />
        ) : tab === "scan" ? (
          <StaffQrScanner
            workspace={workspace}
            initialToken={routeToken}
            onOpenRequest={openScannedRequest}
          />
        ) : tab === "admin" ? (
          <Admin workspace={workspace} onRefresh={onRefresh} accountRoster={worklist.accounts}
            onReloadRoster={refreshFollowup} initialAccount={linkedAccount} />
        ) : tab === "request" ? (
          <>
            {!fromMySpace && <ResidentRequestForm onOpenQr={() => setShowQr(true)} workspace={workspace} onSaved={onRefresh} exitState={exitState} />}
            <ResidentRequestHistory workspace={workspace} onRefresh={onRefresh}
              key={page} initialPending={page === "pending-requests"} onBackToMySpace={fromMySpace ? returnToMySpace : undefined} />
          </>
        ) : tab === "pending" ? (
          selectedRequest ? (
            <StaffEvaluationForm
              request={selectedRequest}
              templates={workspace.templates}
              profiles={workspace.allProfiles || workspace.profiles}
              onSaved={async () => {
                if (inboxDestination?.requestId === selectedRequest.id) navigate("notifications");
                else setSelectedRequest(null);
                await onRefresh();
              }}
              exitState={exitState}
              onCancel={() => guardExit(() => inboxDestination?.requestId === selectedRequest.id ? openPage("notifications", false) : setSelectedRequest(null))}
            />
          ) : (
            <>
              <RequestQueue
                onScan={() => navigate("scan")}
                requests={workspace.requests}
                profiles={workspace.allProfiles || workspace.profiles}
                onSelect={setSelectedRequest}
              />
              {workspace.user.role === "staff" && (
                <StaffAvailabilityCard workspace={workspace} onSaved={onRefresh} />
              )}
            </>
          )
        ) : tab === "notifications" ? (
          <div className="notification-workspace">
            {isAdmin ? <>
              <AdminFollowupPanel key={workspace.user.id} worklist={worklist} onRefresh={refreshFollowup} onOpenAccount={openFollowupAccount} />
              {inboxItems.length > 0 && <details className="resident-panel admin-personal-inbox" open={personalInboxOpen}
                onToggle={event => setPersonalInboxOpen(event.currentTarget.open)}>
                <summary>แจ้งเตือนการประเมินของฉัน{unreadCount > 0 && ` · ยังไม่อ่าน ${unreadCount}`}</summary>
                {personalInboxOpen && personalInbox}
              </details>}
            </> : personalInbox}
            <MonthlyPushSettings key={workspace.user.id} user={workspace.user}/>
            <div className="notification-other-channels">
              {!isAdmin && <details className="resident-panel inbox-preferences">
                <summary>{workspace.user.role==="staff"?"ในเว็บและอีเมล":"การแจ้งเตือนในเว็บ"}</summary>
                <NotificationPreferences user={workspace.user} />
              </details>}
              <HomeScreenBadgeSettings badge={deviceBadge} />
            </div>
          </div>
        ) : (
          <AssessmentHistory
            workspace={workspace}
            initialAssessmentId={inboxDestination?.assessmentId}
            onBackToInbox={inboxDestination?.assessmentId ? () => navigate("notifications") : undefined}
            staffFocus={historyFocus}
            onStaffFocus={setHistoryFocus}
          />
        )}
      </main>
      <footer>
        {mailboxEnabled && workspace.user.role!=="admin" && Object.hasOwn(mailboxPages,tab) && <button className="text-button mb-report-link" onClick={() => guardExit(() => {
          const source=tab; openPage("mailbox",false); setMailboxSource(source);
        })}><MailIcon aria-hidden="true"/>แจ้งปัญหาหน้านี้</button>}
        ข้อมูลการประเมินใช้เพื่อการศึกษาและการพัฒนาวิชาชีพ
        ห้ามบันทึกข้อมูลระบุตัวผู้ป่วย
      </footer>
      </div>
      {pendingExit && <ActionDialog title={pendingExit.prompt.title} danger
        cancel={pendingExit.prompt.cancel} confirm={pendingExit.prompt.confirm}
        onCancel={() => setPendingExit(null)} onConfirm={() => {
          exitState.current = ""; setPendingExit(null); pendingExit.next();
        }}>
        <p>{pendingExit.prompt.message}</p>
        {pendingExit.prompt === exitPrompts.residentBook && <button type="button" onClick={()=>{setPendingExit(null);bookPause.current?.()}}>พักงานก่อนออก</button>}
      </ActionDialog>}
      {showQr && <CaseModal title="QR ของฉัน" onClose={() => setShowQr(false)}>
        <ResidentQrCard user={workspace.user} compact />
      </CaseModal>}
      <nav ref={bottomBar} className="bottom-nav" inert={drawerOpen} aria-label="เมนูด่วน">
        {quickNav.map(([id, label]) => {
          const fullLabel = nav.find(([key]) => key === id)[1];
          const Icon = id === "attendance" && workspace.user.role === "resident" ? CameraIcon : navIcons[id] || FileIcon;
          return (
            <button
              key={id}
              type="button"
              className={id === "scan" || (id === "attendance" && workspace.user.role === "resident") ? "bottom-nav-primary" : ""}
              title={fullLabel}
              aria-label={[label, fullLabel !== label && fullLabel, badges[id] > 0 && String(badges[id])].filter(Boolean).join(" · ")}
              aria-current={tab === id ? "page" : undefined}
              onClick={() => goTo(id, id === "attendance" && workspace.user.role === "resident")}
            >
              <span className="bottom-nav-icon"><Icon size={22} /><NavBadge count={badges[id]} /></span>
              <ShortcutLabel label={label} />
            </button>
          );
        })}
        <button
          type="button"
          aria-current={quickNav.some(([id]) => id === tab) ? undefined : "page"}
          aria-label="เมนูเพิ่มเติม"
          aria-expanded={menuOpen}
          onClick={openMenu}
        >
          <span className="bottom-nav-icon"><MenuIcon size={22} /></span>
          <span>เมนู</span>
        </button>
      </nav>
    </div>
  );
}
