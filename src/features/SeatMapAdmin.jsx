import React, { useLayoutEffect, useRef, useState } from "react";
import { bangkokHm, onTimeIso, seatErrorMessage } from "../seatMap";
import RoomEntry from "../roomView/RoomEntry";
import { adminConfigureSeat, adminSeatReport, originalSeatReport, loadSeatMap } from "../seatMapApi";
import { AdminReportView } from "./SeatMapViews";

function ReportRoom({room,report,busy,error,refresh,close}) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return <dialog ref={ref} className="room-report-dialog" aria-label="ผังห้องประชุม" onCancel={close}>
    <div className="seatmap-head">
      <h3>ผังห้องประชุม</h3>
      <button type="button" className="secondary-button" disabled={busy} onClick={refresh}>อัปเดตข้อมูล</button>
      <button type="button" className="secondary-button" onClick={close}>ปิดผัง</button>
    </div>
    {error && <p role="alert">{error}</p>}
    <RoomEntry map={room} report={report} busy={busy} />
  </dialog>;
}

// One block inside each round card on "MM & Grand Round": turn the seat map on, set the on-time time, read the report (requests read-only: Staff decide them).
// It never polls: the Admin presses a button to read the report.
export function SeatAdminPanel({ session, config, canConfigure, onChanged }) {
  const [time, setTime] = useState(() => (config ? bangkokHm(config.on_time_at) : ""));
  const [report, setReport] = useState(null);
  const [original, setOriginal] = useState(null);
  const [room, setRoom] = useState(null);
  const [viewing, setViewing] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  async function run(name, work) {
    setBusy(name); setError("");
    try { await work(); } catch (nextError) { setError(seatErrorMessage(nextError)); } finally { setBusy(""); }
  }
  const open = () => run("open", async () => { await adminConfigureSeat(session.id); await onChanged?.(); });
  const saveTime = () => run("time", async () => { await adminConfigureSeat(session.id, null, onTimeIso(session.starts_at, time)); await onChanged?.(); });
  const loadReport = () => run("report", async () => {
    const [next, map] = await Promise.all([adminSeatReport(session.id), viewing ? loadSeatMap(session.id) : null]);
    setOriginal(null);
    setReport(next);
    setRoom(map);
  });
  const openRoom = () => run("room", async () => {
    const [next, map] = await Promise.all([adminSeatReport(session.id), loadSeatMap(session.id)]);
    setOriginal(null);
    setReport(next);
    setRoom(map);
    setViewing(true);
  });

  return <section className="round-seat-admin" aria-label="ผังที่นั่ง">
    <h4>ผังที่นั่งของรอบนี้</h4>
    {!config && <>
      <p>รอบเดิมนี้ยังไม่มีผังที่นั่ง สามารถเปิดเพิ่มได้ ส่วนรอบใหม่จะเปิดพร้อม QR โดยอัตโนมัติ</p>
      {canConfigure && <button type="button" className="primary-button" disabled={Boolean(busy)} onClick={open}>{busy === "open" ? "กำลังเปิด…" : "เปิดผังที่นั่งของรอบนี้"}</button>}
    </>}
    {config && <>
      <p>เปิดผัง <strong>{config.layout_name}</strong> · นั่งแล้ว {config.seated} คน · คำขอรอตรวจ {config.pending_requests}</p>
      {canConfigure && <details><summary>ปรับเกณฑ์ตรงเวลา (กรณีพิเศษ)</summary><div className="seatmap-filters round-seat-time">
        <label>เวลา "ตรงเวลา" (น.)<input type="time" value={time} onChange={(event) => setTime(event.target.value)} /></label>
        <button type="button" className="secondary-button" disabled={Boolean(busy) || !time} onClick={saveTime}>{busy === "time" ? "กำลังบันทึก…" : "บันทึกเวลา"}</button>
      </div></details>}
      <p className="seatmap-hint">"ตรงเวลา" คือเช็คชื่อเข้าห้องก่อนเวลานี้ ใช้เป็นข้อมูลประกอบ ไม่ใช่เกณฑ์ลงโทษ</p>
      <button type="button" className="secondary-button" disabled={Boolean(busy)} onClick={loadReport}>{busy === "report" ? "กำลังโหลด…" : report ? "โหลดรายงานใหม่" : "ดูรายงานผังที่นั่ง"}</button>
      <button type="button" className="secondary-button" disabled={Boolean(busy)} onClick={openRoom}>
        {busy === "room" ? "กำลังเปิด…" : "เปิดผังห้อง 2D / 3D"}
      </button>
      {viewing && room?.me?.role === "admin" && room.session.id === session.id && report?.session?.id === session.id &&
        <ReportRoom room={room} report={report} busy={Boolean(busy)} error={error} refresh={loadReport} close={() => setViewing(false)} />}
      {report?.session?.id === session.id && <>
        <AdminReportView report={report} />
        <button type="button" className="text-button" disabled={Boolean(busy)}
          onClick={() => original ? setOriginal(null) : run("original", async () => setOriginal(await originalSeatReport(session.id)))}>
          {original ? "ซ่อนต้นฉบับ" : "ดูรายงานต้นฉบับรวมบัญชีทดสอบ"}
        </button>
        {original?.session?.id === session.id && <section aria-label="รายงานต้นฉบับ">
          <h4>ต้นฉบับ · รวมบัญชีทดสอบ</h4>
          <AdminReportView report={original} />
        </section>}
      </>}
    </>}
    {error && <p className="form-error" role="alert">{error}</p>}
  </section>;
}
