import {shortZone,seatLine,chairs} from "../roomView/model";
import React, { useEffect, useRef, useState } from "react";
import {
  CORRECTION_NOTE_MAX, MODERATOR_ZONE, REAR_ZONE_INFO, URGENT_NOTE_MAX, URGENT_REASONS, ZONE_INFO,
  bangkokHm, canManageSeats, canPickSeat, eventText, filterPeople, hnHint, holdSecondsLeft, seatAriaLabel, seatCell,
  seatableResidents, seatsByZone, sessionPhase, zoneColumns,
} from "../seatMap";

const thaiDateTime = (iso) => new Intl.DateTimeFormat("th-TH", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Bangkok" }).format(new Date(iso));

export function Modal({ title, onClose, error, children }) {
  const ref = useRef(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const node = ref.current;
    const saved = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    node.showModal();
    return () => { node.close(); document.body.style.overflow = saved; };
  }, []);
  return <dialog ref={ref} className="v3modal" aria-labelledby="seatmap-dialog-title"
    onCancel={event => { event.preventDefault(); close.current(); }}>
    <div className="seatmap-dialog">
      <h3 id="seatmap-dialog-title">{title}</h3>
      {children}
      {error && <p className="form-error" role="alert">{error}</p>}
    </div>
  </dialog>;
}

export function SeatButton({ seat, map, onSeat, showName = true }) {
  const cell = seatCell(seat, map);
  const enabled = (canManageSeats(map) && (map.me.role === "admin" || map.manage_seats)) || (canPickSeat(map, seat) && (cell.state === "free" || cell.state === "myhold"));
  return <button type="button" className={`seatmap-seat seatmap-seat-${cell.state}`} style={{ gridColumn: seat.col_no, gridRow: seat.row_no }}
    data-seat={seat.seat_code} disabled={!enabled} aria-label={seatAriaLabel(seat, cell)} onClick={() => onSeat(seat)}>
    <strong><span aria-hidden="true">{cell.symbol}</span> {seat.seat_code}</strong>
    {showName && seat.occupant && <span className="seatmap-occupant">{seat.occupant.name}</span>}
    <small>{seat.occupant ? (seat.occupant.pgy ? `PGY ${seat.occupant.pgy}` : "อาจารย์") : cell.label}</small>
  </button>;
}

export function ZoneGrid({ zone, map, onSeat, showName = true }) {
  const seats = seatsByZone(map.seats)[zone] || [];
  return <div className="seatmap-zone-scroll">{["S", "B"].includes(zone) && <small className="seatmap-scroll-hint">เลื่อนซ้าย–ขวาเพื่อดูที่นั่งครบทั้งแถว</small>}<div className={`seatmap-grid seatmap-grid-${zone}`} style={{ gridTemplateColumns: `repeat(${zoneColumns(seats)}, minmax(0, 1fr))` }}>
    {seats.map((seat) => <SeatButton key={seat.seat_code} seat={seat} map={map} onSeat={onSeat} showName={showName} />)}
  </div></div>;
}

function MiniSeat({ seat, map }) {
  const cell = seatCell(seat, map);
  return <span className={`seatmap-mini seatmap-mini-${cell.state}`} style={{ gridColumn: seat.col_no, gridRow: seat.row_no }} aria-hidden="true">{cell.symbol}</span>;
}

// "M1–M2" for two moderator seats, "M1" for one (a layout without the second seat).
const moderatorCodes = (seats) => (seats.length > 1 ? `${seats[0].seat_code}–${seats[seats.length - 1].seat_code}` : seats[0]?.seat_code || "M1");

