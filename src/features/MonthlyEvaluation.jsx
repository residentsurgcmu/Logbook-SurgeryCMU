import React, {useEffect,useState} from 'react';
import {supabase} from '../supabase';
import {items,documentLabels,documentScale,monthlyGraph} from '../monthlyAssessment';

const stages={collect:'เปิดรับใบคะแนน',review:'ทบทวนผลของหน่วย',sign:'รอลงนาม',notified:'แจ้งฝ่ายการศึกษาแล้ว',published:'ประกาศแล้ว'};
const outcomes=['ผ่าน','ผ่าน แต่ต้องติดตาม','ไม่ผ่าน'];
function Choice({label,options,value,onChange,required=true}) {
  return <label>{label}<select required={required} value={value??''} onChange={e=>onChange(e.target.value)}><option value="">เลือก</option>{options.map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label>;
}
function Docs({values,update}) {
  return documentLabels.map((label,i)=><Choice key={label} label={label} options={[...documentScale.keys()].map(k=>[k,k])} value={values[i]} onChange={v=>update(values.map((x,j)=>j===i?v:x))}/>);
}
function Create({people,run}) {
 const [data,set]=useState({roster:[]});
 const field=(k,v)=>set(p=>({...p,[k]:v}));
 const options=role=>people.filter(p=>p.role===role).map(p=>[p.id,p.name]);
 return <details><summary>เปิดรอบประเมิน</summary><form onSubmit={e=>{e.preventDefault();run(null,'create',{...data,month:data.month+'-01'})}}>
 <Choice label="Resident" options={options('resident')} value={data.resident} onChange={v=>field('resident',v)}/>
 <label>หน่วย<input required onChange={e=>field('unit',e.target.value)}/></label><label>เดือน<input required type="month" onChange={e=>field('month',e.target.value)}/></label>
 <fieldset><legend>อาจารย์ที่ต้องลงนามในรอบนี้</legend>{options('staff').map(([id,name])=><label key={id}><input type="checkbox" checked={data.roster.includes(id)} onChange={e=>field('roster',e.target.checked?[...data.roster,id]:data.roster.filter(x=>x!==id))}/>{name}</label>)}</fieldset>
 <Choice label="ผู้ประสานงาน" options={options('staff').filter(([id])=>data.roster.includes(id))} value={data.coordinator} onChange={v=>field('coordinator',v)}/>
 <Choice label="ผู้รับแจ้งฝ่ายการศึกษา" options={[...options('admin'),...options('staff')]} value={data.education} onChange={v=>field('education',v)}/>
 <button>เปิดรอบ</button></form></details>;
}
function Sheet({r,run}) {
 const [s,set]=useState(r.mine??{scores:Array(20).fill(''),logs:['',''],evidence:{},red_flag:false,absent_days:0});
 const field=(k,v)=>set(p=>({...p,[k]:v}));
 return <details><summary>{r.mine?'ดูและแก้ไขใบที่ลงนาม':'ให้คะแนนและลงนาม'}</summary><form onSubmit={e=>{e.preventDefault();run(r.id,'sign',s)}}>
 {items.map((label,i)=><React.Fragment key={label}><Choice label={label} value={s.scores[i]} options={[1,2,3,4,5].map(n=>[n,n])} onChange={v=>field('scores',s.scores.map((x,j)=>i===j?Number(v):x))}/>
 {s.scores[i]===1&&<label>วันที่และเหตุการณ์ประกอบ<textarea required value={s.evidence[i+1]??''} onChange={e=>field('evidence',{...s.evidence,[i+1]:e.target.value})}/></label>}</React.Fragment>)}
 <Docs values={s.logs} update={v=>field('logs',v)}/><label>ขาดงานโดยไม่ลา (วัน)<input required type="number" min="0" max="31" value={s.absent_days} onChange={e=>field('absent_days',e.target.value)}/></label>
 <label><input type="checkbox" checked={s.red_flag} onChange={e=>field('red_flag',e.target.checked)}/>พบ Red flag</label>{s.red_flag&&<label>วันที่และเหตุการณ์ Red flag<textarea required value={s.evidence.red_flag??''} onChange={e=>field('evidence',{...s.evidence,red_flag:e.target.value})}/></label>}
 <button>ลงนามยืนยันใบของฉัน</button></form></details>;
}
function Review({r,run}) {
 const [d,set]=useState({logs:r.facts?.logs??['','']});
 const field=(k,v)=>set(p=>({...p,[k]:v}));
 return <form onSubmit={e=>{e.preventDefault();run(r.id,'review',d)}}>
 <Docs values={d.logs} update={v=>field('logs',v)}/><Choice label="มติของหน่วย" options={outcomes.map(x=>[x,x])} value={d.outcome} onChange={v=>field('outcome',v)}/>
 <label>เหตุผลที่จะแสดงให้ Resident<textarea required onChange={e=>field('reason',e.target.value)}/></label><label>คำแนะนำ<textarea onChange={e=>field('feedback',e.target.value)}/></label><button>ยืนยันมติเพื่อลงนาม</button></form>;
}
function Graph({r}) {
 return <><h3>{r.outcome}</h3><p>{r.reason}</p><p>{r.feedback}</p><figure><figcaption>ผลรายเดือน · สเกล 0 ถึง 100</figcaption>{monthlyGraph(r).map(x=><div key={x.label}><span>{x.label} · {x.status} {x.value==null?'ยังไม่มีข้อมูล':Math.round(x.value)}</span>{x.value!=null&&<progress aria-label={x.label} max="100" value={x.value}/>}</div>)}</figure><small>สถานะเอกสารแสดงชั่วคราวเป็น ไม่ทำ 0 · ไม่ครบ 50 · ครบ 100</small></>;
}
export default function MonthlyEvaluation({role}) {
 const personal=role==='resident';
 const [data,setData]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[version,refresh]=useState(0);
 useEffect(()=>{let live=true;supabase.rpc(personal?'rc_monthly_results':'rc_monthly_workspace').then(({data,error})=>{if(live){setData(data);setError(error?.message??'')}});return()=>{live=false}},[personal,version]);
 async function run(id,action,payload={}){setBusy(true);setError('');try{const {error}=await supabase.rpc('rc_monthly_record',{p_round:id,p_action:action,p_data:{...payload,revision:data?.rounds?.find(r=>r.id===id)?.rev}});if(error)throw error;refresh(v=>v+1)}catch(e){setError(e.message)}finally{setBusy(false)}}
 const rounds=personal?data:data?.rounds;
 return <section className="ms-card rc-monthly"><h2>{personal?'ผลประเมินรายเดือนของฉัน':'ประเมินรายเดือน'}</h2>{error&&<p role="alert">{error}</p>}
 <fieldset disabled={busy} style={{border:0,padding:0,minWidth:0}}>{role==='admin'&&data&&<Create people={data.people} run={run}/>}
 {!data&&!error&&<p>กำลังโหลด</p>}{rounds?.length===0&&<p>{personal?'ยังไม่มีผลที่ประกาศ':'ยังไม่มีรอบสำหรับคุณ'}</p>}
 {rounds?.map(r=><article key={r.round_id??r.id}><h3>{r.month.slice(0,7)} · {r.unit} {r.name}</h3>{personal?<><Graph r={r}/>{r.acknowledged_at?<p>รับทราบแล้ว</p>:<button onClick={()=>run(r.round_id,'ack')}>รับทราบผล</button>}</>:<>
 <p>{stages[r.stage]} · ลงนาม {r.signed+r.accepted}/{r.required}</p>
 {r.stage==='collect'&&role==='staff'&&<Sheet r={r} run={run}/>}
 {r.stage==='collect'&&r.coordinator&&r.signed>0&&<button onClick={()=>run(r.id,'close')}>ปิดรับใบและดูผลเฉลี่ย</button>}
 {r.means&&<details><summary>คะแนนเฉลี่ยรายข้อ</summary>{items.map((label,i)=><p key={label}>{label} · {Number(r.means[i]).toFixed(2)}/5</p>)}{r.facts.one&&<p>มีข้อที่ได้รับ 1 คะแนน ให้หน่วยหารือก่อนลงมติ</p>}</details>}
 {role==='staff'&&['review','sign'].includes(r.stage)&&<details><summary>หารือภายในหน่วย</summary>{r.messages?.map(m=><p key={m.id}><b>{m.name}</b> {m.message}</p>)}<form onSubmit={e=>{e.preventDefault();run(r.id,'discuss',{message:e.currentTarget.elements.message.value})}}><label>ความเห็นสำหรับหน่วย<textarea name="message" required maxLength={4000}/></label><button>ส่งความเห็น</button></form></details>}
 {r.review&&<p>{r.review.outcome} · {r.review.reason} · {r.review.logs.join(' / ')} · {r.review.feedback}</p>}
 {r.facts?.red&&<p>รอคณะกรรมการพิจารณา Red flag</p>}
 {r.stage==='review'&&r.coordinator&&!r.facts.red&&<Review key={r.rev} r={r} run={run}/>}
 {r.stage==='sign'&&!r.mine&&!r.my_accept&&role==='staff'&&<button onClick={()=>run(r.id,'accept')}>ลงนามรับรองคะแนนเฉลี่ย</button>}
 {r.stage==='sign'&&r.coordinator&&r.signed+r.accepted===r.required&&<button onClick={()=>run(r.id,'notify')}>ส่งเข้ากล่องฝ่ายการศึกษา</button>}
 {r.stage==='notified'&&r.coordinator&&<button onClick={()=>run(r.id,'publish')}>ประกาศผลใน My Space</button>}
 {r.coordinator&&['review','sign','notified'].includes(r.stage)&&<button onClick={()=>run(r.id,'reopen')}>เปิดรับใบอีกครั้งเป็นฉบับใหม่</button>}</>}</article>)}</fieldset></section>;
}
