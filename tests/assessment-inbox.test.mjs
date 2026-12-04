import assert from "node:assert/strict";
import test from "node:test";
import { buildAssessmentInbox } from "../src/assessmentInbox.js";
import { cornerSummary } from "../src/residentCorner.js";

const request = { id: "case", template_id: "form", resident_id: "r", staff_id: "s", status: "pending",
  resident_template_definitions: { template_code: "EPA-1" } };
const result = { id: "result", resident_id: "r", evaluator_id: "s" };
const event = (id, type, day, extra = {}) => ({ id, recipient_id: "s", request_id: "case", notification_type: type,
  created_at: "2026-12-0" + day + "T09:00:00Z", ...extra });
const staff = { user: { id: "s", role: "staff" }, profiles: [{ id: "r", name: "Resident A" }],
  templates: [{ id: "form" }], assessments: [], requests: [request], notifications: [
    event("new", "assessment_requested", 1), event("later", "assessment_reminder", 3),
    event("other-inbox", "assessment_requested", 2, { recipient_id: "somebody-else" }),
  ] };

test("one pending request has one actionable row and one badge across its initial and reminder events", () => {
  const [item] = buildAssessmentInbox(staff);
  assert.equal(item.title, "EPA-1 · Resident A");
  assert.equal(item.request.id, "case");
  assert.deepEqual(item.events.map(row => row.id), ["later", "new"]);
  assert.equal(cornerSummary(staff).unread, 1);
  const oneRead = new Map([["new", "read"]]);
  assert.deepEqual(buildAssessmentInbox(staff, staff.notifications, oneRead)[0].unreadIds, ["later"]);
  oneRead.set("later", "read");
  assert.equal(buildAssessmentInbox(staff, staff.notifications, oneRead)[0].isUnread, false);
  assert.equal(cornerSummary(staff).pending.length, 1);
});

test("old prompts stop counting after completion or cancellation even when never marked read", () => {
  for (const [status, target] of [["completed", "result"], ["cancelled", null]]) {
    const data = { ...staff, requests: [{ ...request, status, assessment_id: "result" }], assessments: [result] };
    const [item] = buildAssessmentInbox(data);
    assert.equal(item.isUnread, false);
    assert.equal(item.request, null);
    assert.equal(item.assessmentId, target);
    assert.equal(cornerSummary(data).unread, 0);
    assert.equal(item.events.length, 2);
    assert.equal(item.events[0].read_at, undefined);
  }
});

test("results open for the addressed participant, including an admin with their own old results", () => {
  const data = { ...staff, user: { id: "r", role: "admin" }, requests: [{ ...request, status: "completed", assessment_id: "result" }],
    assessments: [result], notifications: [
      event("mine", "assessment_completed", 3, { recipient_id: "r" }), event("foreign", "assessment_completed", 3),
    ] };
  const items = buildAssessmentInbox(data);
  assert.equal(items.length, 1);
  assert.equal(items[0].isUnread, true);
  assert.equal(items[0].assessmentId, "result");
  assert.equal(buildAssessmentInbox({ ...data, assessments: [{ ...result, resident_id: "other" }] })[0].assessmentId, null);
  assert.equal(buildAssessmentInbox({ ...data, requests: [{ ...request, resident_id: "other" }] })[0].request, null);
});

test("unavailable links stay readable without offering an unrelated assessment; legacy events stay separate", () => {
  const rows = [event("old", "assessment_reminder", 2), event("message", null, 1, { request_id: null }),
    event("seen", null, 3, { request_id: null, read_at: "2026-12-03" })];
  const items = buildAssessmentInbox({ ...staff, requests: [] }, rows);
  assert.deepEqual(items.map(x => [x.key, x.isUnread]), [["seen", false], ["case", false], ["message", true]]);
  assert.ok(items.every(x => !x.request && !x.assessmentId));
  assert.equal(buildAssessmentInbox({ ...staff, templates: [] })[0].request, null);
});