// The phone overview: one picture of the whole room, no names. Tap a zone to open it.
export function MiniRoom({ map, activeZone, onZone }) {
  const groups = seatsByZone(map.seats);
  const free = (zone) => groups[zone].filter((seat) => !seat.occupant).length;
  return <div className="seatmap-mini-room">
    <button type="button" className="seatmap-mini-moderator" aria-pressed={activeZone === "M"} onClick={() => onZone("M")}>{moderatorCodes(groups.M)} · {MODERATOR_ZONE.name}</button>
    <div className="seatmap-mini-zones">
      {ZONE_INFO.map(({ zone, name, hint }) => <button key={zone} type="button" className="seatmap-zone-button" aria-pressed={activeZone === zone}
        aria-label={`เปิด${name} ว่าง ${free(zone)} ที่`} onClick={() => onZone(zone)}>
        <span className="seatmap-zone-name">{name}</span><small>{hint}</small>
        <span className="seatmap-mini-grid" style={{ gridTemplateColumns: `repeat(${zoneColumns(groups[zone])}, minmax(0, 1fr))` }}>
          {groups[zone].map((seat) => <MiniSeat key={seat.seat_code} seat={seat} map={map} />)}
        </span>
      </button>)}
    </div>
    <div className="seatmap-mini-rear">{REAR_ZONE_INFO.filter(({zone}) => groups[zone]?.length).map(({zone,name,hint}) => <button type="button" key={zone} className="seatmap-zone-button" aria-pressed={activeZone === zone} onClick={() => onZone(zone)} aria-label={`เปิด${name} ว่าง ${free(zone)} ที่`}><span>{name}</span><small>{hint}</small><span className="seatmap-mini-grid" style={{ gridTemplateColumns: `repeat(${zoneColumns(groups[zone])}, minmax(0, 1fr))` }}>{groups[zone].map(seat => <MiniSeat key={seat.seat_code} seat={seat} map={map} />)}</span></button>)}</div>
    <p className="seatmap-hint">แตะโซนเพื่อดูชื่อและเลือกที่นั่ง · เลือกได้ทุกโซน ไม่จำกัดชั้นปี</p>
  </div>;
}

export function DesktopRoom({ map, onSeat }) {
  return <div className="seatmap-desktop-room">
    <div className="seatmap-screen">จอ / หน้าห้อง</div>
    <p className="seatmap-hint">มองจากด้านหลังห้อง · หน้าห้องอยู่ด้านบน</p>
    <div className="seatmap-moderator"><ZoneGrid zone="M" map={map} onSeat={onSeat} /><span>{MODERATOR_ZONE.name}</span></div>
    <div className="seatmap-room">
      {ZONE_INFO.map(({ zone, name, hint }) => <div key={zone} className={`seatmap-room-zone seatmap-room-zone-${zone}`}>
        <div className="seatmap-zone-title"><strong>{name}</strong><small>{hint}</small></div>
        <ZoneGrid zone={zone} map={map} onSeat={onSeat} />
      </div>)}
    </div>
    <div className="seatmap-rear">{REAR_ZONE_INFO.filter(({zone}) => map.seats.some(seat => seat.zone === zone)).map(({zone,name,hint}) => <section key={zone} className={`seatmap-rear-${zone}`}><h3>{name}</h3><small>{hint}</small><ZoneGrid zone={zone} map={map} onSeat={onSeat} /></section>)}</div>
  </div>;
}

