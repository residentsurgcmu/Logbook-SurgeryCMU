import React from 'react';
import {chairs,room} from './model.js';
import {tones} from './live.js';
export function tag(k,p,mode){
 if(!p)return '';
 if(mode==='academic')return p.level==='Staff'?'S':p.level.at(-1);
 if(mode==='clock')return ({early:'✓',late:'+',unknown:'–'})[p.clock];
 return k;
}
export function color(p,mode){
 return !p?'':mode==='academic'?tones[p.level]:mode==='clock'?tones[p.clock]:mode==='roles'?tones[p.role]:'';
}
const spot=(x,z)=>[56+x*48,64+(z+2.2)*41];
export function Flat({occ,readOnly,focus,pick,mode='',cells={},trail,edit,layout=room,drag}){
 const origin=React.useRef(null), tip=React.useId();
 function point(e){
  const svg=e.currentTarget.ownerSVGElement;
  const pt=svg.createSVGPoint();pt.x=e.clientX;pt.y=e.clientY;
  return pt.matrixTransform(svg.getScreenCTM().inverse());
 }
 const handlers=(kind,key)=>!edit?{}:{
  onPointerDown(e){e.preventDefault();origin.current=point(e);e.currentTarget.setPointerCapture(e.pointerId)},
  onPointerUp(e){if(!origin.current)return;const end=point(e);drag(kind,key,(end.x-origin.current.x)/48,(end.y-origin.current.y)/41);origin.current=null},
  onPointerCancel(){origin.current=null}
 };
 return <svg className={'mapSvg '+(edit?'dirty':'')} viewBox="0 0 610 630" textAnchor="middle" aria-label="ผัง 64 ที่นั่ง">
  <rect x="11" y="8" width="588" height="613" rx="25" fill="var(--paper)" stroke="var(--line)" strokeWidth="2"/>
  <path d="M202 41 Q306 23 408 41" stroke="var(--brand)" strokeLinecap="round" fill="none" strokeWidth="5"/>
  <text x="305" y="68" fontSize="18">จอภาพ</text>
  <path d="M45 47h59v20H45Z" fill="var(--wood)"/>
  <text x="75" y="88" fontSize="15">โพเดียม</text>
  <text x="491" y="32" fontSize="17">Moderator</text>
  <g fontSize="17">{['โซนซ้าย','โต๊ะกลาง','โซนขวา'].map((z,i)=><text key={z} x={[116,306,496][i]} y="119">{z}</text>)}</g>
  {!edit&&<><text x="305" y="439" fontSize="15">Chairman</text><text x="308" y="489" fontSize="16">Staff</text><text x="305" y="558" fontSize="15">ที่นั่งเสริม</text></>}
  {layout.desks.map(d=>{
   const [x,y]=spot(d.x,d.z),sel=edit&&focus===d.id;
   return <rect key={d.id} {...handlers('desk',d.id)} data-desk={d.id} x={x} y={y} rx="4" width={d.w*48} height={d.d*41} fill={sel?'#e08f38':'var(--wood)'} stroke={sel?'#b34c20':'var(--edge)'} strokeWidth={sel?3:1}/>
  })}
  {layout.chairs.map(q=>{
   const k=q.seat_code,[x,y]=spot(q.x,q.z),p=occ[k],act=focus===k,cell=cells[k];
   const mine=cell?.state==='mine', held=cell?.state==='held'||cell?.state==='myhold';
   const ink=color(p,mode);
   const bg=act?'#b44120':ink||(mine?'var(--brand)':held?'#f8d8a8':p?'var(--occupied)':'var(--surface)');
   const fg=act||ink?'#fff':mine?'var(--on-brand)':held?'#59371b':p?'var(--text)':'var(--brand)';
   return <g role={readOnly?undefined:'button'} tabIndex={readOnly?undefined:0} key={k} data-code={k} transform={'translate('+x+','+y+')'}
    aria-pressed={readOnly?undefined:act} aria-label={cell?.aria || k+' '+(p?.name||'')}
    onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();pick(k)}}} onClick={edit?undefined:()=>pick(k)} {...handlers('chair',k)}>
    <rect width="42" height="36" x="-21" y="-18" fill="transparent"/>
    {act&&<rect x="-20" y="-17" rx="8" width="40" height="34" fill="none" stroke="#c75028" strokeWidth="2"/>}
    <rect width="34" height="27" x="-17" y="-14" rx="6" stroke={act?bg:ink|| (p?'var(--line-strong)':'var(--brand)')} fill={bg} strokeWidth="1.5"/>
    <path d={q.zone==='C'?(q.col_no===1?'M-16 -10v20':'M16 -10v20'):q.zone==='M'?'M-12 -13h24':'M-12 12h24'} stroke={fg} strokeWidth="2.3" opacity=".68"/>
    {held && <path d="M-14 -10h28" stroke={fg} strokeWidth="2" strokeDasharray="3 2"/>}
    {p && !ink && <circle cx="12" cy="-10" r="3" fill={fg}/>}
    <text y="5" fontSize={k.length>2?14:16} fill={fg}>{ink?tag(k,p,mode):k}</text>
   </g>
  })}
  {trail?.from&&trail?.to&&(()=>{
   const a=chairs[trail.from],b=chairs[trail.to];
   const [x,y]=spot(a.x,a.z),[u,v]=spot(b.x,b.z);
   const side=x>305?-1:1,c=x+side*102;
   return <g pointerEvents="none">
    <defs><marker id={tip} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="4" markerHeight="4" orient="auto"><path d="M0 0 L10 5 L0 10z" fill="#c14d25"/></marker></defs>
    <path d={'M'+(x+side*22)+' '+y+'H'+c+'V'+v+'H'+(u+side*24)} stroke="#c14d25" strokeWidth="4" strokeDasharray="7 4" fill="none" markerEnd={'url(#'+tip+')'}/>
    <rect x={x-21} y={y-18} width="42" height="36" rx="9" fill="none" stroke="#c14d25" strokeDasharray="4 3" strokeWidth="2.4"/>
   </g>
  })()}
 </svg>
}
