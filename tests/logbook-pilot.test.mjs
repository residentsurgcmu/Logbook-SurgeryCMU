import test from 'node:test';
import assert from 'node:assert/strict';
import {hasLogbookPilot} from '../src/logbookPilot.js';
const identity = { id:'demo',app_metadata:{rcst_logbook_pilot:true} };
const role = {active:true,role:'resident'};
const profile = {active:true,user_id:identity.id};
test('Pilot requires the release flag and an active, matching, invited resident',()=>{
  assert.equal(hasLogbookPilot('1',identity,role,profile),true);
  for(const flag of [undefined,'0','true',true]) assert.equal(hasLogbookPilot(flag,identity,role,profile),false);
  for(const who of ['admin','staff','fellow',null]) assert.equal(hasLogbookPilot('1',identity,{...role,role:who},profile),false);
  for(const member of [null,{...profile,active:false},{...profile,user_id:'other'}]) assert.equal(hasLogbookPilot('1',identity,role,member),false);
  assert.equal(hasLogbookPilot('1',identity,{...role,active:false},profile),false);
  for(const user of [null,{id:'demo',user_metadata:identity.app_metadata},{id:'demo',app_metadata:{rcst_logbook_pilot:'true'}}]) assert.equal(hasLogbookPilot('1',user,role,profile),false);
});

import {resolveLogbookPilot} from '../src/logbookPilot.js';
test('only an invited resident with explicit server approval gets the tab',async()=>{
  let calls=0;
  const rpc=result=>({rpc(name){
    calls++; assert.equal(name,'rc_my_logbook_pilot');
    return {abortSignal:()=>result};
  }});
  for(const user of [null, {id:'demo'}]) assert.equal(await resolveLogbookPilot('1',user,role,profile,rpc({data:true})),false);
  assert.equal(await resolveLogbookPilot('0',identity,role,profile,rpc({data:true})),false);
  assert.equal(calls,0);
  for(const res of [null,{data:false},{data:'true'},{data:true,error:'missing'}])
    assert.equal(await resolveLogbookPilot('1',identity,role,profile,rpc(res)),false);
  assert.equal(await resolveLogbookPilot('1',identity,role,profile,{rpc(){throw Error()}}),false);
  assert.equal(await resolveLogbookPilot('1',identity,role,profile,rpc({data:true})),true);
});
