import assert from "node:assert/strict";
import test from "node:test";
import { chapterAt, filmAsset, filmChapters } from "../src/features/guide/introChapters.mjs";

test("role, part and orientation select exactly eight public cuts", () => {
  for (const [role, prefix] of [["resident", "r"], ["staff", "s"]]) {
    for (const part of [1, 2]) {
      assert.equal(filmAsset(role, part, false), `/intro/${prefix}${part}-d`);
      assert.equal(filmAsset(role, part, true), `/intro/${prefix}${part}-m`);
    }
  }
  assert.equal(filmAsset("admin", 1, false), null);
  assert.equal(filmAsset("unknown", 1, true), null);
  assert.equal(filmAsset("staff", 3, true), null);
});

test("chapters use local timestamps and the last scene lasts through the end", () => {
  for (const cuts of Object.values(filmChapters)) {
    assert.equal(cuts.length, 2);
    for (const rows of cuts) {
      assert.equal(rows[0][0], 0);
      rows.forEach(([t, title, detail], i) => {
        assert.ok(t >= 0 && t < 45 && title && detail);
        assert.equal(chapterAt(rows, t), i);
        assert.equal(chapterAt(rows, t - .01), i - 1);
      });
      assert.equal(chapterAt(rows, 45), rows.length - 1);
    }
  }
});

test("the two roles keep their respective assessment and seating scenes", () => {
  const { resident, staff } = filmChapters;
  const title = (rows, t) => rows[chapterAt(rows, t)][1];
  assert.match(title(resident[0], 23), /ประเมินตนเอง/);
  assert.match(title(staff[0], 19), /สแกน QR/);
  assert.match(title(staff[0], 34), /ลายเซ็น/);
  assert.match(title(resident[1], 3), /R7/);
  assert.match(title(staff[1], 8), /ค้นหาผู้เข้าร่วม/);
});
