import assert from "node:assert/strict";
import test from "node:test";
import { BOTTOM_NAV, bottomNav } from "../src/navGroups.js";

for (const role of ["staff", "resident"]) {
  test(role + " can replace three slots while keeping scan centered", () => {
    const defaults = BOTTOM_NAV[role];
    const nav = [...defaults, ["home", "หน้าแรก"], ["shortcuts", "จัดเมนูลัด"]];
    const ids = ["home", defaults[3][0], defaults[0][0]];
    assert.deepEqual(bottomNav(role, nav, ids).map(([id]) => id), [ids[0], ids[1], defaults[2][0], ids[2]]);
    for (const invalid of ["admin", "shortcuts", defaults[2][0], ids[0]]) {
      assert.deepEqual(bottomNav(role, nav, [ids[0], ids[1], invalid]), defaults);
    }
  });
}

test("case shortcuts use the compact label for both roles", () => {
  for (const role of ["resident", "staff"]) {
    const nav = [...BOTTOM_NAV[role].filter(([id]) => id !== "cases"), ["cases", "New admissions"], ["home", "หน้าแรก"], ["qr", "QR ของฉัน"]];
    assert.equal(bottomNav(role, nav, ["home", "qr", "cases"])[3][1], role === "resident" ? "กรอกเคสรับใหม่" : "ดูเคสรับใหม่");
  }
});

test("retiring an unavailable service preserves the other shortcut positions", () => {
  for (const role of ["resident", "staff"]) {
    const nav = [...BOTTOM_NAV[role], ["home", "หน้าแรก"]];
    const saved = ["home", "videos", "schedule"];
    const ids = bottomNav(role, nav, saved).map(([id]) => id);
    assert.equal(ids[0], "home");
    assert.equal(ids[2], BOTTOM_NAV[role][2][0]);
    assert.equal(ids[3], "schedule");
    assert.equal(new Set(ids).size, 4);
    assert.deepEqual(saved, ["home", "videos", "schedule"]);
  }
});
