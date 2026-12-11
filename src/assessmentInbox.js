const workEvents = new Set(["assessment_requested", "assessment_reminder"]);

function newestFirst(a, b) {
  const difference = (Date.parse(b.created_at) || 0) - (Date.parse(a.created_at) || 0);
  return difference || String(b.id || "").localeCompare(String(a.id || ""));
}

export function buildAssessmentInbox(workspace, notifications = workspace.notifications || [], receipts = new Map()) {
  const { user } = workspace;
  const requests = new Map((workspace.requests || []).map(row => [row.id, row]));
  const assessments = new Map((workspace.assessments || []).map(row => [row.id, row]));
  const availableForms = new Set((workspace.templates || []).map(row => row.id));
  const people = new Map((workspace.allProfiles || workspace.profiles || []).map(row => [row.id, row.name]));
  const groups = new Map();
  notifications.forEach((event, index) => {
    if (event.recipient_id !== user.id) return;
    const key = event.notification_type === "mailbox_reply" && event.mailbox_thread_id ? "mailbox:" + event.mailbox_thread_id : event.notification_type === "monthly_published" ? "monthly:" + event.id : event.request_id || event.id || "event-" + index;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(event);
  });
  const items = [];
  for (const [key, events] of groups) {
    events.sort(newestFirst);
    const latest = events[0];
    const linked = requests.get(latest.request_id);
    const request = linked && (linked.staff_id === user.id || linked.resident_id === user.id) ? linked : null;
    const signed = request && assessments.get(request.assessment_id);
    const result = signed && (signed.evaluator_id === user.id || signed.resident_id === user.id) ? signed : null;
    const waiting = request?.status === "pending" && request.staff_id === user.id && user.role === "staff";
    const canAssess = waiting && availableForms.has(request.template_id);
    const workOnly = events.every(event => workEvents.has(event.notification_type));
    // A reminder is another event for the same task. Once it is closed, old
    // prompts belong in history even if the recipient never opened them.
    const archivedPrompt = workOnly && !waiting;
    const unread = events.filter(event => !event.read_at && !receipts.has(event.id));
    const counterpart = request && people.get(request.staff_id === user.id ? request.resident_id : request.staff_id);
    const form = request?.resident_template_definitions?.template_code || result?.resident_template_definitions?.template_code;
    let status = "";
    if (waiting && !canAssess) status = "รอประเมิน · แบบประเมินไม่พร้อมใช้งาน";
    else if (waiting) status = events.some(event => event.notification_type === "assessment_reminder") ? "รอคุณประเมิน · เตือนครบ 24 ชั่วโมงแล้ว" : "รอคุณประเมิน";
    else if (request?.status === "completed") status = "ประเมินเสร็จแล้ว";
    else if (request?.status === "cancelled") status = "ยกเลิกคำขอแล้ว";
    else if (latest.request_id) status = "ไม่มีรายการให้เปิดในขณะนี้";
    items.push({
      key, events, latest, title: form ? [form, counterpart].filter(Boolean).join(" · ") : latest.title,
      mailboxThreadId: latest.notification_type === "mailbox_reply" ? latest.mailbox_thread_id : null,
      monthlyNoticeId: latest.notification_type === "monthly_published" && user.role === "resident" ? latest.id : null,
      status, unreadIds: unread.map(event => event.id).filter(Boolean), isUnread: unread.length > 0 && !archivedPrompt,
      request: canAssess && workOnly ? request : null,
      assessmentId: request?.status === "completed" && result ? result.id : null,
    });
  }
  return items.sort((a, b) => newestFirst(a.latest, b.latest));
}
