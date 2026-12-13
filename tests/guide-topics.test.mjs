import test from "node:test";
import assert from "node:assert/strict";
import { searchTopics, topicsFor } from "../src/features/guide/topics.mjs";

const all = [
  "calendar", "schedule", "mailbox", "appearance", "notifications", "shortcuts", "exams",
  "history", "cases", "conference", "attendance", "monthly", "admin", "round-admin", "scan", "pending",
  "qr", "myspace", "request", "unknown",
].map((id) => [id, id]);
const ids = (topics) => topics.map(({ id }) => id);

test("each role starts with its main task even when menus arrive in a different order", () => {
  for (const [role, first, hidden] of [
    ["resident", "request", ["pending", "scan", "monthly", "admin", "round-admin"]],
    ["staff", "pending", ["request", "myspace", "qr", "admin", "round-admin"]],
    ["admin", "exams", ["request", "myspace", "qr", "scan", "pending", "shortcuts", "attendance"]],
  ]) {
    const topics = topicsFor(role, all);
    assert.equal(topics[0].id, first);
    assert.equal(new Set(ids(topics)).size, topics.length);
    for (const id of [...hidden, "unknown"]) assert.ok(!ids(topics).includes(id));
    for (const topic of topics) {
      assert.ok(topic.steps.length >= 2 && topic.steps.length <= 4);
      for (const text of [topic.title, topic.summary, topic.keywords, ...topic.steps]) {
        assert.ok(typeof text === "string" && text.trim());
      }
    }
  }
});

test("only offered destinations appear, including optional features", () => {
  assert.deepEqual(topicsFor("staff", []), []);
  assert.deepEqual(topicsFor("__proto__", all), []);
  assert.deepEqual(topicsFor(null, all), []);
  assert.deepEqual(topicsFor("admin"), []);
  assert.deepEqual(ids(topicsFor("resident", [["calendar", "ปฏิทิน"], ["calendar", "กิจกรรม"]])), ["calendar"]);
  assert.deepEqual(ids(topicsFor("admin", [["mailbox", "กล่องร่วมทีมดูแล"]])), ["mailbox"]);
  assert.match(topicsFor("resident", [["mailbox", "แจ้งปัญหา / ติดต่อ Admin"]])[0].steps.join(" "), /ส่งเรื่อง/);
  assert.match(topicsFor("admin", [["mailbox", "กล่องร่วมทีมดูแล"]])[0].steps.join(" "), /รับเรื่องนี้/);
});

test("search accepts mixed case, flexible separators, Thai labels and words in steps", () => {
  const topics = topicsFor("resident", [...all, ["request", "ส่งแบบประเมิน"]]);
  assert.equal(searchTopics(topics, "  "), topics);
  assert.deepEqual(ids(searchTopics(topics, "ส่งแบบประเมิน ePa/Pba")), ["request"]);
  assert.deepEqual(ids(searchTopics(topics, "my-space สอบบอร์ด")), ["myspace"]);
  assert.deepEqual(ids(searchTopics(topics, "เช็คชื่อ SeAtInG")), ["attendance"]);
  assert.deepEqual(ids(searchTopics(topics, "เช็กชื่อ 3D")), ["attendance"]);
  assert.deepEqual(ids(searchTopics(topics, " xray คะแนน ")), ["exams"]);
  assert.deepEqual(searchTopics(topics, "นำเข้า Excel"), []);
  assert.deepEqual(ids(searchTopics(topicsFor("admin", all), "นำเข้า Excel")), ["exams"]);
  assert.equal(searchTopics(topicsFor("staff", all), "QR EPA")[0].id, "pending");
});

test("changing a walkthrough cannot change the original topics", () => {
  const [intro] = topicsFor("resident", all);
  intro.steps.pop();
  assert.equal(topicsFor("resident", all)[0].steps.length, intro.steps.length + 1);
});
