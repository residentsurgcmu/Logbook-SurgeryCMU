import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { LOGIN_THEME_IDS } from "../src/loginThemes.mjs";

const styles = await readFile(new URL("../src/workspaceThemes.css", import.meta.url), "utf8");
const pairs = [
  ["text", "surface"], ["text-muted", "canvas"], ["text-muted", "surface"],
  ["brand", "brand-soft"], ["on-brand", "brand"],
  ["nav-text", "nav-surface"], ["nav-muted", "nav-surface"], ["nav-text", "nav-active"],
  ["feature-button-text", "feature-button"], ["feature-text", "feature-surface"],
  ["feature-muted", "feature-surface"], ["welcome-ink", "welcome-bg"], ["welcome-muted", "welcome-bg"],
];

function luminance(hex) {
  const channels = hex.match(/\w\w/g).map(pair => parseInt(pair, 16) / 255);
  const [r, g, b] = channels.map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

for (const theme of LOGIN_THEME_IDS) {
  test(`normal text pairs meet 4.5:1 in the ${theme} workspace`, () => {
    const block = styles.match(new RegExp('\\.corner-shell\\[data-workspace-theme="' + theme + '"\\][^{]*\\{([^}]+)\\}'));
    assert.ok(block, `missing palette for ${theme}`);
    const colors = new Map([...block[1].matchAll(/--([a-z-]+):\s*#([0-9a-f]{6});/gi)]
      .map(([, name, hex]) => [name, luminance(hex)]));
    for (const [foreground, background] of pairs) {
      const a = colors.get(foreground), b = colors.get(background);
      const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      assert.ok(ratio >= 4.5, `${foreground} on ${background}: ${ratio.toFixed(2)}:1`);
    }
  });
}
