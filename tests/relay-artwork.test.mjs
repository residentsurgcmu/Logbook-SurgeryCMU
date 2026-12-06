import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { LOGIN_THEME_IDS } from "../src/loginThemes.mjs";

test("each theme uses the approved Relay artwork with a distinct palette", async () => {
  const load = file => readFile(new URL("../public/" + file, import.meta.url), "utf8");
  const original = await load("rc-relay-v1.svg");
  const geometry = svg => svg.replace(/#[\da-f]{6}/gi, "#paint");
  const palettes = new Set();
  for (const theme of LOGIN_THEME_IDS) {
    const svg = theme === "horizon" ? original : await load(`rc-relay-v1-${theme}.svg`);
    assert.equal(geometry(svg), geometry(original), theme);
    const inks = new Set(svg.match(/#[\da-f]{6}/gi));
    assert.equal(inks.size, 4, theme);
    palettes.add([...inks].join(" "));
  }
  assert.equal(palettes.size, LOGIN_THEME_IDS.length);
});