export function PersonalCard({ map, busy, onRelease, onReserve, onUrgent, onCorrection, onCertify }) {
  const phase = sessionPhase(map);
  const { me, session } = map;
  const messages = {
    ended: me.seat ? "ที่นั่งของฉัน · " + me.seat : "ข้อมูลการเช็คชื่อของฉัน",
    "not-open-yet": `ผังจะเปิดเวลา ${bangkokHm(session.starts_at)} น.`,
    "not-in-room": "สแกน QR ที่ห้องประชุมก่อนจึงเลือกที่นั่งได้",
    pick: "เลือกที่นั่งจากผังด้านล่าง",
    reserve: "คุณอยู่ที่นั่งเสริม · เลือกที่นั่งจากผังได้ทุกเมื่อ",
    seated: `ที่นั่ง ${me.seat}`,
    staff: "คุณอยู่ในห้อง · แตะที่นั่งเพื่อจัดที่ให้ Resident",
    admin: "ผู้ดูแล · แตะที่นั่งเพื่อจัดที่ให้ Resident",
  };
  return <section className="seatmap-personal" aria-label="สถานะของคุณ">
    <strong className="seatmap-personal-status">{messages[phase] || ""}</strong>
    {me.checked_in_at && <p>เช็คชื่อเวลา {bangkokHm(me.checked_in_at)} น.</p>}
    {me.urgent_state === "pending" && <p className="seatmap-note">แจ้งภารกิจจำเป็นแล้ว · รออาจารย์ตรวจสอบ</p>}
    {me.urgent_state === "approved" && <p className="seatmap-note">อาจารย์อนุมัติภารกิจจำเป็นของคุณแล้ว</p>}
    {session.open && !session.ended && me.in_room && !me.seat && map.seats.some(seat => seat.zone === "B") && <p className="seatmap-hint">ถ้านั่งแถวเสริม ให้เลือก B1–B8 แล้วยืนยัน</p>}
    <div className="seatmap-actions">
      {phase === "seated" && <button type="button" className="secondary-button" disabled={busy} onClick={onRelease}>คืนที่นั่ง</button>}
      {["resident", "staff"].includes(me.role) && !map.seats.some(seat => seat.zone === "B") && ["seated", "pick"].includes(phase) && <button type="button" className="secondary-button" disabled={busy} onClick={onReserve}>ใช้พื้นที่นั่งเสริม</button>}
      {me.role === "resident" && phase !== "not-open-yet" && <button type="button" className="secondary-button" onClick={onUrgent}>แจ้งภารกิจจำเป็น</button>}
      {me.role === "staff" && me.in_room && session.open && !session.ended && <button type="button" className="secondary-button" disabled={busy} onClick={onCertify}>รับรองผังที่นั่ง</button>}
      {me.role !== "admin" && <button type="button" className="link-button" onClick={onCorrection}>ขอแก้ไขข้อมูลการเข้าร่วม</button>}
    </div>
    {me.role === "staff" && me.in_room && session.open && !session.ended && <p className="seatmap-hint">ยืนยันว่าผังตรงกับสิ่งที่คุณเห็นในขณะนี้ ไม่ใช่การรับรองว่าอยู่ครบทั้งการประชุม</p>}
    {me.role === "resident" && phase === "not-in-room" && <p className="seatmap-hint">แจ้งภารกิจจำเป็นได้แม้ยังไม่ได้เข้าห้อง (ไม่ใส่ข้อมูลผู้ป่วยหรือ HN)</p>}
  </section>;
}

