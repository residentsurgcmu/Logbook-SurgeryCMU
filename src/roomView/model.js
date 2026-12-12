import {canManageSeats,canPickSeat,seatCell,ZONE_INFO,REAR_ZONE_INFO,MODERATOR_ZONE} from '../seatMap.js';
import {buildRoomGeometry,roomGeometryKey} from '../room3dGeometry.js';

// Code order and intentional gaps, approved CMU layout. Coordinates always come from buildRoomGeometry.
const rows={M:['12'],L:['12','123','123','123','123'],C:Array(6).fill('12'),R:['23','123','123','123'],H:['12'],S:['1234789','12345789'],B:['12345678']};
export const slots=Object.entries(rows).flatMap(([zone,lines])=>{
 let n=0;
 return lines.flatMap((line,i)=>[...line].map(col=>({seat_code:zone+(++n),zone,row_no:i+1,col_no:+col})));
});
const signature=roomGeometryKey({seats:slots});
export function fits(map){
 const s=map?.seats;
 return Array.isArray(s)&&s.length===64&&s.every(x=>x?.seat_code)&&roomGeometryKey(map)===signature;
}
export const room=buildRoomGeometry(slots);
export const chairs=Object.fromEntries(room.chairs.map(c=>[c.seat_code,c]));
export const zoneInfo=Object.fromEntries([...ZONE_INFO,...REAR_ZONE_INFO,MODERATOR_ZONE].map(z=>[z.zone,z]));
export const shortZone={M:'Moderator',L:'โซนซ้าย',C:'โต๊ะกลาง',R:'โซนขวา',H:'Chairman',S:'Staff',B:'ที่นั่งเสริม'};
export const direction=s=>s.zone==='M'?'มองเข้าห้อง':'มองไปทางจอ';
export function seatLine(s){
 if(s.zone==='M')return 'หน้าห้องฝั่งขวา';
 if(s.zone==='H')return 'หัวโต๊ะกลาง';
 if(s.zone==='S')return s.row_no===1?'แถวหน้า':'แถวหลัง';
 if(s.zone==='B')return 'ท้ายห้อง';
 return 'แถว '+s.row_no+(s.zone==='C'?(s.col_no===1?' ซ้าย':' ขวา'):'');
}
export function roomIdentity(map,id){
 return JSON.stringify([id,map.session.id,map.session.layout_id,map.me.user_id,map.me.role]);
}
export function actionFor(map,s,manage){
 if(!s||!map.session.open||map.session.ended)return '';
 const state=seatCell(s,map).state;
 if(manage || map.me.role==='admin'){
  if(!canManageSeats(map))return '';
  if(s.occupant?.role==='resident')return 'manage';
  return state==='free'&&!['H','S'].includes(s.zone)?'manage':'';
 }
 if(!canPickSeat(map,s))return '';
 return state==='free'?'hold':state==='myhold'?'resume':'';
}
export function preferred(map){
 const own=map.me.seat||map.me.hold?.seat_code;
 return map.seats.some(s=>s.seat_code===own)?own:'';
}
export function seatSearch(map,text){
 const val=text.trim().toLowerCase();
 const matches=map.seats.filter(s=>[s.seat_code,s.occupant?.name,shortZone[s.zone]].some(v=>v?.toLowerCase().includes(val)));
 return matches.sort((a,b)=>Number(b.seat_code.toLowerCase()===val)-Number(a.seat_code.toLowerCase()===val)||a.seat_code.localeCompare(b.seat_code,'en',{numeric:true}));
}
