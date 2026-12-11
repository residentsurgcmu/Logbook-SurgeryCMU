import React, { useEffect, useMemo, useState } from "react";
import { buildAssessmentInbox } from "../assessmentInbox";
import { listMyNotificationHistory } from "../residentApi";
import NotificationPages from "../components/NotificationPages";

const stamp = new Intl.DateTimeFormat("th-TH", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Bangkok" });
function timeLabel(value) {
  const time = Date.parse(value);
  return Number.isFinite(time) ? stamp.format(time) : "";
}

export default function AssessmentInbox({ workspace, items, receipts, onRead, onOpen, readError, embedded = false }) {
  const unread = items.filter(item => item.isUnread);
  const [view, setView] = useState(embedded && !unread.length ? "history" : "unread");
  const [busy, setBusy] = useState("");
  const [archive, setArchive] = useState(null);
  const [archiveError, setArchiveError] = useState(false);
  const [retry, setRetry] = useState(0);
  // The workspace carries the latest 100 individual events plus every unread
  // event. Fetch the older read history only when the recipient asks for it.
  const needsArchive = view === "history" && (workspace.notificationHistoryMayContinue ?? workspace.notifications.length >= 100);
  const recipient = workspace.user.id;
  const recent = workspace.notifications;
  useEffect(() => {
    if (!needsArchive || archive?.source === recent) return;
    let current = true;
    setArchiveError(false);
    listMyNotificationHistory(recipient).then(rows => {
      if (current) setArchive({ source: recent, rows });
    }).catch(() => { if (current) setArchiveError(true); });
    return () => { current = false; };
  }, [needsArchive, recipient, recent, archive, retry]);

  const history = useMemo(() => {
    if (!needsArchive || archive?.source !== recent) return items;
    return buildAssessmentInbox(workspace, archive.rows, receipts);
  }, [needsArchive, archive, recent, items, workspace, receipts]);
  const visible = view === "history" ? history : unread;
  async function acknowledge(item) {
    if (!item.unreadIds.length) return;
    setBusy(item.key);
    try { await onRead(item.unreadIds); }
    finally { setBusy(""); }
  }
  function openItem(item) {
    if (item.unreadIds.length) void acknowledge(item);
    onOpen(item);
  }

  return <section className="resident-panel notification-inbox" aria-label="กล่องแจ้งเตือน">
    {!embedded && <h2>กล่องแจ้งเตือน</h2>}
    <div className="inbox-switch" role="group" aria-label="เลือกรายการแจ้งเตือน">
      <button type="button" aria-pressed={view === "unread"} onClick={() => setView("unread")}>ยังไม่อ่าน ({unread.length})</button>
      <button type="button" aria-pressed={view === "history"} onClick={() => setView("history")}>ประวัติทั้งหมด</button>
    </div>
    {readError && <p className="form-error" role="alert">{readError}</p>}
    {needsArchive && archive?.source !== recent && (archiveError
      ? <p role="alert">โหลดประวัติเก่าไม่สำเร็จ <button type="button" className="text-button" onClick={() => setRetry(n => n + 1)}>ลองโหลดอีกครั้ง</button></p>
      : <p role="status">กำลังโหลดประวัติเก่า…</p>)}
    {!visible.length ? <p className="notification-empty">{view === "history" ? "ยังไม่มีประวัติการแจ้งเตือน" : "ไม่มีการแจ้งเตือนใหม่"}</p> :
      <NotificationPages key={view} rows={visible} label="หน้ารายการแจ้งเตือน">
        {page => <ul className="inbox-list">{page.map(item => <li key={item.key}>
          <div className="inbox-item-copy">
            <strong>{item.title || "การแจ้งเตือน"}</strong>
            <small>{[item.status, timeLabel(item.latest.created_at)].filter(Boolean).join(" · ")}</small>
            <details className="inbox-events">
              <summary>ข้อความต้นฉบับ{item.events.length > 1 && ` (${item.events.length})`}</summary>
              {item.events.map(event => <p key={event.id}><strong>{event.title}</strong> {event.message} <small>{timeLabel(event.created_at)}</small></p>)}
            </details>
          </div>
          <div className="inbox-actions">
            {item.mailboxThreadId && <a className="secondary-button" href={`?mailboxThread=${encodeURIComponent(item.mailboxThreadId)}`}
              onClick={event => { if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {event.preventDefault(); onOpen(item);} }}>เปิดเรื่อง</a>}
            {item.monthlyNoticeId && <a className="secondary-button" href={`?monthlyNotice=${encodeURIComponent(item.monthlyNoticeId)}`}
              onClick={event => {
                if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                event.preventDefault(); onOpen(item);
              }}>เปิดผลรายเดือน</a>}
            {(item.request || item.assessmentId) && <button type="button" className="secondary-button" onClick={() => openItem(item)}>
              {item.request ? "เปิดแบบประเมิน" : "ดูผลประเมิน"}
            </button>}
            {item.isUnread && !item.monthlyNoticeId && !item.mailboxThreadId && <button type="button" className="text-button" disabled={Boolean(busy)} onClick={() => acknowledge(item)}
              aria-label={`ทำเครื่องหมายว่าอ่านแล้ว · ${item.title}`}>{busy === item.key ? "กำลังบันทึก…" : "อ่านแล้ว"}</button>}
          </div>
        </li>)}</ul>}
      </NotificationPages>}
  </section>;
}
