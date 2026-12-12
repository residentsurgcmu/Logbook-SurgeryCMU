import {seatCell, seatAriaLabel} from '../seatMap.js';
import {actionFor, chairs, room, shortZone} from './model.js';

export const tones = {
  early:'#257658', late:'#a7481b', unknown:'#57636b', Staff:'#3a4565',
  'PGY 1':'#277b68','PGY 2':'#3969a4','PGY 3':'#925520','PGY 4':'#8d4c86',
  Moderator:'#b54e29',Chairman:'#404786',Presenter:'#087761',Discussant:'#805079'
};
export const isSupervisor = map => ['admin','staff'].includes(map.me.role);
export const cameraNames = {angle:'มุมเฉียง',gallery:'ฝั่งกรอบรูป',top:'มุมบน',back:'จากหลังห้อง',front:'จากหน้าห้อง'};
export const lights = {morning:'เช้า',day:'กลางวัน',project:'ฉายสไลด์',dusk:'เย็น'};
export const hasSeat = key => typeof key==='string' && Object.hasOwn(chairs,key);
export const seatQR = k => hasSeat(k) ? 'RC-SEAT/ROOM64/'+k : '';
export function readSeatQR(raw) {
  const k = typeof raw==='string' && raw.split('/').at(-1);
  return hasSeat(k) && raw===seatQR(k) ? k : '';
}

// Read only the seats and people the existing RPC returned for this user and round.
export function projectMap(map, spotlights={}) {
  const people = new Map((map.people||[]).map(p=>[p.user_id,p]));
  const occ = {}, cells = {}, zones = {};
  let held=0;
  for (const [i,s] of map.seats.entries()) {
    const k=s.seat_code, p=s.occupant, cell=seatCell(s,map);
    cells[k]={...cell,aria:seatAriaLabel(s,cell)};
    const zone=zones[s.zone]??={name:shortZone[s.zone],count:0,total:0};
    zone.total++;
    if (!p) { if (s.held) held++; continue; }
    zone.count++;
    const participant=people.get(p.user_id);
    const time=isSupervisor(map) && participant?.checked_in_at ? participant.on_time : null;
    const role=isSupervisor(map) && spotlights[k]?.id===p.user_id ? spotlights[k].role : '';
    occ[k]={
      id:i+1, name:p.name, role,
      level:p.role==='staff'?'Staff':p.pgy?'PGY '+p.pgy:'—',
      clock:time===true?'early':time===false?'late':'unknown',
    };
  }
  const taken=Object.keys(occ).length;
  const present=isSupervisor(map)?[...people.values()].filter(p=>p.checked_in_at):[];
  return {occ,cells,zones,taken,held,free:map.seats.length-held-taken,present};
}

export function closest(map, key) {
  if (!hasSeat(key)) return [];
  const a=chairs[key];
  const score=({seat_code:k})=>Math.hypot(chairs[k].x-a.x,chairs[k].z-a.z)+(a.zone===chairs[k].zone?0:4);
  return map.seats.filter(s=>s.seat_code!==key && hasSeat(s.seat_code) && actionFor(map,s,false)==='hold')
    .sort((x,y)=>score(x)-score(y)||x.col_no-y.col_no).slice(0,3);
}

export function readPrefs(map) {
  const {user_id,role}=map.me;
  const key='rc:room:v4:'+JSON.stringify([user_id,role,map.session.layout_id]);
  let p={};
  try {p=JSON.parse(localStorage.getItem(key))||{};} catch { /* no persistence */ }
  return {key, seat:hasSeat(p.seat)?p.seat:'', scene:Object.hasOwn(cameraNames,p.scene)?p.scene:'angle',
    light:Object.hasOwn(lights,p.light)?p.light:'day', three:p.three===true};
}

export function savePrefs(map, next) {
  const {key,...before}=readPrefs(map);
  if(!map.me.user_id || !map.session.layout_id) return false;
  try {localStorage.setItem(key,JSON.stringify({...before,...next}));return true;} catch {return false;}
}

// History remains personal except for the authorised Admin report. Reconstruct by seat,
// not by name. Two users can have the same display name. Do not expose event notes.
const arrivals=new Set(['confirm','staff_set','move']);
const exits=new Set(['release','staff_release','urgent','reserve']);
export function movements(rows) {
  return (rows||[]).flatMap(event=>{
    const {seat_code:code,kind,at}=event;
    if(!hasSeat(code)||!Number.isFinite(Date.parse(at))) return [];
    if(arrivals.has(kind)) return [{at,to:code,from:hasSeat(event.detail?.from)?event.detail.from:''}];
    if(exits.has(kind)) return [{at,from:code,to:''}];
    return [];
  }).sort((a,b)=>Date.parse(a.at)-Date.parse(b.at));
}

export function replay(moves, index) {
  const occ={};
  for(let i=0;i<=index && i<moves.length;i++) {
    const {from,to}=moves[i];
    if(from) delete occ[from];
    if(to) occ[to]={id:i+1,level:'—',name:'มีผู้นั่ง',clock:'unknown'};
  }
  return occ;
}

export function shift(layout,key,dx,dz) {
  if(!Number.isFinite(dx)||!Number.isFinite(dz)) return null;
  const snap=n=>Math.round(n*10)/10;
  const next=structuredClone(layout);
  const chair=next.chairs.find(q=>q.seat_code===key);
  const item=chair||next.desks.find(q=>q.id===key);
  if(!item)return null;
  item.x+=snap(dx);item.z+=snap(dz);
  if(chair) for (const edge of ['min','max']) {
    chair.bounds[edge+'X']+=snap(dx); chair.bounds[edge+'Z']+=snap(dz);
  }
  const boxes=[...next.chairs.map(q=>[q.x-.26,q.z-.24,.52,.48]),...next.desks.map(d=>[d.x,d.z,d.w,d.d])];
  for(const [i,[x,z,w,h]] of boxes.entries()){
    if(x<-.73||z< -2.8||x+w>11.16||z+h>11.1)return null;
    if(boxes.slice(i+1).some(([a,b,c,d])=>x<a+c-.001&&x+w>a+.001&&z<b+d-.001&&z+h>b+.001))return null;
  }
  return next;
}
export function draftExport(layout) {
  const coords=(obj)=>({x:+obj.x.toFixed(3),z:+obj.z.toFixed(3)});
  return {version:4,draft:true,room:room.room,
    chairs:layout.chairs.map(q=>({seat_code:q.seat_code,...coords(q)})),
    desks:layout.desks.map(d=>({id:d.id,...coords(d),w:d.w,d:d.d}))};
}
