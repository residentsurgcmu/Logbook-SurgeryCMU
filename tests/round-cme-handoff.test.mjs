import test from "node:test";
import assert from "node:assert/strict";
import { cmeRequiresTap, roundCmeAttendeeUrl, roundCmeSpeakerDestination, roundCmeSpeakerUrl } from "../src/roundCme.js";

test("only official attendee event QR links can be opened", () => {
  const attendeeUrl = "https://score.ccme.or.th/event/sample123/audience/join";
  assert.equal(roundCmeAttendeeUrl(attendeeUrl), attendeeUrl);
  for (const invalid of [
    "https://score.ccme.or.th/event/sample123/speaker/join",
    "https://score.ccme.or.th/event/sample123/join",
    "https://score.ccme.or.th@other.test/event/sample123/audience/join",
    "https://score.ccme.or.th.other.test/event/sample123/audience/join",
    "http://score.ccme.or.th/event/sample123/audience/join",
    "https://score.ccme.or.th/event/sample123/audience/join?redirect=https://other.test",
    "javascript:alert(1)",
  ]) assert.equal(roundCmeAttendeeUrl(invalid), "");
});

test("ordinary uploads check their own QR type and the speaker preview can read either official destination", () => {
  const speaker = "https://score.ccme.or.th/event/sample123/speaker/join";
  const attendee = "https://score.ccme.or.th/event/sample123/audience/join";
  assert.equal(roundCmeSpeakerUrl(speaker), speaker);
  assert.equal(roundCmeSpeakerUrl(attendee), "");
  assert.equal(roundCmeAttendeeUrl(speaker), "");
  assert.equal(roundCmeSpeakerDestination(speaker), speaker);
  assert.equal(roundCmeSpeakerDestination(attendee), attendee);
  assert.equal(roundCmeSpeakerDestination("https://example.org/event/sample123/audience/join"), "");
  assert.equal(roundCmeSpeakerDestination(null), "");
});

test("iOS uses the CCME tap path, including iPad desktop mode", () => {
  assert.equal(cmeRequiresTap({ userAgent: "Mozilla/5.0 (iPhone)" }), true);
  assert.equal(cmeRequiresTap({ userAgent: "Macintosh", platform: "MacIntel", maxTouchPoints: 5 }), true);
  assert.equal(cmeRequiresTap({ userAgent: "Macintosh", platform: "MacIntel", maxTouchPoints: 0 }), false);
  assert.equal(cmeRequiresTap({ userAgent: "Android" }), false);
});
