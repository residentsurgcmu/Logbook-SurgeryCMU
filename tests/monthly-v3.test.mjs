import test from 'node:test';
import assert from 'node:assert/strict';
import {readRotation} from '../src/features/monthly/rotation.js';
const units=['UGI','Upper','Vas','Peds','HBP-LT','HNB','Free','Other','Fix','Neuro','HBP'];
const people=units.map((_,i)=>({id:String(i),name:'นพ.ตัวอย่าง'+i+' ทดสอบ',role:'resident',alias:'ชื่อเดิม'+i}));
const source=["แพทย์\tDec '26\tJan '27",...units.map((u,i)=>'ชื่อเดิม'+i+'\t'+u+'\tTrauma')].join('\n');
test('Rotation maps approved units, aliases and exact months only',()=>{
 assert.deepEqual(readRotation(source,'2026-12',people).rows.map(p=>p.unit),['Upper GI','Upper GI','Vascular','Ped','HBP','B&E','','','','','HBP']);
 assert.ok(readRotation(source,'2027-01',people).rows.every(p=>p.unit==='Trauma'));
 assert.throws(()=>readRotation(source,'2027-02',people));
});
test('conflicting and duplicate rows are manual',()=>{
 assert.equal(readRotation(source+'\nชื่อเดิม0\tColo\tChest','2026-12',people).rows[0].unit,'');
 assert.equal(readRotation(source,'2026-12',[...people,{...people[0],id:'extra'}]).rows[0].unit,'');
});
test('December roster: 26 internal and 11 manual, retaining 37 unique residents',()=>{
 const roster=['UGI','Vas','HNB','Peds','Colo','HBP','Chest','Trauma','HBP-LT'];
 const names=[...roster,...roster,...roster.slice(0,8),'Free','Free','Other','Other','Fix','Neuro','Anes','CVT','ICU','Plastic','Urology'];
 const list=names.map((u,i)=>({id:String(i),name:'สมมติ'+i,role:'resident'}));
 const table=["แพทย์\tDec '26",...list.map((p,i)=>p.name+'\t'+names[i])].join('\n');
 const {rows}=readRotation(table,'2026-12',list);
 assert.equal(new Set(rows.map(p=>p.id)).size,37);
 assert.equal(rows.filter(p=>p.unit).length,26);
 assert.equal(rows.filter(p=>!p.unit).length,11);
});
