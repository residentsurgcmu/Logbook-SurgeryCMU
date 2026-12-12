import { test } from "node:test";
import assert from "node:assert/strict";
import { assessmentLabel } from "../src/assessmentLabel.js";

test("queue, history and request labels only drop duplicated template codes", () => {
  const label = (template_code, title) => assessmentLabel({template_code, title});
  assert.deepEqual(label("EPA-2", "EPA 2 Management of acute abdomen"), {code:"EPA-2", title:"Management of acute abdomen"});
  assert.equal(label("EPA-7-L3", "EPA 7 Basic Laparoscopic surgical skill Level 3").title, "Basic Laparoscopic surgical skill Level 3");
  assert.equal(label("PBA-02", "PBA Appendectomy").title, "Appendectomy");
  assert.equal(label("PBA-02", "PBA-02").title, "Appendectomy");
  assert.equal(label("EPA-2", "EPA 12 Test").title, "EPA 12 Test");
  assert.equal(label("EPA-7-L3", "EPA-7-L1-L2 Test").title, "EPA-7-L1-L2 Test");
  assert.equal(label(null, "EPA 1 Example").title, "EPA 1 Example");
  assert.equal(assessmentLabel(null).title, "—");
});
