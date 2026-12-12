import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {actionFor,fits,room,seatSearch,roomIdentity} from '../src/roomView/model.js';
import {projectMap,closest,readSeatQR,seatQR,shift,draftExport,readPrefs,savePrefs,movements,replay} from '../src/roomView/live.js';
const fixture=JSON.parse(fs.readFileSync(new URL('real-room-64-fixture.json',import.meta.url)));
const fake=(role='resident')=>({me:{user_id:'a',role,in_room:true},session:{id:'one',layout_id:'layout',open:true},seats:structuredClone(fixture),people:[]});
const at=(map,k)=>map.seats.find(s=>s.seat_code===k);

test('Room V4 requires the approved positions including intentional aisle gaps',()=>{
  const map=fake();
  assert.ok(fits(map));map.seats.reverse();assert.ok(fits(map));
  map.seats[0].col_no=99;assert.equal(fits(map),false);
  map.seats.pop();assert.equal(fits(map),false);
  assert.equal(fits({}),false);
});

test('All 64 eye views are local WebP images, every table code resolves only to a chair',()=>{
  for(const {seat_code:k} of fixture){
    const bytes=fs.readFileSync(new URL('../public/rc-room-v4/'+k+'.webp',import.meta.url));
    assert.equal(bytes.subarray(8,12).toString(),'WEBP');
    assert.equal(readSeatQR(seatQR(k)),k);
  }
  for(const raw of ['L1','RC-DEMO/ROOM64/L1','RC-SEAT/ROOM64/L0','RC-SEAT/ROOM64/toString','RC-SEAT/ROOM64/L1?token=abc','https://example.invalid/checkin','../R1',null])
    assert.equal(readSeatQR(raw),'');
});

test('No booking from QR alone. Server state decides the available actions and alternatives',()=>{
  const map=fake(),s=at(map,'L2');
  map.me.in_room=false;
  assert.equal(actionFor(map,s,false),'');assert.deepEqual(closest(map,'L2'),[]);
  map.me.in_room=true;
  assert.equal(actionFor(map,s,false),'hold');
  s.held=true;
  assert.equal(actionFor(map,s,false),'');map.me.hold={seat_code:'L2'};
  assert.equal(actionFor(map,s,false),'resume');
  at(map,'L1').occupant={user_id:'b',name:'test'};
  assert.equal(closest(map,'L1').length,3);
  assert.ok(closest(map,'L1').every(k=>k.seat_code!=='L2'&&k.zone==='L'));
  assert.ok(closest(map,'H1').every(k=>!['S','H'].includes(k.zone)));
  assert.equal(actionFor(map,at(map,'H1'),false),'');
  map.me.role='staff';
  assert.equal(actionFor(map,at(map,'H1'),false),'hold');
  assert.equal(actionFor(map,at(map,'S1'),true),'');
  assert.equal(actionFor(map,at(map,'L3'),true),'manage');
  map.session.ended=true;
  assert.equal(actionFor(map,s,false),'');assert.equal(actionFor(map,s,true),'');
  assert.deepEqual(closest(map,'L1'),[]);
});

test('Attendance is distinct from seating, uses server boolean and has a neutral unknown state',()=>{
  const map=fake();
  map.people=[{user_id:'b',on_time:false,checked_in_at:'2026-12-01T00:01Z'},{user_id:'c',on_time:true,checked_in_at:'2026-12-01T01:00Z'}];
  at(map,'R7').occupant={user_id:'b',name:'Seat Example',pgy:2,role:'resident'};
  at(map,'R8').held=true;
  const roles={R7:{id:'b',role:'Presenter'}};
  assert.equal(projectMap(map,roles).occ.R7.role,'');
  assert.equal(projectMap(map).occ.R7.clock,'unknown');
  assert.equal(projectMap(map).present.length,0);
  assert.deepEqual(seatSearch(map,'Example').map(s=>s.seat_code),['R7']);
  map.me.role='staff';
  const view=projectMap(map,roles);
  assert.deepEqual([view.taken,view.held,view.free,view.present.length],[1,1,62,2]);
  assert.equal(view.occ.R7.clock,'late');assert.equal(view.occ.R7.role,'Presenter');
  at(map,'R7').occupant.user_id='c';
  assert.equal(projectMap(map,roles).occ.R7.role,'');
  assert.equal(projectMap(map).occ.R7.clock,'early');
  map.people.length=0;assert.equal(projectMap(map).occ.R7.clock,'unknown');
});

test('Timeline respects moves, staff changes and releases, discards personal notes and hold events',()=>{
  const rows=['confirm','staff_set','move','staff_release','reserve','hold','urgent','correction'].map((kind,i)=>({
    kind,seat_code:['C1','C2','C3','C2','C3','C4',null,null][i],at:new Date(500*i).toISOString(),
    detail:{from:i===2?'C1':null,note:'private'},subject_name:'Example'
  }));
  const seq=movements(rows.reverse());
  assert.equal(seq.length,5);
  assert.deepEqual(Object.keys(replay(seq,2)),['C2','C3']);
  assert.deepEqual(Object.keys(replay(seq,4)),[]);
  assert.doesNotMatch(JSON.stringify(seq),/private|Example/);
});

test('Editor checks overlap and boundaries and cannot modify the original model or export attendees',()=>{
  const before=JSON.stringify(room), changed=shift(room,'R7',.1,0);
  assert.ok(changed);assert.notEqual(changed.chairs.find(q=>q.seat_code==='R7').x,room.chairs.find(q=>q.seat_code==='R7').x);
  assert.equal(shift(room,'R7',20,0),null);assert.equal(shift(room,'L1',.7,0),null);
  assert.equal(shift(room,'R7',NaN,0),null);assert.equal(JSON.stringify(room),before);
  const d=draftExport(changed);
  assert.equal(d.draft,true);assert.equal(d.chairs.length,64);assert.doesNotMatch(JSON.stringify(d),/user_id|occupant|name|role/);
});

test('Only preferences survive on device, isolated by account, role and layout',()=>{
  const state=new Map();globalThis.localStorage={getItem:k=>state.get(k),setItem:(k,v)=>state.set(k,v)};
  try {
    const map=fake(),key=roomIdentity(map,'v4');
    assert.ok(savePrefs(map,{seat:'R2',scene:'top',three:true}));
    assert.equal(readPrefs(map).seat,'R2');map.me.user_id='b';
    assert.notEqual(roomIdentity(map,'v4'),key);assert.equal(readPrefs(map).seat,'');
    map.me.user_id='a';map.session.layout_id='other';assert.equal(readPrefs(map).three,false);
    state.set(readPrefs(map).key,'{"seat":"constructor","scene":"wrong","light":"__proto__"}');
    assert.equal(readPrefs(map).scene,'angle');assert.equal(readPrefs(map).light,'day');assert.equal(readPrefs(map).seat,'');
  } finally {delete globalThis.localStorage;}
});
