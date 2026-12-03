import assert from "node:assert/strict";
import test from "node:test";
import { roundHistoryView } from "../src/roundHistory.js";

test("July rollover is Bangkok midnight and counts rounds, even on the same day", () => {
  const rows = [
    { session_id: "last-year", checked_in_at: "2026-06-30T16:59:59Z", conference_name: null },
    { session_id: "a", checked_in_at: "2026-06-30T17:00:00Z", conference_name: null },
    { session_id: "b", checked_in_at: "2026-07-01T08:00:00Z", conference_name: "Upper GI" },
    { session_id: "next-year", checked_in_at: "2027-06-30T17:00:00Z", conference_name: "Next year" },
  ];
  const view = roundHistoryView(rows, "2026-07-01", "breakout");
  assert.deepEqual(view.counts, { all: 2, central: 1, breakout: 1 });
  assert.deepEqual(view.matches.map((row) => row.session_id), ["b"]);
  assert.equal(roundHistoryView(rows, null).counts.all, 4);
});

test("filtering finds an older breakout beyond the first 20 central rounds", () => {
  const rows = Array.from({ length: 21 }, (_, i) => ({
    session_id: `central-${i}`, checked_in_at: "2026-08-04T09:00:00+07:00",
  }));
  const breakout = { session_id: "older", checked_in_at: "2026-08-01T09:00:00+07:00", conference_name: "Trauma" };
  assert.deepEqual(roundHistoryView([...rows, breakout], "2026-07-01", "breakout").matches, [breakout]);
});
