import {test} from "node:test";
import assert from "node:assert/strict";
import {canSwitch, systemRoot} from "../src/features/systemSwitcher/systems.mjs";

test("Only Resident and Staff with a configured destination see the switcher", () => {
  const root = "https://student.example.org";
  for (const role of ["staff","resident"]) {
    assert.equal(canSwitch(role,root),true);
    assert.equal(canSwitch(role,null),false);
    assert.equal(canSwitch(role,"javascript:alert(1)"),false);
  }
  for (const role of ["admin","student","",undefined,null]) assert.equal(canSwitch(role,root),false);
});
test("Switching accepts HTTPS roots only, without credentials, route, query or fragment", () => {
  const url = "https://student.example.org/";
  assert.equal(systemRoot(url),url);
  assert.equal(systemRoot(url.slice(0,-1)),url);
  for (const value of [null, "", "http://other.example", "https://me@example.org", url+"login",url+"?id=1",url+"#token","//student.example.org","https://."]) {
    assert.equal(systemRoot(value), null);
  }
});
