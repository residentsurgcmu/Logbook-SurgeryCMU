import { inviteState } from "./adminInviteState.js";
import { pendingAgeDays, STALE_PENDING_DAYS } from "./residentAnalytics.js";

// Time to follow up with the recipient, independent of the Auth token's lifetime.
export const INVITE_FOLLOWUP_DAYS = 1;
export const FOLLOWUP_THRESHOLDS = {
  inviteReminderDays: INVITE_FOLLOWUP_DAYS,
  requestReminderDays: STALE_PENDING_DAYS,
};

export function buildAdminFollowup(accounts, inviteStates, pendingRequests, actorId, now = Date.now()) {
  const byId = new Map(accounts.map(account => [account.user_id, account]));
  const states = new Map(inviteStates.map(state => [state.user_id, state]));
  const failed = [], waiting = [];
  for (const account of accounts) {
    if (!account.active || account.user_id === actorId || account.is_self) continue;
    const row = states.get(account.user_id);
    // The RPC returns a row even when a user has no invitation history. Missing
    // rows can occur when a concurrent account change interrupts this snapshot.
    if (!row) throw new Error("Incomplete invitation state");
    const state = inviteState(row);
    const item = { id: account.user_id, name: account.full_name, label: state.label, sentAt: row.sent_at };
    if (state.key === "failed") failed.push(item);
    if (state.key === "sent") waiting.push({ ...item, days: pendingAgeDays(row.sent_at, now) });
  }
  waiting.sort((a, b) => Date.parse(a.sentAt) - Date.parse(b.sentAt));
  const requests = pendingRequests.filter(request => request.status === "pending").map(request => ({
    id: request.id,
    residentName: byId.get(request.resident_id)?.full_name || "ไม่พบชื่อ Resident",
    staffName: byId.get(request.staff_id)?.full_name || "ไม่พบชื่อ Staff",
    template: request.resident_template_definitions?.template_code || "EPA/PBA",
    submittedAt: request.submitted_at,
    days: pendingAgeDays(request.submitted_at, now),
  })).sort((a, b) => Date.parse(a.submittedAt) - Date.parse(b.submittedAt));
  const count = failed.length + waiting.filter(item => item.days >= INVITE_FOLLOWUP_DAYS).length +
    requests.filter(item => item.days >= STALE_PENDING_DAYS).length;
  return { ...FOLLOWUP_THRESHOLDS, failed, waiting, requests, count };
}
