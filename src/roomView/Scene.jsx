import React,{useRef,useEffect,useState} from 'react';
import {Btn} from './Icons.jsx';
import {room} from './model.js';
import {cameraNames} from './live.js';
import {mount} from './viewer.js';
export default function Scene({occ,paused,states,focus='',pick,scene='angle',mode='normal',marks=[],light='day',figures=true,flight,layout=room,scenePick,onFail}){
 const host=useRef(),marker=useRef(),tip=useRef(),overlay=useRef(),labels=useRef(),ref=useRef(),cb=useRef();
 cb.current={pick,onFail};
 const [fail,bad]=useState(false);
 useEffect(()=>{
  let live=true;
  const failed=()=>{if(live){bad(true);cb.current.onFail?.()}};
  try{ref.current=mount(host.current,{layout,pick:k=>cb.current.pick?.(k),failed,marker:marker.current,tip:tip.current,overlay:overlay.current,labels:labels.current})}
  catch{failed()}
  return ()=>{live=false;ref.current?.dispose();ref.current=null}
 },[layout]);
 useEffect(()=>{ref.current?.pause(paused)},[paused,layout]);
 useEffect(()=>{ref.current?.preset(scene)},[scene,layout]);
 useEffect(()=>{
  ref.current?.set({states,active:focus,occupants:occ,labels:marks,mode,light,showFigures:figures});
 },[occ,states,focus,mode,light,figures,JSON.stringify(marks),layout]);
 useEffect(()=>{
  if(flight?.k)ref.current?.fly(flight.k,flight.zoom,window.matchMedia('(prefers-reduced-motion: reduce)').matches?0:flight.speed);
  else ref.current?.preset(scene);
 },[flight]);
 return <div className={'world '+light}>
  <div className="rv-stage" ref={host}>
   <canvas className="rv-overlay" hidden ref={overlay}/>
   <span className="rv-marker" ref={marker} hidden/><span className="rv-marker rv-tip" hidden ref={tip}/>
   <div className="tagmap" ref={labels}/>
  </div>
  {fail?<div className="lost">เปิด 3D ไม่ได้ · เลือกที่นั่งจากผัง 2D</div>:<>
  <div className="sceneTools">
   <select aria-label="เลือกมุมกล้อง" value={scene} onChange={e=>scenePick(e.target.value)}>
    {Object.entries(cameraNames).map(([k,v])=><option value={k} key={k}>{v}</option>)}
   </select>
   <Btn icon="minus" label="ซูมออก" onClick={()=>ref.current?.zoom(.8)}/>
   <Btn icon="plus" label="ซูมเข้า" onClick={()=>ref.current?.zoom(1.25)}/>
   <Btn icon="spin" label="คืนมุมกล้อง" onClick={()=>ref.current?.preset(scene)}/>
  </div></>}
 </div>
}
