import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {fridayFixture} from "./support/fridayDiscussionDb.mjs";

test("Friday discussion persists its own rounds, serializes microphones and records only deliberate participation",async()=>{
  const {db,people,cases,media,day,command}=await fridayFixture();
  const [mod,second,staff,res,admin]=people.map(p=>p.user_id);
  const ids=cases.map(c=>c.id);
  const c=ids[6];
  try {
    assert.equal((await command(mod)).round,null);
    assert.equal((await db.query("select has_function_privilege('anon','public.rc_friday_discussion(date,uuid,text,jsonb)','execute') ok")).rows[0].ok,false);
    for(const name of ["rc_friday_rounds","rc_friday_participation"]) {
      assert.equal((await db.query("select has_table_privilege('authenticated',$1,'select,insert,update,delete') ok",["private."+name])).rows[0].ok,false);
    }
    await assert.rejects(command(randomUUID()),/FRIDAY_ACCESS/);
    await assert.rejects(command(mod,"start",null,{caseIds:[randomUUID()]}),/FRIDAY_CASE/);
    await assert.rejects(command(mod,"start",null,{caseIds:[c,c]}),/FRIDAY_CASE/);
    assert.equal((await command(mod)).round,null);
    let r=(await command(mod,"start",null,{caseIds:ids})).round;
    const id=r.id;
    assert.equal(r.presenting,true);assert.deepEqual(r.moderators,[mod]);assert.deepEqual(r.caseIds,ids);
    assert.equal((await command(second,"start",null,{caseIds:ids})).round.id,id);
    const act=async(action,data={},actor=mod)=>{
      const answer=await command(actor,action,id,{caseId:r.active,expected:r.controlVersion,...data});
      r=answer.round;return r;
    };
    await assert.rejects(act("open",{caseId:c},staff),/FRIDAY_MODERATOR/);
    await assert.rejects(act("assign",{moderators:[staff]},staff),/FRIDAY_MODERATOR/);
    await assert.rejects(act("assign",{moderators:[mod,mod]}),/FRIDAY_ROSTER/);
    await assert.rejects(act("assign",{moderators:[mod,second,res]}),/FRIDAY_ROSTER/);
    await act("assign",{moderators:[mod,second],previous:[mod]});
    await act("table",{selected:c,size:3});await act("open",{caseId:c});
    await assert.rejects(act("image",{index:0}),/FRIDAY_STALE/);
    await act("next");await act("speaker",{slot:1,person:res});await act("guest",{person:staff});
    await act("pause",{value:true});const saved=await command(second,"read",id);
    assert.equal(saved.round.guest,staff);assert.equal(saved.round.speakers[1],res);assert.equal(saved.round.stage,1);
    await assert.rejects(act("next"),/FRIDAY_STALE/);
    await act("pause",{value:false},second);await assert.rejects(act("next"),/FRIDAY_STALE/);
    await act("guest",{person:null},second);
    const v=r.controlVersion;
    const add={caseId:c,group:"discussion",person:res,checked:true};
    await Promise.all([command(mod,"member",id,add),command(second,"member",id,add),
      command(second,"member",id,{...add,group:"faculty",person:staff})]);
    r=(await command(mod,"read",id)).round;assert.equal(r.members.length,2);assert.equal(r.controlVersion,v);
    await assert.rejects(act("member",{...add,person:staff}),/FRIDAY_ROSTER/);
    await act("member",{...add,checked:false});assert.equal(r.members.length,1);await act("member",add);
    await act("next");assert.equal(r.stage,2);assert.equal(r.image,null);
    await assert.rejects(command(second,"next",id,{caseId:c,expected:v}),/FRIDAY_STALE/);
    await act("image",{index:0});assert.equal(r.image,media);
    await act("pause",{value:true});await act("pause",{value:false});assert.equal(r.image,media);
    await act("next");await act("next");assert.equal(r.active,null);assert.equal(r.selected,c);assert.equal(r.size,3);assert.equal(r.image,null);
    await act("open",{caseId:ids[1]});assert.equal(r.stage,0);assert.equal(r.image,null);
    await act("next");await act("next");await assert.rejects(act("image",{index:0}),/FRIDAY_IMAGE/);await act("back");
    const other=(await command(admin,"create",randomUUID())).round;
    assert.notEqual(other.id,id);assert.equal(other.number,2);assert.deepEqual(other.members,[]);
    await command(admin,"start",other.id,{caseIds:[c]});
    assert.equal((await command(second,"read",id)).round.members.length,2);
    assert.deepEqual(await command(mod,"read",id,{since:r.version}),{unchanged:true});
    await assert.rejects(command(admin,"read",id,{},"2026-12-18"),/FRIDAY_MISSING/);
    await act("stop");assert.equal(r.presenting,false);assert.equal(r.members.length,2);
    assert.equal((await db.query("select count(*) n from public.resident_conference_sessions")).rows[0].n,0);
    await db.query("insert into public.resident_conference_sessions values($1,$1,$1,'{}',array[$2::uuid])",[day,c]);
    await assert.rejects(command(mod,"start",id,{caseIds:[ids[0]]}),/FRIDAY_CASE/);
    await command(mod,"start",id,{caseIds:[c]});
    await db.query("update public.resident_user_roles set active=false where user_id=$1",[second]);
    await assert.rejects(command(second,"read",id),/FRIDAY_ACCESS/);
  } finally { await db.close(); }
});
