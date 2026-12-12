import React,{lazy,Suspense,useEffect,useMemo,useRef,useState} from 'react';
import {bangkokHm} from '../seatMap.js';
import {preferred,room,shortZone,chairs,seatLine} from './model.js';
import {isSupervisor,projectMap,readPrefs,savePrefs,replay,tones,lights} from './live.js';
import {Btn} from './Icons.jsx';
import {Flat} from './Flat.jsx';
import {SelectSeat,SeatInfo,Find,Spotlight,Timeline,useTimeline,Draft,useDraft,Pulse} from './Tools.jsx';
import {SeatQR} from './SeatQR.jsx';
import {download,snapshot} from './exports.js';
import './room.css';

const newScene=()=>lazy(()=>import('./Scene.jsx'));
let Scene=newScene();
class SceneBoundary extends React.Component {
  state={failed:false};
  static getDerivedStateFromError(){return {failed:true}}
  componentDidCatch(){Scene=newScene();this.props.failed()}
  render(){return this.state.failed?null:this.props.children}
}
const regular={seat:'เลือกที่นั่ง',search:'ค้นหาในผัง',qr:'QR ประจำโต๊ะ',walk:'เดินชมที่นั่ง',compare:'เปรียบเทียบที่นั่ง',camera:'แสงและมุมโปรด'};
const supervisor={pulse:'ภาพรวมการเช็กอิน',clock:'เวลาเช็กอิน',academic:'ชั้นปีและอาจารย์',roles:'ไฮไลต์บทบาท'};
const management={snapshot:'บันทึกภาพผัง',draft:'จัดผังฉบับร่าง'};
const legend={clock:{early:'✓ ตรงเวลา',late:'+ ตั้งแต่เวลาเกณฑ์',unknown:'– ไม่มีข้อมูล'},academic:{'PGY 1':'1 · PGY 1','PGY 2':'2 · PGY 2','PGY 3':'3 · PGY 3','PGY 4':'4 · PGY 4',Staff:'S · Staff'}};
const dateTime=iso=>new Intl.DateTimeFormat('th-TH',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Bangkok'}).format(new Date(iso));
function Eye({code}) {
  return <figure><img loading="lazy" src={'/rc-room-v4/'+code+'.webp'} alt={'มุมมองจากเก้าอี้ '+code}/>
    <figcaption><b>{code}</b> · {shortZone[code[0]]} · {seatLine(chairs[code])}</figcaption></figure>;
}
function Legend({tool}) {
  if(legend[tool])return <div className="r4-legend">{Object.entries(legend[tool]).map(([k,title])=><span key={k}><i style={{background:tones[k]}}/>{title}</span>)}</div>;
  return <div className="r4-legend"><span>○ ว่าง</span><span>● มีผู้นั่ง</span><span>⋯ รอยืนยัน</span><span><i style={{background:'#b44120'}}/>กำลังดู</span></div>;
}

export default function Room({map,onSeat,manage=false,busy=false,paused=false,report}) {
  const admin=map.me.role==='admin', supervisorView=isSupervisor(map);
  const tools={...regular,...(supervisorView?supervisor:{}),history:admin?'ย้อนหลังทั้งห้อง':'ที่นั่งของฉันย้อนหลัง',...(admin?management:{})};
  const [prefs]=useState(()=>readPrefs(map));
  const [tool,setTool]=useState('seat');
  const [three,setThree]=useState(prefs.three),[scene,setScene]=useState(prefs.scene);
  const [light,setLight]=useState(prefs.light),[figures,show]=useState(true);
  const [flight,fly]=useState(null),[notice,tell]=useState('');
  const [focus,select]=useState(()=>preferred(map)||prefs.seat||'');
  const [other,setOther]=useState('R7'),[step,setStep]=useState(0);
  const [spots,setSpots]=useState({});
  const [timeline,seek]=useTimeline(map.session.id,tool==='history',admin,report);
  const draft=useDraft();
  const stage=useRef();
  const [enlarged,enlarge]=useState(false);
  function toggleSize(){
    enlarge(!enlarged);
    if(!enlarged)requestAnimationFrame(()=>{
      const box=stage.current;
      const target=box?.querySelector('[aria-pressed="true"]');
      if(!box)return;
      if(!target){box.scrollLeft=(box.scrollWidth-box.clientWidth)/2;return;}
      const b=box.getBoundingClientRect(),s=target.getBoundingClientRect();
      box.scrollLeft+=s.x-b.x+(s.width-b.width)/2;
      box.scrollTop+=s.y-b.y+(s.height-b.height)/2;
    });
  }
  const data=useMemo(()=>projectMap(map,spots),[map,spots]);
  const moves=timeline?.moves, event=moves?.[timeline?.index];
  const historical=tool==='history',edit=tool==='draft'&&admin,snap=tool==='snapshot'&&admin;
  const comparing=tool==='compare',walk=tool==='walk',eye=walk&&step===2;
  const occ=historical?replay(moves||[],timeline?.index):edit?{}:data.occ;
  const layer=['clock','academic','roles'].includes(tool)?tool:'normal';
  const viewed=historical?event?.to||event?.from||'':edit?draft.item:snap?'':focus;
  const cells=historical||edit?{}:data.cells;
  const marks=layer==='roles'?Object.entries(occ).filter(([,p])=>p.role).map(([k,p])=>({k,text:k+' · '+p.role,bg:tones[p.role]})):[];
  const states=useMemo(()=>Object.fromEntries(Object.entries(data.cells).filter(([,c])=>['held','myhold','mine'].includes(c.state)).map(([k,c])=>[k,c.state])),[data]);
  const chosen=map.seats.find(s=>s.seat_code===focus);
  const last=prefs.seat;
  const now=map.session.now;
  const show3D=three&&!snap&&!comparing&&!eye;
  const isCurrent=map.session.open&&!map.session.ended;
  useEffect(()=>{
    if(map.me.seat && isCurrent && !admin) {
      savePrefs(map,{seat:map.me.seat});select(map.me.seat);
    }
  },[map.me.seat,isCurrent,admin]);
  function aim(key){setScene(key);fly(null);}
  function fail(){setThree(false);fly(null);tell('แสดงผัง 3D ไม่ได้บนอุปกรณ์นี้ ใช้ผัง 2D แทน');}
  function choose(k){
    if(!Object.hasOwn(chairs,k))return;
    select(k); if(three)fly({k,zoom:2.1,speed:730});
  }
  function fromTool(k){setTool('seat');choose(k);tell('');}
  function change(next) {
    if(!Object.hasOwn(tools,next))return;
    tell('');setTool(next);setStep(0);fly(null);enlarge(false);
    if(next==='compare'||next==='walk') {
      const first=focus||'L5';select(first);
      setOther(first==='R7'?'L5':'R7');
      if(next==='walk')setThree(true);
    }
    if(next==='roles'||next==='clock'||next==='academic')show(true);
  }
  function advance(i){
    setStep(i);setThree(true);
    fly(i===1?{k:focus,zoom:2.6,speed:1000}:null);
  }
  function pick(k) {
    if(edit){draft.setItem(k);return;}
    if(historical||snap)return;
    if(walk){select(k);if(step===1)fly({k,zoom:2.6,speed:700});return;}
    if(['qr','search','pulse'].includes(tool))return fromTool(k);
    choose(k);
  }
  function capture(){
    const svg=stage.current?.querySelector('svg.mapSvg');
    if(!admin||!snap||!svg)return;
    download('RC-Room-'+new Date(now).getTime()+'.svg',snapshot(svg,dateTime(now),data.taken),'image/svg+xml');
  }
  const modeButton=(id,label,icon)=><Btn icon={icon} aria-pressed={show3D===id} onClick={()=>{tell('');setThree(id);enlarge(false);fly(null);if(walk)setStep(0)}}>{label}</Btn>;
  return <div className="r4">
    <div className="r4-bar">
      <select aria-label="เครื่องมือผังที่นั่ง" value={tool} onChange={e=>change(e.target.value)}>
        {Object.entries(tools).map(([k,title])=><option key={k} value={k}>{title}</option>)}
      </select>
      <Btn icon="lens" label="ค้นหาที่นั่งหรือชื่อ" aria-pressed={tool==='search'} onClick={()=>change(tool==='search'?'seat':'search')}/>
      {!comparing&&!snap&&!eye&&<div className="r4-pair">{modeButton(false,'2D','map')}{modeButton(true,'3D','cube')}</div>}
    </div>
    {notice&&<p role="status">{notice}</p>}
    <div className="r4-shell">
      <section className="r4-board" aria-label="ห้องประชุม 64 ที่นั่ง">
        <div className="r4-info">
          <span>{edit?'ฉบับร่าง':historical?'ย้อนหลัง':map.session.ended?'จบการประชุม':!isCurrent?'ก่อนเปิดห้อง':admin?'ข้อมูล ณ':'อัปเดต'} {edit?'':historical?(event?bangkokHm(event.at):''):bangkokHm(now)}</span>
          {!historical&&!edit&&<span>ยืนยันแล้ว <b>{data.taken} / 64</b></span>}
        </div>
        {comparing?<div className="r4-compare"><Eye code={focus}/><Eye code={other}/></div>:eye?<Eye code={focus}/>:
          <div ref={stage} className={'r4-stage '+(show3D?'r4-three':enlarged?'r4-enlarged':'')}>
            {show3D?<SceneBoundary failed={fail}><Suspense fallback={<p role="status">กำลังโหลดห้อง 3D…</p>}>
              <Scene scene={scene} layout={edit?draft.layout:room} occ={occ} states={historical||edit?null:states}
                focus={viewed} pick={pick} marks={marks} mode={layer} light={light} paused={paused}
                figures={historical||layer!=='normal'||figures} flight={flight} onFail={fail} scenePick={aim}/>
            </Suspense></SceneBoundary>:
            <Flat layout={edit?draft.layout:room} edit={edit} drag={draft.move} occ={occ} focus={viewed} pick={pick} cells={cells}
              mode={layer} trail={historical?event:null} readOnly={historical||snap}/>}
          </div>}
        {eye||comparing?<small>มุมมองระดับสายตาโดยประมาณจากแบบจำลอง</small>:historical?<small>{admin?'ตามบันทึกการยืนยันและคืนที่นั่ง':'เฉพาะการใช้ที่นั่งของฉัน'}</small>:edit?<small>{show3D?'ตรวจร่างในมุม 3D':'ขยับตำแหน่งได้บนผัง'}</small>:
          show3D&&layer==='normal'?<small>{figures?'ตัวคนแสดงตำแหน่งที่ยืนยันแล้ว':'ซ่อนตัวคนชั่วคราว'} · ลากเพื่อหมุนห้อง</small>:<Legend tool={tool}/>}
        {!show3D&&!eye&&!comparing&&!snap&&!edit&&<Btn className="r4-scale" icon={enlarged?'minus':'plus'} aria-pressed={enlarged} onClick={toggleSize}>{enlarged?'ดูทั้งห้อง':'ขยายผัง'}</Btn>}
      </section>
      <section className="r4-side" aria-label={tools[tool]}>
        {tool==='seat'&&<>
          <SelectSeat title="ตำแหน่ง" seat={focus} pick={choose}/>
          {last&&focus!==last&&!map.me.seat&&<Btn icon="pin" onClick={()=>choose(last)}>ดูที่เดิม {last}</Btn>}
          <SeatInfo {...{map,focus,pick:choose,cells,last,onSeat,manage,busy}}/>
          {focus&&<div className="r4-line">
            <Btn icon="eye" onClick={()=>change('walk')}>เดินชม</Btn>
            <Btn onClick={()=>change('compare')}>เทียบมุมมอง</Btn>
          </div>}
          <div className="r4-line">
            <Btn icon="expand" onClick={()=>change('qr')}>QR โต๊ะ</Btn>
            {focus&&<Btn icon="loc" onClick={()=>{setThree(true);fly({k:focus,zoom:3,speed:940})}}>ซูมไปที่ {focus}</Btn>}
            <Btn icon="tint" onClick={()=>change('camera')}>ตั้งค่ามุมมอง</Btn>
          </div>
          {supervisorView&&<Btn onClick={()=>change('pulse')}>ภาพรวมการเช็กอิน</Btn>}
        </>}
        {tool==='search'&&<Find map={map} choose={fromTool}/>}
        {tool==='qr'&&<SeatQR pick={fromTool} focus={focus} admin={admin}/>}
        {walk&&<>
          <SelectSeat title="เดินชม" seat={focus} pick={pick}/>
          <div className="r4-line">{['ทั้งห้อง','แถวที่นั่ง','ระดับตา'].map((title,i)=><Btn key={title} aria-pressed={step===i} onClick={()=>advance(i)}>{title}</Btn>)}</div>
          <Btn className="r4-main" icon="next" onClick={()=>advance((step+1)%3)}>{['ไปที่แถว','มองจาก '+focus,'เริ่มเดินชมใหม่'][step]}</Btn>
        </>}
        {comparing&&<>
          <SelectSeat title="ตำแหน่งแรก" seat={focus} pick={select} exclude={other}/>
          <SelectSeat title="เทียบกับ" seat={other} pick={setOther} exclude={focus}/>
          <div className="r4-line">{[focus,other].map(k=><Btn key={k} onClick={()=>fromTool(k)}>ดูที่นั่ง {k}</Btn>)}</div>
        </>}
        {tool==='camera'&&<>
          <label>แสงในห้อง 3D<select value={light} onChange={e=>{setLight(e.target.value);setThree(true)}}>
            {Object.entries(lights).map(([v,t])=><option key={v} value={v}>{t}</option>)}
          </select></label>
          <Btn onClick={()=>show(v=>!v)}>{figures?'ซ่อนตัวคน':'แสดงตัวคน'}</Btn>
          <small>จำรูปแบบ 2D หรือ 3D มุมกล้องที่เลือก และแสงของบัญชีนี้ในเครื่องนี้</small>
          <Btn className="r4-main" onClick={()=>tell(savePrefs(map,{three,scene,light})?'บันทึกมุมโปรดแล้ว':'อุปกรณ์นี้ไม่อนุญาตให้บันทึก')}>บันทึกมุมโปรด</Btn>
        </>}
        {tool==='pulse'&&supervisorView&&<Pulse data={data} choose={fromTool}/>}
        {(tool==='clock'||tool==='academic')&&supervisorView&&<>
          <strong>{tools[tool]}</strong>
          {tool==='clock'&&<small>ตรงเวลาเมื่อเช็กอินก่อน {bangkokHm(map.session.on_time_at)} น.</small>}
          <SelectSeat title="ดูตำแหน่ง" seat={focus} pick={choose}/>
          {chosen?.occupant&&<b>{chosen.occupant.name} · {tool==='clock'?bangkokHm(data.present.find(p=>p.user_id===chosen.occupant.user_id)?.checked_in_at)||'ไม่มีข้อมูล':occ[focus].level}</b>}
          <div className="r4-list">{Object.entries(occ).map(([k,p])=><Btn key={k} onClick={()=>choose(k)}>
            <b>{k}</b> {tool==='clock'?legend.clock[p.clock]:p.level} · {p.name}
          </Btn>)}</div>
        </>}
        {tool==='roles'&&supervisorView&&<Spotlight focus={focus} pick={choose} occ={occ}
          setRole={role=>setSpots({...spots,[focus]:{id:chosen.occupant.user_id,role}})}/>}
        {historical&&<Timeline state={timeline} seek={seek} admin={admin}/>}
        {snap&&<><strong>เก็บภาพผังแบบไม่ระบุชื่อ</strong>
          <small>{dateTime(now)} · แสดงเฉพาะรหัสและสถานะที่นั่ง</small>
          <Btn className="r4-main" onClick={capture}>ดาวน์โหลดภาพ SVG</Btn>
        </>}
        {edit&&<Draft {...draft}/>}
        {tool!=='seat'&&<Btn icon="back" onClick={()=>change('seat')}>กลับไปที่ผัง</Btn>}
      </section>
    </div>
  </div>;
}
