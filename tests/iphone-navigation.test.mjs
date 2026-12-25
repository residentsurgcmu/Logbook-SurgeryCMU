import test from "node:test";
import assert from "node:assert/strict";
import { iphoneHomeScreen, visit, shareHome } from "../src/features/iphoneNavigation.js";

test("only iPhone home launches enable the compact toolbar", () => {
  const check = (userAgent, standalone, mode) => iphoneHomeScreen({
    navigator: {userAgent, standalone}, matchMedia: q => ({matches: mode && q === "(display-mode: standalone)"})
  });
  assert.ok(check("Mozilla (iPhone; CPU iPhone OS)", true, false));
  assert.ok(check("iPhone", undefined, true));
  assert.equal(check("iPhone", false, false), false);
  for (const ua of ["iPad","iPod","Macintosh","Android","Windows"]) assert.equal(check(ua,true,true),false);
});
test("repeat visits keep forward history and a new destination replaces it", () => {
  let state = ["home","notifications","calendar"].reduce(visit, {pages:[],index:-1});
  state.index--;
  assert.equal(visit(state,"notifications"),state);
  assert.deepEqual(visit(state,"cases"),{pages:["home","notifications","cases"],index:2});
  for(let i=0; i<60; i++) state = visit(state,String(i));
  assert.equal(state.pages.length,40);
  assert.equal(state.index,39);
});
test("share never includes a route, token or fragment", () => {
  assert.deepEqual(shareHome(new URL("https://rc.example/test?round=private#secret")),
    {title:"Resident Corner",url:"https://rc.example/"});
});
