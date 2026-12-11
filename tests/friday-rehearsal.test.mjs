import test from "node:test";
import assert from "node:assert/strict";
import { newRoom, restoreRoom, applyAction } from "../friday-rehearsal/model.js";

function round() {
  const room = newRoom();
  const act = (type, options = {}, actor = "staff1") => applyAction(room, {
    type, caseId: room.active, stage: room.cards[room.active]?.stage, ...options,
  }, actor);
  return { room, act };
}
test("a new case is discussed before treatment or a separately chosen image is revealed", () => {
  const {room,act} = round();
  act("open",{caseId:"c1"}); const card=room.cards.c1;
  assert.equal(card.stage,0); assert.equal(card.image,null);
  assert.throws(()=>act("media",{index:0}));
  act("next"); assert.equal(card.stage,1); assert.throws(()=>act("media",{index:0}));
  act("next"); assert.equal(card.stage,2); assert.equal(card.image,null);
  act("media",{index:0}); assert.equal(card.image,0);
  act("queue"); act("open",{caseId:"c2"}); assert.equal(room.cards.c2.image,null);
  act("next"); act("next"); assert.throws(()=>act("media",{index:0}));
  act("next"); act("next"); assert.equal(room.active,null); assert.equal(room.cards.c2.done,true);
  act("open",{caseId:"c1"});assert.equal(room.cards.c1.stage,0);assert.equal(room.cards.c1.image,null);
});
test("temporary speakers and returning from CT preserve the original microphone and queue", () => {
  const {room,act}=round();
  act("open",{caseId:"c1"});act("next");
  act("speaker",{slot:1,person:"r2"});act("speaker",{slot:2,person:"chief"});
  act("guest",{person:"chair"});const before=structuredClone(room.cards.c1);
  act("pause",{value:true});assert.throws(()=>act("next"));act("pause",{value:false});
  assert.deepEqual(room.cards.c1,before);
  assert.throws(()=>act("next"));act("guest",{person:null});
  assert.deepEqual(room.cards.c1.speakers,[null,"r2","chief",null]);
  act("next");assert.throws(()=>act("next",{stage:1}));assert.equal(room.cards.c1.stage,2);
});
test("one or two moderators can maintain optional case-specific participation without attendance", () => {
  const {room,act}=round();
  assert.throws(()=>act("moderator",{person:"staff1",checked:false}));
  act("moderator",{person:"staff2",checked:true});
  assert.throws(()=>act("moderator",{person:"r2",checked:true}));
  const member={caseId:"c1",group:"discussion",person:"r3",checked:true};
  act("member",member);act("member",member,"staff2");
  act("member",{...member,person:"r2"},"staff2");
  assert.deepEqual(new Set(room.cards.c1.members.discussion),new Set(["r2","r3"]));
  act("member",{...member,caseId:"c2",group:"presenter"});
  act("member",{...member,group:"faculty",person:"chair"});
  assert.deepEqual(room.cards.c2.members.discussion,[]);
  assert.deepEqual(room.cards.c2.members.presenter,["r3"]);
  act("member",{...member,checked:false},"staff2");
  assert.deepEqual(room.cards.c1.members.discussion,["r2"]);
  assert.throws(()=>act("member",member,"chair"));
  assert.equal(Object.hasOwn(room,"attendance"),false);
});

test("returning or finishing keeps the selected table page and case", () => {
  const {room,act} = round();
  act("start");
  act("table",{selected:"c7",size:5});
  act("open",{caseId:"c7"});
  act("table",{selected:"c1",size:3});
  act("pause",{value:true});
  act("open",{caseId:"c7"});
  assert.equal(room.paused,true);
  assert.throws(()=>act("open",{caseId:"c6"}));
  act("queue");
  assert.equal(room.paused,false);
  assert.deepEqual(room.table,{selected:"c7",size:5});
  act("open",{caseId:"c7"});
  for (let i=0;i<4;i++) act("next");
  assert.equal(room.active,null);
  assert.equal(room.presenting,true);
  assert.deepEqual(room.table,{selected:"c7",size:5});
  act("exit");
  assert.equal(room.presenting,false);
  assert.throws(()=>act("start",{},"r1"));
});

test("an existing rehearsal gains the real table without losing names or microphone state", () => {
  const {room,act} = round();
  act("open",{caseId:"c2"});
  act("next");act("speaker",{slot:1,person:"r2"});
  act("member",{group:"presenter",person:"r3",checked:true});
  const old = {active:room.active,paused:room.paused,moderators:room.moderators,cards:{c1:room.cards.c1,c2:room.cards.c2,c3:room.cards.c3}};
  const restored = restoreRoom(old);
  assert.equal(restored.presenting,true);
  assert.deepEqual(restored.table,{selected:"c2",size:5});
  assert.equal(restored.cards.c2.stage,1);
  assert.equal(restored.cards.c2.speakers[1],"r2");
  assert.deepEqual(restored.cards.c2.members.presenter,["r3"]);
  assert.equal(restored.cards.c10.stage,0);
});
