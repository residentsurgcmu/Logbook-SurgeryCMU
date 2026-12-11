import React, { useEffect, useId, useRef, useState } from "react";
import { ChevronIcon, RefreshIcon } from "../components/Icons";
import NotificationPages from "../components/NotificationPages";
import "./AdminFollowupPanel.css";

const stamp = new Intl.DateTimeFormat("th-TH", {
  dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Bangkok",
});

function dateTime(value) {
  const time = value == null ? NaN : new Date(value).getTime();
  return Number.isFinite(time) ? stamp.format(time) : "ไม่ทราบเวลา";
}

function waitTime(days) {
  if (!Number.isFinite(days)) return "ไม่ทราบระยะเวลาที่รอ";
  return days > 0 ? `รอ ${days} วัน` : "รอไม่ถึง 1 วัน";
}

function AccountRows({ rows, waiting, onOpenAccount }) {
  return <ul className="followup-list">
    {rows.map(row => <li key={row.id} className="followup-account">
      <div>
        <strong>{row.name}</strong>
        {waiting ? <small>ส่งเมื่อ {dateTime(row.sentAt)} · {waitTime(row.days)}</small> : <>
          <small>สิทธิ์บัญชี · มีสิทธิ์ใช้งาน</small>
          <small>อีเมลล่าสุด · ส่งไม่สำเร็จ</small>
        </>}
      </div>
      <button type="button" className={waiting ? "secondary-button" : "primary-button"}
        aria-label={`${waiting ? "จัดการบัญชี" : "ตรวจอีเมลและส่งซ้ำ"} ${row.name}`}
        onClick={() => onOpenAccount(row.id, waiting ? "manage" : "resend")}>
        {waiting ? "จัดการบัญชี" : "ตรวจอีเมลและส่งซ้ำ"}
      </button>
    </li>)}
  </ul>;
}

function RequestRows({ rows }) {
  return <ul className="followup-list">
    {rows.map(row => <li key={row.id} className="followup-request">
      <div>
        <strong>{row.template}</strong>
        <span className="followup-age">{waitTime(row.days)}</span>
        <small>ส่งเมื่อ {dateTime(row.submittedAt)}</small>
      </div>
      <dl>
        <div><dt>Resident ผู้ขอประเมิน</dt><dd>{row.residentName}</dd></div>
        <div><dt>Staff ผู้รับประเมิน</dt><dd>{row.staffName}</dd></div>
      </dl>
    </li>)}
  </ul>;
}

export default function AdminFollowupPanel({ worklist, onOpenAccount, onRefresh }) {
  const id = useId();
  const [category, setCategory] = useState("");
  const [showAll, setShowAll] = useState(false);
  const detailHeading = useRef(null);
  const trigger = useRef(null);
  const { failed, waiting, requests, inviteReminderDays, requestReminderDays, updatedAt, loading, error } = worklist;
  const ready = updatedAt != null && !error;
  const inviteAge = inviteReminderDays === 1 ? "24 ชั่วโมง" : `${inviteReminderDays} วัน`;
  const requestAge = `${requestReminderDays} วัน`;
  const groups = ready ? [
    { key: "failed", title: "ส่งคำเชิญไม่สำเร็จ", rows: failed, due: failed, unit: "บัญชี", note: "ผลส่งล่าสุดของบัญชีที่มีประวัติในระบบ" },
    { key: "waiting", title: "คำเชิญรอเปิดใช้งาน", rows: waiting, due: waiting.filter(row => row.days >= inviteReminderDays),
      unit: "บัญชี", age: inviteAge },
    { key: "requests", title: "คำขอ EPA/PBA รอประเมิน", rows: requests, due: requests.filter(row => row.days >= requestReminderDays),
      unit: "คำขอ", age: requestAge },
  ] : [];
  const current = groups.find(group => group.key === category);
  const visible = current && (showAll ? current.rows : current.due);

  useEffect(() => {
    if (category) detailHeading.current?.focus();
  }, [category]);

  function toggle(group, event) {
    trigger.current = event.currentTarget;
    setCategory(group.key === category ? "" : group.key);
    setShowAll(group.due.length === 0 && group.rows.length > 0);
  }

  return <section className="resident-panel admin-followup" aria-labelledby={id + "-title"}>
    <div className="followup-heading">
      <div>
        <h2 id={id + "-title"}>งานที่ Admin ต้องติดตาม</h2>
        {ready && <p>กระดิ่ง <b>{worklist.count}</b> รายการ · อัปเดต {dateTime(updatedAt)}</p>}
      </div>
      <button type="button" className="secondary-button followup-refresh" disabled={loading} onClick={() => onRefresh()}>
        <RefreshIcon size={17} />{loading ? "กำลังโหลด…" : error ? "ลองโหลดอีกครั้ง" : "โหลดข้อมูลใหม่"}
      </button>
    </div>
    {error && <p className="form-error" role="alert">{error}</p>}
    {!ready && !error && <p role="status">กำลังโหลดงานที่ต้องติดตาม…</p>}
    {ready && <div className="followup-groups">
      {groups.map(group => <button key={group.key} type="button" className="followup-group"
        aria-expanded={group.key === category} aria-controls={group.key === category ? id + "-detail" : undefined}
        onClick={event => toggle(group, event)}>
        <span className="followup-group-title">{group.title}</span>
        <strong className="followup-count">{group.due.length}<span> {group.unit}</span></strong>
        <small>{group.age ? `รอ ${group.age}ขึ้นไป · ทั้งหมด ${group.rows.length} ${group.unit}` : group.note}</small>
        <ChevronIcon size={18} />
      </button>)}
    </div>}
    {current && <section id={id + "-detail"} className="followup-detail" aria-labelledby={id + "-detail-title"}>
      <div className="followup-heading">
        <h3 id={id + "-detail-title"} ref={detailHeading} tabIndex={-1}>{current.title}</h3>
        <button type="button" className="text-button" onClick={() => {
          setCategory("");
          trigger.current?.focus();
        }}>ปิดรายละเอียด</button>
      </div>
      {current.age && <div className="followup-range" role="group" aria-label="ช่วงเวลาที่รอ">
        <button type="button" aria-pressed={!showAll} onClick={() => setShowAll(false)}>
          ตั้งแต่ {current.age} ({current.due.length})
        </button>
        <button type="button" aria-pressed={showAll} onClick={() => setShowAll(true)}>ทั้งหมด ({current.rows.length})</button>
      </div>}
      {visible.length === 0 ? <p className="followup-empty">{
        current.age && !showAll ? `ไม่มีรายการที่รอถึง ${current.age}` :
          current.key === "failed" ? "ไม่พบบัญชีที่ส่งคำเชิญล่าสุดไม่สำเร็จ" :
            current.key === "waiting" ? "ไม่มีคำเชิญที่ยังรอเปิดใช้งาน" : "ไม่มีคำขอที่ยังรอการประเมิน"
      }</p> : <NotificationPages key={current.key + showAll} rows={visible} label="หน้ารายการงานติดตาม">
        {rows => current.key === "requests" ? <RequestRows rows={rows} /> :
          <AccountRows rows={rows} waiting={current.key === "waiting"} onOpenAccount={onOpenAccount} />}
      </NotificationPages>}
    </section>}
  </section>;
}