export function PeopleTab({ map, query, onQuery, status, onStatus, inspect }) {
  const ended = map.session.ended;
  const staff = map.me.role === "staff";
  const visible = staff ? map.people : map.people.filter(p => !["absent", "urgent"].includes(p.status));
  const present = staff ? visible.filter(p => p.checked_in_at) : visible;
  const groups = [
    ["all", "เช็คชื่อแล้ว", present],
    ["seat", "มีที่นั่ง", present.filter(p => p.seat_code)],
    ["room", "ไม่มีเลขที่นั่ง", present.filter(p => !p.seat_code)],
  ];
  if (staff) {
    groups.splice(1, 0,
      ["residents", "Resident", present.filter(p => p.role === "resident")],
      ["teachers", "Staff", present.filter(p => p.role === "staff")],
    );
    groups.push(["absent", ended ? "Resident ที่ไม่พบการเช็คชื่อ" : "Resident ยังไม่เช็คชื่อ",
      visible.filter(p => p.role === "resident" && !p.checked_in_at)]);
    if (visible.some(p => p.status === "urgent")) groups.push(["urgent", "แจ้งภารกิจ", visible.filter(p => p.status === "urgent")]);
  }
  const rows = groups.find(([id]) => id === status)?.[2] ?? present;
  const people = filterPeople(rows, query).sort((a,b) =>
    (staff ? (Date.parse(a.checked_in_at) - Date.parse(b.checked_in_at)) : 0) || (a.name || "").localeCompare(b.name || "","th"));
  return <section className="seatmap-people">
    <div className="roster-options" role="group" aria-label="กรองผู้เข้าร่วม">
      {groups.map(([id, label, list]) => <button key={id} aria-pressed={list === rows}
        onClick={() => onStatus(id)}>{label} {list.length}</button>)}
    </div>
    <input type="search" aria-label="ค้นหาผู้เข้าร่วม" value={query} onChange={e => onQuery(e.target.value)} placeholder="ค้นหาชื่อในกลุ่มนี้" />
    {people.length ? <ul className="seatmap-roster">{people.map(person => <li key={person.user_id}>
      <span className="seatmap-roster-name"><strong>{person.name}</strong>
        <small>{person.role === "staff" ? "อาจารย์" : "Resident" + (person.pgy ? " ปี " + person.pgy : "")}
        {staff && person.checked_in_at && " · เช็คชื่อ " + bangkokHm(person.checked_in_at) + " น."}</small>
      </span>
      {person.seat_code && inspect ? <button className="secondary-button" onClick={() => inspect(person.seat_code)}>ดูที่นั่ง {person.seat_code}</button>
        : <span>{person.seat_code || (person.status === "urgent" ? "แจ้งภารกิจ" : person.status === "reserve" ? "ที่นั่งเสริม" : staff && !person.checked_in_at ? "" : "ไม่มีเลขที่นั่ง")}</span>}
    </li>)}</ul> : <p className="muted-empty">{query ? "ไม่พบชื่อนี้ในกลุ่มที่เลือก" : "ไม่มีรายชื่อในกลุ่มนี้"}</p>}
  </section>;
}

export function HistoryTab({ events, ended }) {
  if (!events) return <p role="status">กำลังโหลด…</p>;
  if (!events.length) return <p className="muted-empty">{ended ? "ไม่พบประวัติการเลือกที่นั่งของคุณในรอบนี้" : "ยังไม่มีรายการของคุณในรอบนี้ ลองสแกน QR แล้วเลือกที่นั่งได้เลย"}</p>;
  return <ul className="seatmap-history">{events.map((event, index) => <li key={`${event.at}-${index}`}><time dateTime={event.at}>{thaiDateTime(event.at)}</time><span>{eventText(event)}</span></li>)}</ul>;
}

