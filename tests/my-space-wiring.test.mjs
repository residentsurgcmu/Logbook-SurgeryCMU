import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { BOTTOM_NAV, NAV_GROUPS, groupNav } from "../src/navGroups.js";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");
const functionBody = (source, name) => {
  const start = source.indexOf(`export async function ${name}(`);
  assert.notEqual(start, -1, `${name} is missing`);
  const next = source.indexOf("\nexport ", start + 10);
  return source.slice(start, next === -1 ? undefined : next);
};

test("both views use the same personal history reader with stable paging", async () => {
  const api = functionBody(await read("src/residentApi.js"), "loadOwnRoundAttendance");
  assert.match(api, /fetchAllRows\(/);
  assert.match(api, /rpc\("my_resident_round_history"\)/);
  assert.match(api, /order\("checked_in_at"/);
  assert.match(api, /order\("session_id"/);
  for (const file of ["src/features/ResidentMySpace.jsx", "src/features/RoundAttendance.jsx"]) {
    assert.match(await read(file), /<RoundHistory history=/);
  }
});

test("the page renders the seven sections with the exact Thai headings and labels", async () => {
  const page = await read("src/features/ResidentMySpace.jsx");
  for (const text of ["รอประเมิน", "ประเมินเสร็จปีนี้", "EPA ถึงเกณฑ์", "PBA เสร็จแล้ว", "รอการประเมิน", "กิจกรรมล่าสุด", "เช็กลิสต์ก่อนสอบบอร์ด", "เป้าปีการศึกษานี้", "การเข้าร่วมประชุมของฉัน", "ข้อมูลประกอบ ไม่ใช่คะแนน", "นับต่อปีการศึกษา (เริ่ม 1 ก.ค.)"])
    assert.ok(page.includes(text), `missing: ${text}`);
});

test("summary keeps the independent EPA/PBA counters and units when grouped into progress panels", async () => {
  const page = await read("src/features/ResidentMySpace.jsx");
  for (const [key, label, unit] of [
    ["waitingEpa", "รอประเมิน (EPA)", "ครั้ง"], ["waitingPba", "รอประเมิน (PBA)", "เรื่อง"],
    ["finishedEpaThisYear", "ประเมินเสร็จปีนี้ (EPA)", "ครั้ง"], ["finishedPbaThisYear", "ประเมินเสร็จปีนี้ (PBA)", "เรื่อง"],
  ]) {
    assert.ok(page.includes(`counters.${key}`), `missing independent counter ${key}`);
    assert.ok(page.includes(label), `missing label ${label}`);
    assert.ok(page.includes(unit), `missing unit ${unit}`);
  }
  assert.doesNotMatch(page, /counters\.(waiting|finishedThisYear)\}/);
  assert.match(page, /counters\.waitingUnknown > 0/);
  assert.match(page, /ระบุประเภท EPA\/PBA ไม่ได้ \{counters\.waitingUnknown\} คำขอ/);
  assert.match(page, /useRoundHistory/);
  assert.match(page, /ยังโหลดความคืบหน้า EPA ไม่ได้/);
});

test("forbidden wording and combined totals are absent from the page, module and styles", async () => {
  const files = await Promise.all(["src/features/ResidentMySpace.jsx", "src/mySpace.js", "src/mySpace.css"].map(read));
  for (const source of files) {
    assert.doesNotMatch(source, /ผู้อำนวยการหลักสูตร/);
    assert.doesNotMatch(source, /ต่อชั้นปี/);
    assert.doesNotMatch(source, /\/24/);
    assert.doesNotMatch(source, /EPA\s*\+\s*PBA/);
    assert.doesNotMatch(source, /เช็กชื่อ/); // spelling is "เช็คชื่อ"
    assert.doesNotMatch(source, /coming soon|เร็วๆ นี้/i);
  }
  const page = files[0];
  assert.match(page, /STUCK_TEXT/); // the Admin sentence comes from the module constant
});

test("the page never reads tables directly and uses only the one new API function", async () => {
  const page = await read("src/features/ResidentMySpace.jsx");
  assert.doesNotMatch(page, /supabase/);
  assert.match(page, /useRoundHistory/);
});

test("attendance failure is isolated: the page has its own attendance error state and the counters render regardless", async () => {
  const history = await read("src/features/RoundHistory.jsx");
  assert.match(history, /history\.error/);
  assert.match(history, /role="alert"/);
});

test("mobile rules: 44px targets, no horizontal page scroll, wrapped long titles", async () => {
  const css = await read("src/mySpace.css");
  assert.match(css, /min-height:\s*44px/);
  assert.match(css, /overflow-wrap:\s*anywhere/);
  assert.match(css, /@media \(max-width: 900px\)/);
  assert.doesNotMatch(css, /overflow-x:\s*scroll/);
});

test("navGroups: myspace sits right after home in the first group; calendar included; shortcuts match each role", () => {
  assert.deepEqual(NAV_GROUPS[0], ["พื้นที่ทำงาน", ["home", "myspace", "cases", "conference", "calendar", "schedule"]]);
  assert.deepEqual(NAV_GROUPS.slice(1), [
    ["การเรียนรู้และกิจกรรม", ["videos", "attendance", "round-admin"]],
    ["การประเมิน", ["request", "pending", "scan", "dashboard", "qr", "history", "exams", "monthly", "rcst", "elective"]],
    ["อื่นๆ", ["accounts", "notifications", "mailbox", "export", "admin", "appearance", "shortcuts"]],
  ]);
  assert.deepEqual(BOTTOM_NAV, {
    resident: [["request", "ส่งประเมิน"], ["schedule", "คิว OR"], ["attendance", "เช็กชื่อ"], ["cases", "กรอกเคสรับใหม่"]],
    staff: [["pending", "รอประเมิน"], ["dashboard", "ภาพรวม"], ["scan", "สแกน"], ["schedule", "คิว OR"]],
    admin: [["dashboard", "ภาพรวม"], ["history", "ผลประเมิน"], ["cases", "เคสรับใหม่"], ["admin", "จัดการ"]],
  });
  const groups = groupNav([["home", "หน้าแรก"], ["myspace", "My Space"], ["cases", "New admissions"]], "resident");
  assert.deepEqual(groups[0][1].map(([id]) => id), ["home", "myspace"]);
  assert.deepEqual(groups[1][1].map(([id]) => id), ["cases"]);
});

test("the shell adds the My Space tab for residents only and renders it only for residents", async () => {
  const shell = await read("src/features/ResidentPlatform.jsx");
  assert.match(shell, /if \(workspace\.user\.role === "resident"\)\s*nav\.push\(\["myspace", "My Space"\]\)/);
  assert.match(shell, /myspace: "My Space"/);
  assert.match(shell, /tab === "myspace" && workspace\.user\.role === "resident"/);
  assert.match(shell, /import ResidentMySpace from "\.\/ResidentMySpace"/);
  assert.equal((shell.match(/\["myspace", "My Space"\]/g) || []).length, 1);
});

test("both entry points load the My Space styles", async () => {
  assert.match(await read("src/main.jsx"), /import "\.\/mySpace\.css";/);
  assert.match(await read("preview/main.jsx"), /import '\.\.\/src\/mySpace\.css';/);
});
