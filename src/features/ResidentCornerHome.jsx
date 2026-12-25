import { SCHEDULE_TITLE } from "../embedLinkRules";
import React from "react";
import LoginArtwork from "../components/LoginArtwork";
import { bangkokInput, calendarDayLabel } from "../calendarRules";
import { BedIcon, BookIcon, CalendarIcon, ChevronIcon, ClipboardIcon, MicIcon, BellIcon, KeyIcon } from "../components/Icons";
import { cornerSummary, CORNER_SERVICES } from "../residentCorner";
import "./residentHome.css";

const welcomeDate = new Intl.DateTimeFormat("th-TH", {
  timeZone: "Asia/Bangkok", weekday: "long", day: "numeric", month: "short", year: "numeric",
});

function Shortcut({ title, description, icon: Icon, onClick }) {
  return <button type="button" className="corner-shortcut" onClick={onClick}>
    <span className="corner-shortcut-icon"><Icon size={22} /></span>
    <span><strong>{title}</strong><small>{description}</small></span><ChevronIcon size={18} />
  </button>;
}

export default function ResidentCornerHome({ theme, workspace, onNavigate, onOpenPendingRequests, onOpenRequest, adminFollowupCount, personalUnreadCount }) {
  const { user } = workspace;
  const staff = user.role === "staff";
  const admin = user.role === "admin";
  const resident = user.role === "resident";
  const summary = cornerSummary(workspace, personalUnreadCount);
  const names = new Map((workspace.allProfiles || workspace.profiles).map((person) => [person.id, person.name]));
  const now = new Date();
  const day = bangkokInput(now).slice(0, 10);
  const inbox = <button type="button" className="corner-inbox" onClick={() => onNavigate("notifications")}>
    <BellIcon /><span>{admin ? "งานที่ Admin ต้องติดตาม" : "การแจ้งเตือนที่ยังไม่อ่าน"}</span>
    <strong>{admin ? adminFollowupCount ?? "—" : summary.unread}</strong><ChevronIcon size={18} />
  </button>;
  const training = <section className="resident-panel corner-training">
    <div className="corner-panel-heading">
      <h2>การฝึกอบรม EPA / PBA</h2>
      {resident ? <button type="button" className="text-button" aria-label="ดูภาพรวม EPA / PBA" onClick={() => onNavigate("dashboard")}>
        ดูรายละเอียด <span aria-hidden="true">→</span>
      </button> : <BookIcon />}
    </div>
    <div className="corner-metrics">
      <button type="button" onClick={resident ? onOpenPendingRequests : () => onNavigate(staff ? "pending" : "dashboard")}>
        <strong>{summary.pending.length}</strong>
        <span>{admin ? "คำขอรอประเมินในระบบ" : staff ? "คำขอที่รอฉันประเมิน" : "รอ Staff ประเมิน"}</span>
        {resident && <ChevronIcon size={16} />}
      </button>
      <button type="button" onClick={() => onNavigate("history")}>
        <strong>{summary.completed}</strong>
        <span>{staff ? "ฉันประเมินแล้ว" : admin ? "ผลประเมินในระบบ" : "ผลประเมินของฉัน"}</span>
        {resident && <ChevronIcon size={16} />}
      </button>
    </div>
    {!resident && <button type="button" className="text-button" onClick={() => onNavigate("dashboard")}>เปิดภาพรวม EPA / PBA →</button>}
  </section>;
  return <div className={resident ? "corner-home resident-home" : "corner-home"} data-home-theme={theme}>
    <section className="corner-welcome" aria-label="พื้นที่ทำงานของคุณ">
      <div className="corner-welcome-copy"><p className="corner-welcome-date"><time dateTime={day} aria-label={calendarDayLabel(day)}>{welcomeDate.format(now)}</time></p>
        {resident ? <div className="resident-home-identity">
          <h1>{user.name || "Resident Corner"}</h1>
          {user.pgy ? <span>PGY {user.pgy}</span> : null}
        </div> : <>
          <h2>{staff ? "งานสอนและการประเมิน" : "ดูแลพื้นที่ทำงานของภาควิชา"}</h2>
          <p>{staff ? "ติดตามคำขอประเมิน ให้ feedback และเตรียมเคสสำหรับการสอน" : "จัดการสมาชิก กิจกรรม และติดตามภาพรวมการฝึกอบรม"}</p>
        </>}
      </div>
      <button type="button" className="primary-button" aria-label={resident ? "เปิด My Space" : undefined}
        onClick={() => onNavigate(staff ? "pending" : admin ? "admin" : "myspace")}>{staff ? "เปิดคิวประเมิน" : admin ? "จัดการระบบ" : "My Space"}<ChevronIcon size={18} /></button>
      <div className="corner-home-art" aria-hidden="true"><LoginArtwork theme={theme} /></div>
    </section>
    {admin && inbox}
    <div className="corner-columns">
      <div className="corner-stack">
        {resident && training}
        {staff ? <section className="resident-panel corner-queue">
          <div className="corner-panel-heading"><h2>คิวประเมินของคุณ</h2><span className="corner-count">{summary.pending.length} รายการ</span></div>
          {summary.pending.length ? summary.pending.slice(0, 4).map((request) => <div className="corner-queue-item" key={request.id}>
            <div><small>{names.get(request.resident_id) || "Resident"} · {request.resident_template_definitions?.template_code || "EPA/PBA"}</small><strong>{request.procedure_or_activity || request.resident_template_definitions?.title || "คำขอประเมิน"}</strong></div>
            <button type="button" className="secondary-button" onClick={() => onOpenRequest(request)}>ประเมิน</button>
          </div>) : <p className="corner-empty">ไม่มีคำขอรอประเมินที่ส่งถึงคุณ</p>}
          <button type="button" className="text-button" onClick={() => onNavigate("pending")}>ดูคิวประเมินทั้งหมด →</button>
        </section> : null}
        <section className="resident-panel corner-tasks">
          <div className="corner-panel-heading"><h2>{staff ? "งานสอนและทบทวนเคส" : "งานของฉัน"}</h2><span className="corner-eyebrow">DAILY WORK</span></div>
          <Shortcut title={admin ? "New admissions" : resident ? "กรอกเคสรับใหม่" : "ดูเคสรับใหม่"} description={staff ? "ดูรายการเคสและรายละเอียดเพื่อเตรียมสอน" : "เปิดเคส อัปเดตรายละเอียด และเพิ่มภาพประกอบ"} icon={BedIcon} onClick={() => onNavigate("cases")} />
          <Shortcut title={admin ? "Friday conference" : "เตรียมนำเสนอเคสวันศุกร์"} description="ทบทวนเคสตามช่วงวันและเตรียมการนำเสนอ" icon={MicIcon} onClick={() => onNavigate("conference")} />
          <Shortcut title={admin ? "จัดกิจกรรมและเช็คชื่อ" : "เช็กชื่อ / เข้าห้องประชุม"} description={admin ? "MM / Grand Round" : "สแกน QR เลือกที่นั่ง หรือดูประวัติการเข้าร่วม"} icon={CalendarIcon} onClick={() => onNavigate(admin ? "round-admin" : "attendance")} />
        </section>
        {!resident && training}
      </div>
      <div className="corner-stack">
        <section className="corner-conference">
          <p className="corner-eyebrow">FRIDAY CONFERENCE</p><h2>จากงาน service<br />สู่การเรียนรู้ร่วมกัน</h2>
          <p>เปิดรายการเคสและภาพประกอบ เพื่อเตรียมอภิปรายในการประชุมวันศุกร์</p>
          <button type="button" className="secondary-button" onClick={() => onNavigate("conference")}>เตรียมประชุม <ChevronIcon size={18} /></button>
        </section>
        <section className="resident-panel corner-tasks">
          <div className="corner-panel-heading"><h2>{admin ? "แหล่งเรียนรู้และตารางงาน" : "งานบริการ"}</h2></div>
          {admin && <Shortcut title="คลังวิดีโอ" description="ยังไม่เชื่อมแหล่งวิดีโอ" icon={BookIcon} onClick={() => onNavigate("videos")} />}
          <Shortcut title={SCHEDULE_TITLE} description={admin ? CORNER_SERVICES.schedule.note : "ดูตารางห้องผ่าตัด Rotation และเวรวันนี้"} icon={CalendarIcon} onClick={() => onNavigate("schedule")} />
          {admin && <Shortcut title="Microsoft 365 / Google" description="ยังไม่เปิดใช้งาน" icon={KeyIcon} onClick={() => onNavigate("accounts")} />}
        </section>
        {!admin && inbox}
      </div>
    </div>
  </div>;
}

export function CornerService({ service, onNavigate }) {
  const info = CORNER_SERVICES[service];
  if (!info) return null;
  return <section className="resident-panel corner-service">
    <p className="corner-eyebrow">RESIDENT CORNER</p><h2>{info.subtitle}</h2>
    <p>{info.note}</p><div className="corner-service-grid">{info.items.map((item) => <div key={item}><ClipboardIcon size={24} /><h3>{item}</h3><span className="corner-count">ยังไม่เปิดใช้งาน</span></div>)}</div>
    <button type="button" className="secondary-button" onClick={() => onNavigate("home")}>กลับหน้าแรก</button>
  </section>;
}