export function HoldDialog({ seat, from, expiresAt, offsetMs, busy, error, onConfirm, onCancel }) {
  const [left, setLeft] = useState(() => holdSecondsLeft(expiresAt, offsetMs));
  useEffect(() => {
    const timer = window.setInterval(() => setLeft(holdSecondsLeft(expiresAt, offsetMs)), 250);
    return () => window.clearInterval(timer);
  }, [expiresAt, offsetMs]);
  return (
    <Modal title={`คุณเลือกที่นั่ง ${seat.seat_code}`} onClose={onCancel} error={error}>
      <p>
        {shortZone[seat.zone]} · {chairs[seat.seat_code] ? seatLine(chairs[seat.seat_code]) : "แถว " + seat.row_no}
        {from && " · ย้ายจาก " + from}
      </p>
      <div role="timer" className="unconfirmed">
        {left > 0 ? "ยังไม่ได้ยืนยัน · กันที่ไว้ " + left + " วินาที" : "หมดเวลายืนยัน กรุณาเลือกใหม่"}
      </div>
      <button type="button" className="primary-button" disabled={busy || !left} onClick={onConfirm}>
        ยืนยันที่นั่ง {seat.seat_code}
      </button>
      <button type="button" className="secondary-button" disabled={busy} onClick={onCancel}>
        เลือกที่อื่น
      </button>
    </Modal>
  );
}
export function ManageDialog({ seat, map, busy, error, onSet, onRelease, onClose }) {
  const [residentId, setResidentId] = useState("");
  const candidates = seatableResidents(map);
  const occupant = seat.occupant;
  return <Modal title={`จัดที่นั่ง ${seat.seat_code}`} onClose={onClose} error={error}>
    {occupant ? <>
      <p><strong>{occupant.name}</strong> · {occupant.pgy ? `PGY ${occupant.pgy}` : "อาจารย์"}</p>
      {occupant.role === "resident" && <button type="button" className="secondary-button" disabled={busy} onClick={() => onRelease(occupant.user_id)}>คืนที่นั่งของ Resident นี้</button>}
    </> : <>
      <label>เลือก Resident ที่อยู่ในห้อง
        <select value={residentId} onChange={(event) => setResidentId(event.target.value)}>
          <option value="">— เลือก —</option>
          {candidates.map((person) => <option key={person.user_id} value={person.user_id}>{person.name}{person.seat_code ? ` (ตอนนี้ ${person.seat_code})` : ""}</option>)}
        </select>
      </label>
      <p className="seatmap-hint">เลือกได้เฉพาะ Resident ที่สแกน QR แล้ว ถ้ายังไม่สแกน ให้เขาส่งคำขอแก้ไขข้อมูล</p>
      <button type="button" className="primary-button" disabled={busy || !residentId} onClick={() => onSet(residentId)}>จัดที่นั่งนี้</button>
    </>}
    <div className="seatmap-dialog-actions"><button type="button" className="secondary-button" onClick={onClose}>ปิด</button></div>
  </Modal>;
}

export function UrgentDialog({ busy, error, onSubmit, onCancel }) {
  const [reason, setReason] = useState(URGENT_REASONS[0]);
  const [note, setNote] = useState("");
  const unsafe = hnHint(note);
  return <Modal title="แจ้งภารกิจจำเป็น" onClose={onCancel} error={error}>
    <p>เลือกเหตุผลสั้น ๆ ไม่ใส่ข้อมูลผู้ป่วยหรือ HN · แจ้งย้อนหลังได้ประมาณ 48 ชั่วโมงหลังจบประชุม · ที่นั่งเดิมจะถูกคืน อาจารย์จะตรวจสอบกับตารางปฏิบัติงาน</p>
    <label>เหตุผล<select value={reason} onChange={(event) => setReason(event.target.value)}>{URGENT_REASONS.map((item) => <option key={item}>{item}</option>)}</select></label>
    <label>หมายเหตุสั้น ๆ (ไม่บังคับ)<textarea value={note} maxLength={URGENT_NOTE_MAX} onChange={(event) => setNote(event.target.value)} placeholder="เช่น ปฏิบัติงานตามตารางเวร" /></label>
    {unsafe && <p className="form-error" role="alert">กรุณาลบ HN หรือเลขยาวที่อาจระบุตัวผู้ป่วย</p>}
    <div className="seatmap-dialog-actions">
      <button type="button" className="secondary-button" onClick={onCancel}>ยกเลิก</button>
      <button type="button" className="primary-button" disabled={busy || unsafe} onClick={() => onSubmit({ reason, note })}>บันทึกภารกิจ</button>
    </div>
  </Modal>;
}

export function CorrectionDialog({ busy, error, onSubmit, onCancel }) {
  const [note, setNote] = useState("");
  const unsafe = hnHint(note);
  return <Modal title="ขอแก้ไขข้อมูลการเข้าร่วม" onClose={onCancel} error={error}>
    <p>บอกข้อมูลที่ควรแก้ไขและเหตุผลสั้น ๆ ไม่แนบข้อมูลผู้ป่วย อาจารย์จะตรวจสอบ</p>
    <label>รายละเอียด<textarea value={note} maxLength={CORRECTION_NOTE_MAX} onChange={(event) => setNote(event.target.value)} placeholder="เช่น เข้าห้องก่อนเริ่ม แต่ลืมสแกน QR" /></label>
    {unsafe && <p className="form-error" role="alert">กรุณาลบ HN หรือเลขยาวที่อาจระบุตัวผู้ป่วย</p>}
    <div className="seatmap-dialog-actions">
      <button type="button" className="secondary-button" onClick={onCancel}>ยกเลิก</button>
      <button type="button" className="primary-button" disabled={busy || unsafe || !note.trim()} onClick={() => onSubmit({ note })}>ส่งคำขอ</button>
    </div>
  </Modal>;
}

