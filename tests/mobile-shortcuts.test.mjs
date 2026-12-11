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
    assert.equal(bottomNav(role, nav, ["home", "qr", "cases"])[3][1], "เคสรับใหม่");
  }
});
