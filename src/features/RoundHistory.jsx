import React, { useEffect, useState } from "react";
import { loadOwnRoundAttendance } from "../residentApi";
import { ROUND_HISTORY_TYPES, roundHistoryType, roundHistoryView } from "../roundHistory";

const thaiTime = new Intl.DateTimeFormat("th-TH", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Bangkok" });
const pageSize = 20;

export function useRoundHistory(userId, enabled = true, revision = "") {
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState(null);
  const key = JSON.stringify([userId, enabled, revision, attempt]);
  useEffect(() => {
    if (!enabled || !userId) return;
    let active = true;
    loadOwnRoundAttendance().then((rows) => {
      if (active) setLoaded({ key, rows });
    }).catch(() => {
      if (active) setLoaded({ key, error: true });
    });
    return () => { active = false; };
  }, [key, enabled, userId]);
  return { ...(loaded?.key === key ? loaded : { loading: true }), retry: () => setAttempt((n) => n + 1) };
}

export function RoundHistorySummary({ history, yearStart }) {
  if (history.loading) return <p role="status">กำลังโหลดข้อมูลการประชุม…</p>;
  if (history.error) return <p role="alert">โหลดข้อมูลการประชุมไม่สำเร็จ <button type="button" className="text-button" onClick={history.retry}>ลองใหม่</button></p>;
  const { counts } = roundHistoryView(history.rows, yearStart);
  return <p>ทั้งหมด <strong>{counts.all}</strong> · กลาง <strong>{counts.central}</strong> · ย่อย <strong>{counts.breakout}</strong> รอบ</p>;
}

import LearningNotes from "./LearningNotes";
import { fridayNoteDay } from "../learningNotes";

export default function RoundHistory({ history, yearStart, user }) {
  const [expanded, expand] = useState(null);
  const [allYears, setAllYears] = useState(false);
  const [type, setType] = useState("all");
  const [limit, setLimit] = useState(pageSize);
  if (!history.rows) return <RoundHistorySummary history={history} yearStart={yearStart} />;
  const { counts, matches } = roundHistoryView(history.rows, allYears ? null : yearStart, type);
  return <div className="round-history">
    <label>ช่วงประวัติ<select value={allYears ? "all" : "year"} onChange={(e) => { setAllYears(e.target.value === "all"); setLimit(pageSize); }}>
      <option value="year">ปีการศึกษา {Number(yearStart.slice(0, 4)) + 543} (เริ่ม 1 ก.ค.)</option>
      <option value="all">ทุกปีการศึกษา</option>
    </select></label>
    <fieldset className="round-history-types"><legend>ประเภทการประชุม</legend><div>
      {ROUND_HISTORY_TYPES.map(([value, label]) => <button key={value} type="button" aria-pressed={type === value}
        onClick={() => { setType(value); setLimit(pageSize); }}>{label} ({counts[value]})</button>)}
    </div></fieldset>
    {matches.length > 0 ? <>
      <p className="ms-muted">แสดง {Math.min(limit, matches.length)} จาก {matches.length} รอบ</p>
      <ul className="round-history-list">{matches.slice(0, limit).map((row) => {
        const day = fridayNoteDay(row, row.checked_in_at, user);
        const open = expanded === row.session_id;
        return <li key={row.session_id}>
        <strong>{row.conference_name || "MM & Grand Round"}</strong>
        <div><span>{roundHistoryType(row) === "breakout" ? "Conference ย่อย" : "Conference กลาง"}</span>
          <time dateTime={row.checked_in_at}>{thaiTime.format(new Date(row.checked_in_at))}</time></div>
        {day && <button type="button" className="text-button" aria-expanded={open}
          onClick={() => expand(open ? null : row.session_id)}>{open ? "ซ่อนโน้ต" : "ดูโน้ตวันศุกร์"}</button>}
        {day && open && <LearningNotes key={user.id + day} day={day} user={user} archive/>}
      </li>;})}</ul>
      {limit < matches.length && <button type="button" className="secondary-button" onClick={() => setLimit((n) => n + pageSize)}>แสดงเพิ่ม</button>}
    </> : <p>ไม่มีประวัติเช็คชื่อในช่วงและประเภทที่เลือก</p>}
  </div>;
}
