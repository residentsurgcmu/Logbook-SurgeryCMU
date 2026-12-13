import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { claimWelcome } from "../src/features/guide/firstVisit.mjs";

test("invite once per browser, account and role without storing the account id", async () => {
  const entries = new Map();
  const env = { crypto: webcrypto, localStorage: {
    getItem: key => entries.get(key),
    setItem: (key, value) => entries.set(key, value),
  } };
  assert.deepEqual(await Promise.all([
    claimWelcome("resident", "sample-a", env),
    claimWelcome("resident", "sample-a", env),
  ]), [true, false]);
  const fresh = await import("../src/features/guide/firstVisit.mjs?next-load");
  assert.equal(await fresh.claimWelcome("resident", "sample-a", env), false);
  assert.equal(await fresh.claimWelcome("staff", "sample-a", env), true);
  assert.equal(await fresh.claimWelcome("staff", "sample-b", env), true);
  assert.equal(entries.size, 3);
  for (const [key, value] of entries) {
    assert.match(key, /^rc:welcome:1:[a-f0-9]{64}$/);
    assert.equal(value, "1");
  }
});

test("unavailable storage still permits one invitation in memory", async () => {
  const env = { crypto: webcrypto, get localStorage() { throw Error("disabled"); } };
  assert.equal(await claimWelcome("admin", "sample-c", env), true);
  assert.equal(await claimWelcome("admin", "sample-c", env), false);
  assert.equal(await claimWelcome("unknown", "sample-c", env), false);
  assert.equal(await claimWelcome("admin", "", env), false);
});
