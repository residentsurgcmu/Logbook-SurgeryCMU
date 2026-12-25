import {monthlyDraft} from "../monthlySheet";
import {MonthlySignatureButton, SignedMonthlyDocuments} from "./MonthlySignature";
import React, {useEffect,useRef,useState} from 'react';
import {supabase} from '../supabase';
import { items } from '../monthlyAssessment';
import { MonthlySignedSummary, MonthlySheetFields, MonthlyDocumentFields, MonthlyDecisionFields } from './MonthlySheetFields';

import ResidentMonthlyResults from "./ResidentMonthlyResults";
import { ActionDialog, useDraftGuard } from "./ActionDialog";

const stages={collect:'เปิดรับใบคะแนน',review:'ทบทวนผลของหน่วย',sign:'รอลงนาม',notified:'แจ้งฝ่ายการศึกษาแล้ว',published:'ประกาศแล้ว'};
function Choice({label,options,value,onChange,required=true}) {
  return <label>{label}<select required={required} value={value??''} onChange={e=>onChange(e.target.value)}><option value="">เลือก</option>{options.map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label>;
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
function Sheet({r, run, evaluator, busy, serverError, mark}) {
 const [sheet,setSheet]=useState(()=>monthlyDraft(r.mine));
 const [reviewing,setReviewing]=useState(false);
 const original = useRef(sheet);
 function change(next) {
   setSheet(next);
   mark(r.id, JSON.stringify(next) !== JSON.stringify(original.current));
 }
 return <details><summary>{r.mine?'ดูและแก้ไขใบที่ลงนาม':'ให้คะแนนและลงนาม'}</summary>
   {reviewing ? <><h4>ตรวจทานก่อนลงนาม</h4><MonthlySignedSummary sheet={sheet}/>
     <MonthlySignatureButton round={r} kind="sign" busy={busy} serverError={serverError} submit={async signature => {
       const ok = await run(r.id,'sign',{...sheet, signature}); if (ok) {
         original.current = sheet;
         mark(r.id, false);
         setReviewing(false);
       } return ok;
     }}/>
     <button type="button" onClick={()=>setReviewing(false)}>กลับไปแก้ไข</button></> :
     <MonthlySheetFields sheet={sheet} onChange={change} evaluator={evaluator} onComplete={()=>setReviewing(true)}/>}
 </details>;
}
function Review({r,run}) {
 const [d,set]=useState({logs:r.facts?.logs??['','']});
 return <form onSubmit={e=>{e.preventDefault();run(r.id,'review',d)}}>
   <MonthlyDocumentFields values={d.logs} update={logs=>set(p=>({...p,logs}))}/>
   <MonthlyDecisionFields value={d} update={set}/>
   <button>ยืนยันมติเพื่อลงนาม</button></form>;
}
export default function MonthlyEvaluation({role, evaluator, exitState, noticeId, onReadNotice, onChangePeriod}) {
 const personal=role==='resident';
 const [data,setData]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[version,refresh]=useState(0);
 const [noticeRound, setNoticeRound] = useState(null);
 // One staff member can edit several rounds before signing any of them.
 const [dirtyRounds, setDirtyRounds] = useState(() => new Set());
 function mark(id, dirty) {
   setDirtyRounds(prev => {
     if (prev.has(id) === dirty) return prev;
     const next = new Set(prev);
     if (dirty) next.add(id); else next.delete(id);
     return next;
   });
 }
 useDraftGuard(exitState, "monthly", role === "staff" && dirtyRounds.size > 0, role === "staff" && busy);
 const [publication,setPublication]=useState(null);
 useEffect(() => {
   let live = true;
   async function load() {
     try {
       const response = noticeId
         ? await supabase.rpc('rc_monthly_notice_result', {p_notice: noticeId})
         : await supabase.rpc(personal ? 'rc_resident_monthly_results' : 'rc_monthly_workspace');
       if (response.error) throw response.error;
       if (!live) return;
       let rows = response.data;
       if (noticeId) {
         // Resolve the recipient and revision first. A missing notice must never open a different result.
         const target = response.data;
         rows = target ? [target] : [];
         if (target) {
           setNoticeRound(target.round_id);
           const history = await supabase.rpc('rc_resident_monthly_results');
           const matches = row => row.source === target.source && row.round_id === target.round_id;
           if (!history.error && history.data?.some(matches)) {
             rows = history.data.map(row => matches(row) ? target : row);
           }
         }
       }
       if (live) {
         setData(personal ? rows.map(row => ({ ...row, acknowledged: Boolean(row.acknowledged_at) })) : rows);
         setError('');
       }
     } catch (e) {
       if (live) { if (personal) setData(null); setError(e.message); }
     }
   }
   load();
   return () => { live = false; };
 }, [personal, version, noticeId]);
 const openedNotice = useRef(null);
 useEffect(() => {
   if (noticeId && data?.length && !error && openedNotice.current !== noticeId) {
     openedNotice.current = noticeId;
     void onReadNotice?.([noticeId]);
   }
 }, [data, error, noticeId, onReadNotice]);
 async function run(id, action, payload = {}) {
   if (busy) return false;
   if (action === 'close' && dirtyRounds.has(id)) {
     setError("กรุณาลงนามในใบที่แก้ไขก่อนปิดรับคะแนน");
     return false;
   }
   setBusy(true);
   setError('');
   try {
     const { error } = personal && action === 'ack' && payload.source === 'elective'
       ? await supabase.rpc('rc_elective_ack', { p_id: id })
       : await supabase.rpc('rc_monthly_record', {
       p_round: id, p_action: action, p_data: { ...payload, revision: data?.rounds?.find(r => r.id === id)?.rev },
     });
     if (error) throw error;
     if (personal && action === 'ack') {
       setData(rows => rows.map(row => row.round_id === id && row.source === payload.source ? { ...row, acknowledged: true } : row));
     } else {
       refresh(v => v + 1);
     }
     return true;
   } catch (e) { setError(e.message); return false; }
   finally { setBusy(false); }
 }
 if (noticeId && data?.length === 0) return <section className="ms-card"><h2>ผลรายเดือน</h2><p>ไม่พบรายการที่เปิดได้</p></section>;
 if (personal) return <ResidentMonthlyResults rounds={data} error={error} busy={busy} noticeRound={noticeRound} onChangePeriod={onChangePeriod}
   onRetry={()=>refresh(v=>v+1)} onAcknowledge={(id,source)=>run(id,'ack',{source})} />;
 const rounds=data?.rounds;
 const target=publication && rounds?.find(r=>r.id===publication.id && r.rev===publication.rev && r.stage==='notified' && r.coordinator);
 async function publish() {
   if (!target || busy) return;
   const ok=await run(target.id,'publish');
   if (ok) {
     setData(previous=>({...previous,rounds:previous.rounds.map(r=>r.id===target.id?{...r,stage:'published'}:r)}));
     setPublication(null);
   }
 }
 return <section className="ms-card rc-monthly"><h2>ประเมินรายเดือน</h2>{error&&<p role="alert">{error}</p>}
 <fieldset disabled={busy} style={{border:0,padding:0,minWidth:0}}>{role==='admin'&&data&&<Create people={data.people} run={run}/>}
 {!data&&!error&&<p>กำลังโหลด</p>}{rounds?.length===0&&<p>ยังไม่มีรอบสำหรับคุณ</p>}
 {rounds?.map(r=><article key={r.id}><h3>{r.month.slice(0,7)} · {r.unit} {r.name}</h3>
 <p>{stages[r.stage]} · ลงนาม {r.signed+r.accepted}/{r.required}</p>
 {dirtyRounds.has(r.id) && <p className="rc-unsaved" role="status">ยังไม่ได้ลงนาม · คะแนนที่แก้ไขยังไม่บันทึก</p>}
 {r.stage==='collect'&&role==='staff'&&<Sheet mark={mark} key={r.rev} r={r} run={run} evaluator={evaluator} busy={busy} serverError={error}/>}
 {(r.mine || r.my_accept) && <SignedMonthlyDocuments round={r} evaluator={evaluator} version={version}/>}
 {r.stage==='collect'&&r.coordinator&&r.signed>0&&<button onClick={()=>run(r.id,'close')}>ปิดรับใบและดูผลเฉลี่ย</button>}
 {r.means&&<details><summary>คะแนนเฉลี่ยรายข้อ</summary>{items.map((label,i)=><p key={label}>{label} · {Number(r.means[i]).toFixed(2)}/5</p>)}{r.facts.one&&<p>มีข้อที่ได้รับ 1 คะแนน ให้หน่วยหารือก่อนลงมติ</p>}</details>}
 {role==='staff'&&['review','sign'].includes(r.stage)&&<details><summary>หารือภายในหน่วย</summary>{r.messages?.map(m=><p key={m.id}><b>{m.name}</b> {m.message}</p>)}<form onSubmit={e=>{e.preventDefault();run(r.id,'discuss',{message:e.currentTarget.elements.message.value})}}><label>ความเห็นสำหรับหน่วย<textarea name="message" required maxLength={4000}/></label><button>ส่งความเห็น</button></form></details>}
 {r.review&&<p>{r.review.outcome} · {r.review.reason} · {r.review.logs.join(' / ')} · {r.review.feedback}</p>}
 {r.facts?.red&&<p>รอคณะกรรมการพิจารณา Red flag</p>}
 {r.stage==='review'&&r.coordinator&&!r.facts.red&&<Review key={r.rev} r={r} run={run}/>}
 {r.stage==='sign'&&!r.mine&&!r.my_accept&&role==='staff'&&<MonthlySignatureButton round={r} kind="accept" busy={busy} serverError={error} submit={signature=>run(r.id,'accept',{signature})}/>}
 {r.stage==='sign'&&r.coordinator&&r.signed+r.accepted===r.required&&<button onClick={()=>run(r.id,'notify')}>ส่งเข้ากล่องฝ่ายการศึกษา</button>}
 {r.stage==='notified'&&r.coordinator&&<div className="rc-publish">
   <button className="primary-button" aria-haspopup="dialog" disabled={!r.review?.outcome}
     onClick={()=>{setError('');setPublication({id:r.id,rev:r.rev});}}>ประกาศผลใน My Space</button>
 </div>}
 {r.coordinator&&['review','sign','notified'].includes(r.stage)&&<button onClick={()=>run(r.id,'reopen')}>เปิดรับใบอีกครั้งเป็นฉบับใหม่</button>}</article>)}</fieldset>
 {target && <ActionDialog title="ตรวจผลก่อนประกาศ" cancel="กลับไปตรวจ" confirm="ประกาศผล"
   busy={busy} pending="กำลังประกาศ…" error={error} onCancel={()=>setPublication(null)} onConfirm={publish}
   details={[["Resident", target.name],["หน่วย",target.unit],
     ["เดือน",new Date(target.month).toLocaleDateString("th-TH",{month:"long",year:"numeric",timeZone:"Asia/Bangkok"})],
     ["ผลประจำเดือน",target.review.outcome]]}>
   <p>เมื่อประกาศแล้ว Resident จะได้รับแจ้งและเปิดดูผลรอบนี้ใน My Space ได้ทันที</p>
 </ActionDialog>}</section>;
}
