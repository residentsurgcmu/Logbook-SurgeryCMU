import assert from "node:assert/strict";
import test from "node:test";
import { buildAdminFollowup } from "../src/adminFollowup.js";

const now = Date.parse("2026-12-04T03:00:00Z");
const ago = (days, extra = 0) => new Date(now - days * 86400000 + extra).toISOString();
const account = (id, active = true) => ({ user_id: id, full_name: "Fixture " + id, active });
const invite = (id, status, sentAt = null) => ({ user_id: id, mail_status: status, sent_at: sentAt });
const request = (id, status, at) => ({ id, status, submitted_at: at, resident_id: "r", staff_id: "s",
  resident_template_definitions: { template_code: "PBA-01" } });

test("invite follow-up counts each eligible account by its latest confirmed state", () => {
  const accounts = ["self", "failed", "limited", "old", "recent", "activated", "unknown", "sending", "never"].map(id => account(id));
  accounts.push(account("inactive", false));
  const states = [
    invite("self", "failed"), invite("inactive", "failed"), invite("failed", "failed", ago(5)),
    invite("limited", "rate_limited"), invite("old", "sent", ago(1)), invite("recent", "sent", ago(1, 1)),
    { ...invite("activated", "failed"), activated_at: ago(3) }, invite("unknown", "unknown", ago(9)),
    invite("sending", "sending", ago(2)), invite("never", null),
  ];
  const summary = buildAdminFollowup(accounts, states, [], "self", now);
  assert.deepEqual(summary.failed.map(item => item.id), ["failed", "limited"]);
  assert.deepEqual(summary.waiting.map(item => [item.id, item.days]), [["old", 1], ["recent", 0]]);
  assert.equal(summary.count, 3);
  const resent = states.map(row => row.user_id === "failed" ? invite("failed", "sent", ago(0)) : row);
  assert.equal(buildAdminFollowup(accounts, resent, [], "self", now).count, 2);
  assert.throws(() => buildAdminFollowup(accounts, [], [], "self", now), /Incomplete/);
});

test("pending requests use elapsed whole days, resolve both parties, and leave the bell when completed or cancelled", () => {
  const accounts = [account("r"), account("s")];
  const states = accounts.map(row => invite(row.user_id, null));
  const requests = [
    request("new", "pending", ago(7, 1)), request("done", "completed", ago(10)),
    request("old", "pending", ago(7)), request("cancelled", "cancelled", ago(20)),
  ];
  const summary = buildAdminFollowup(accounts, states, requests, "self", now);
  assert.deepEqual(summary.requests.map(row => [row.id, row.days]), [["old", 7], ["new", 6]]);
  assert.deepEqual([summary.requests[0].residentName, summary.requests[0].staffName, summary.requests[0].template],
    ["Fixture r", "Fixture s", "PBA-01"]);
  assert.equal(summary.count, 1);
  requests[2].status = "completed";
  assert.equal(buildAdminFollowup(accounts, states, requests, "self", now).count, 0);
});
