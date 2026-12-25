import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { NAV_GROUPS, groupNav } from "../src/navGroups.js";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("menu items are grouped in their role order and nothing is dropped", () => {
  const staffNav = [["pending", "รอประเมิน (2)"], ["scan", "สแกน QR"], ["dashboard", "Dashboard"], ["history", "ผลการประเมิน"], ["attendance", "เช็คชื่อประชุม"], ["cases", "New admissions"], ["conference", "ประชุมวันศุกร์"], ["notifications", "Notification"], ["exams", "ผลการสอบ"]];
  const groups = groupNav(staffNav, "staff");
  assert.deepEqual(groups.map(([title]) => title), ["การประเมิน", "งานบริการ", "การประชุม", "ตั้งค่าและแจ้งเตือน"]);
  assert.deepEqual(groups[0][1].map(([id]) => id), ["pending", "scan", "history", "dashboard", "exams"]);
  assert.deepEqual(groups[1][1].map(([id]) => id), ["cases"]);
  assert.deepEqual(groups[2][1].map(([id]) => id), ["attendance", "conference"]);
  assert.equal(groups.flatMap(([, items]) => items).length, staffNav.length);
});

test("an unknown future tab still appears (under อื่นๆ) and empty groups are hidden", () => {
  const groups = groupNav([["request", "ส่งแบบประเมิน"], ["future-tab", "ใหม่"]]);
  assert.deepEqual(groups.map(([title]) => title), ["การประเมิน", "อื่นๆ"]);
  assert.deepEqual(groups[1][1], [["future-tab", "ใหม่"]]);
});

test("every tab the app can show belongs to a group", async () => {
  const shell = await read("src/features/ResidentPlatform.jsx");
  const ids = [...shell.matchAll(/\["([a-z-]+)", (?:"|`|workspace)/g)].map((match) => match[1]);
  const grouped = new Set(NAV_GROUPS.flatMap(([, list]) => list));
  for (const id of new Set(ids)) assert.ok(grouped.has(id), `${id} has no group`);
});

test("the shell is a sidebar with the Relay logo and a top bar with the user", async () => {
  const shell = await read("src/features/ResidentPlatform.jsx");
  assert.match(shell, /className=\{`app-sidebar\$\{menuOpen \? " open" : ""\}`\}/);
  assert.match(shell, /<RelayMark theme=\{theme\} play=\{playLogo && !mobileMenu\} \/>/);
  assert.match(shell, /<RelayMark theme=\{theme\} className="corner-mobile-logo" play=\{playLogo && mobileMenu\} \/>/);
  assert.match(shell, /groupNav\(nav, workspace\.user\.role\)/);
  assert.match(shell, /className="app-topbar"/);
  assert.match(shell, /aria-expanded=\{menuOpen\}/);
  assert.match(shell, /setMenuOpen\(false\)/);
  assert.match(shell, /className="header-user-name"/);
  assert.match(shell, /className="role-chip"/);
  // Old horizontal tab bar and its scroll-into-view effect are gone.
  assert.doesNotMatch(shell, /navRef/);
  assert.doesNotMatch(shell, /<header[\s>]/);
});

test("the shell is flat: a solid sidebar, and only the sticky top bar is translucent", async () => {
  const css = await read("src/resident.css");
  assert.doesNotMatch(css.match(/\.app-sidebar \{[^}]*\}/)[0], /backdrop-filter/);
  assert.match(css, /\.app-topbar \{[^}]*backdrop-filter:/);
  assert.match(css, /@media \(max-width:900px\) \{[^@]*\.app-sidebar \{[^}]*transform:translateX\(-120%\)/);
  assert.match(css, /Opaque information surfaces: never turn tables, forms, or clinical records into glass\./);
});

test("on phones the single column cannot grow wider than the screen and the top bar fits", async () => {
  const css = await read("src/resident.css");
  const mobile = css.slice(css.lastIndexOf("@media (max-width:900px) {"));
  assert.match(mobile, /\.app-shell-v2 \{[^}]*grid-template-columns:minmax\(0,1fr\)/);
  assert.match(css, /\.app-user \{[^}]*min-width:0/);
  assert.match(css, /@media \(max-width:560px\) \{[^}]*\.app-shell-v2 \.header-user-name \{[^}]*max-width:10ch/);
});

test("resident results stay routable but are grouped inside My Space instead of the drawer", () => {
  const ids = ["home", "myspace", "request", "qr", "dashboard", "history", "exams", "schedule", "cases", "calendar", "conference", "attendance", "notifications", "shortcuts", "appearance"];
  const nav = ids.map(id => [id,id]);
  const groups = groupNav(nav,"resident");
  assert.deepEqual(groups.map(([name])=>name),["ทางลัด","งานบริการ","การประเมิน","การประชุม","ตั้งค่าและแจ้งเตือน"]);
  assert.deepEqual(groups.flatMap(([,items])=>items.map(([id])=>id)).sort(),ids.filter(id=>!["history","dashboard","exams"].includes(id)).sort());
  assert.deepEqual(nav.map(([id])=>id),ids);
});
