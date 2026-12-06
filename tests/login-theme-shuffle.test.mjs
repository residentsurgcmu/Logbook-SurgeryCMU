import assert from "node:assert/strict";
import test from "node:test";
import { createAppearancePreference, LOGIN_THEME_IDS, THEME_PREFERENCE_KEY } from "../src/loginThemes.mjs";

function storage() {
  const data = new Map();
  return { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) };
}

test("each theme can be drawn on the first visit and is kept on future visits", async () => {
  for (const [i, theme] of LOGIN_THEME_IDS.entries()) {
    const local = storage();
    const first = createAppearancePreference({ storage: local, random: () => (i + 0.5) / LOGIN_THEME_IDS.length });
    assert.equal(await first.resolve(), theme);
    const reopened = createAppearancePreference({ storage: local, random: () => assert.fail("redrew") });
    assert.equal(reopened.current(), theme);
    assert.equal(await reopened.resolve(), theme);
  }
});

test("a selection survives reopening, wins over old visits, and syncs other tabs", async () => {
  const local = storage(), tab = storage();
  tab.setItem("rc:appearance:visit:v1", "index");
  local.setItem("rc:login:appearance:v2", JSON.stringify({ v: 1, last: "fold", remaining: [] }));
  const first = createAppearancePreference({ storage: local, tabStorage: tab });
  assert.equal(await first.resolve(), "index");
  const second = createAppearancePreference({ storage: local, tabStorage: storage() });
  assert.equal(second.select("aperture"), "aperture");
  assert.equal(first.sync(), "aperture");
  assert.equal(first.select("broken"), "aperture");
  assert.equal(await createAppearancePreference({ storage: local, tabStorage: tab }).resolve(), "aperture");
});

test("a fresh tab migrates the last shuffle and ignores corrupt preferences", async () => {
  const local = storage(), tab = storage();
  tab.setItem("rc:appearance:visit:v1", "invalid");
  local.setItem(THEME_PREFERENCE_KEY, "invalid");
  local.setItem("rc:login:appearance:v2", JSON.stringify({ last: "suture" }));
  assert.equal(await createAppearancePreference({ storage: local, tabStorage: tab }).resolve(), "suture");
  local.setItem("rc:login:appearance:v2", "{");
  local.setItem(THEME_PREFERENCE_KEY, "invalid");
  assert.equal(await createAppearancePreference({ storage: local, random: () => 0 }).resolve(), "horizon");
});

test("concurrent first visits draw once and respect a newer explicit choice", async () => {
  const local = storage();
  let queue = Promise.resolve(), draws = 0;
  const locks = { request: (_, job) => (queue = queue.then(job)) };
  const open = () => createAppearancePreference({ storage: local, locks, random: () => ++draws / 20 });
  const tabs = [open(), open()];
  assert.deepEqual(await Promise.all(tabs.map(tab => tab.resolve())), ["horizon", "horizon"]);
  assert.equal(draws, 1);
  const next = createAppearancePreference({ storage: storage(), locks });
  const pending = next.resolve();
  next.select("fold");
  assert.equal(await pending, "fold");
});

test("blocked browser APIs keep the choice in the tab or in memory", async () => {
  const blocked = { getItem() { throw Error("denied"); }, setItem() { throw Error("denied"); } };
  const tab = storage();
  const options = { storage: blocked, tabStorage: tab, locks: { request() { throw Error("denied"); } } };
  const first = createAppearancePreference(options);
  assert.ok(LOGIN_THEME_IDS.includes(await first.resolve()));
  assert.equal(first.select("index"), "index");
  assert.equal(await createAppearancePreference(options).resolve(), "index");
  const memoryOnly = createAppearancePreference({ storage: blocked, tabStorage: blocked });
  memoryOnly.select("suture");
  assert.equal(await memoryOnly.resolve(), "suture");
});