const COUNT_LABELS = [
  ["residents_attended", "Resident เข้าห้อง"], ["before_on_time", "เข้าก่อนเวลา"], ["after_on_time", "เข้าหลังเวลา"], ["staff_attended", "อาจารย์เข้าห้อง"],
  ["seated", "มีที่นั่ง"], ["reserve", "ที่นั่งเสริม"], ["urgent_pending", "ภารกิจจำเป็น รอตรวจ"], ["correction_pending", "คำขอแก้ไข รอตรวจ"], ["certifications", "รับรองผัง"],
];

// The requests of a session. Staff get the buttons (D7); nobody can decide their own request; without onReview the list is read-only.
export function RequestList({ requests, busy, onReview, ownerId }) {
  if (!requests?.length) return <p className="muted-empty">ไม่มีคำขอ</p>;
  const stateText = (request) => (request.state === "pending" ? "รอตรวจ"
    : `${request.state === "approved" ? "อนุมัติแล้ว" : "ไม่อนุมัติ"}${request.reviewed_by_name ? ` โดย ${request.reviewed_by_name}` : ""}`);
  return <ul className="seatmap-requests">{requests.map((request) => <li key={request.id}>
    <span><strong>{request.name}</strong> · {request.kind === "urgent" ? `ภารกิจจำเป็น: ${request.reason}` : "ขอแก้ไขข้อมูล"}{request.note ? ` · ${request.note}` : ""}<small>{thaiDateTime(request.created_at)} · {stateText(request)}</small></span>
    {onReview && request.state === "pending" && request.user_id !== ownerId && <span className="seatmap-actions">
      <button type="button" className="primary-button" disabled={busy} onClick={() => onReview(request.id, "approved")}>อนุมัติ</button>
      <button type="button" className="secondary-button" disabled={busy} onClick={() => onReview(request.id, "rejected")}>ไม่อนุมัติ</button>
    </span>}
    {onReview && request.state === "pending" && request.user_id === ownerId && <small>คำขอของคุณ · ให้อาจารย์ท่านอื่นตรวจ</small>}
  </li>)}</ul>;
}

export function AdminReportView({ report }) {
  return <div className="seatmap-report">
    <p className="seatmap-hint">ข้อมูลประกอบ ไม่ใช่คะแนนหรือเกณฑ์ลงโทษ · การคืนที่นั่งอัตโนมัติไม่ใช่หลักฐานว่าอยู่จนจบ</p>
    <dl className="seatmap-counts">{COUNT_LABELS.map(([key, label]) => <div key={key}><dt>{label}</dt><dd>{report.counts?.[key] ?? 0}</dd></div>)}</dl>
    <h4>คำขอ</h4>
    <p className="seatmap-hint">อาจารย์ (Staff) เป็นผู้อนุมัติคำขอ Admin ดูได้อย่างเดียว</p>
    <RequestList requests={report.requests} />
    {report.events?.length > 0 && <details><summary>บันทึกเหตุการณ์ทั้งหมด ({report.events.length})</summary>
      <ul className="seatmap-history">{report.events.map((event) => <li key={event.id}><time dateTime={event.at}>{thaiDateTime(event.at)}</time><span>{event.actor_name}{event.subject_name && event.subject_name !== event.actor_name ? ` → ${event.subject_name}` : ""} · {event.kind}{event.seat_code ? ` ${event.seat_code}` : ""}</span></li>)}</ul>
    </details>}
  </div>;
}
