import Office from './monthly/Office';
import Logbook,{monthLabel} from './monthly/Logbook';
import './monthly/monthly.css';
import {sheetProgress,monthlyDraft} from "../monthlySheet";
import {MonthlySignatureButton, SignedMonthlyDocuments} from "./MonthlySignature";
import React, {useEffect,useRef,useState} from 'react';
import {supabase} from '../supabase';
import { items } from '../monthlyAssessment';
import { MonthlySignedSummary, MonthlySheetFields, MonthlyDocumentFields, MonthlyDecisionFields } from './MonthlySheetFields';

import ResidentMonthlyResults from "./ResidentMonthlyResults";
import { ActionDialog, useDraftGuard } from "./ActionDialog";

const stages={collect:'เปิดรับใบคะแนน',review:'ทบทวนผลของหน่วย',sign:'รอเซ็นชื่อ',notified:'แจ้งฝ่ายการศึกษาแล้ว',published:'ประกาศแล้ว'};
function Sheet({r, run, evaluator, busy, serverError, mark, active, focus}) {
 const [sheet,setSheet]=useState(()=>monthlyDraft(r.mine));
 const [reviewing,setReviewing]=useState(false);
 const [start,begin]=useState(0);
 const original = useRef(sheet);
 function change(next) {
   setSheet(next);
   mark(r.id, JSON.stringify(next) !== JSON.stringify(original.current));
 }
 const progress=sheetProgress(sheet);
 const completed=progress.filter(x=>x.done).length;
 function open(index){
   begin(index);setReviewing(false);focus(r.id);
 }
 return <>
 {!active&&<div className="mv-card">
   <div className="mv-progress">{progress.map((p,i)=><span key={i} className={p.done?'complete':''}/>)}</div>
   <small>ครบ {completed} จาก 6 หมวด</small>
   <button className="primary-button mv-wide" onClick={()=>open(Math.max(0,progress.findIndex(p=>!p.done)))}>{r.mine?'ดูและแก้ไขใบที่เซ็นชื่อ':sheet.scores.some(Boolean)||sheet.logs.some(Boolean)?'ประเมินต่อ':'เริ่มประเมิน'}</button>
   <button className="mv-wide" onClick={()=>open(4)}>ไปหมวด 5 · Logbook</button>
 </div>}
 {active&&<div>
    {reviewing ? <><h4>ตรวจทานก่อนเซ็นชื่อ</h4><MonthlySignedSummary sheet={sheet}/>
     <MonthlySignatureButton round={r} kind="sign" busy={busy} serverError={serverError} submit={async signature => {
       const ok = await run(r.id,'sign',{...sheet, signature}); if (ok) {
         original.current = sheet;
         mark(r.id, false);
         setReviewing(false);focus(null);
       } return ok;
     }}/>
     <button type="button" onClick={()=>setReviewing(false)}>กลับไปแก้ไข</button></> :
     <MonthlySheetFields key={String(active)+start} initial={start} book={<Logbook round={r} values={sheet.logs} update={logs=>change({...sheet,logs})}/>} sheet={sheet} onChange={change} evaluator={evaluator} onComplete={()=>setReviewing(true)}/>}
 </div>}</>;
}
function Review({r,run}) {
 const [d,set]=useState({logs:r.facts?.logs??['','']});
 return <form onSubmit={e=>{e.preventDefault();run(r.id,'review',d)}}>
   <MonthlyDocumentFields values={d.logs} update={logs=>set(p=>({...p,logs}))}/>
   <MonthlyDecisionFields value={d} update={set}/>
   <button>ยืนยันมติเพื่อเซ็นชื่อ</button></form>;
}
export default function MonthlyEvaluation({selectedMonth, onMonthChange, role, evaluator, userId, exitState, noticeId, onReadNotice, onChangePeriod}) {
 const [selected,choose]=useState(null);
 const container=useRef();
 function focus(id){choose(id);requestAnimationFrame(()=>container.current?.scrollIntoView({block:'start'}))}
 const personal=role==='resident';
 const [data,setData]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[version,refresh]=useState(0);
 const [noticeRound, setNoticeRound] = useState(null);
 // One staff member can edit several rounds before signing any of them.
 // In memory only. The parent remounts for each signed-in user.
 const [comments,setComments] = useState({});
 const sending = useRef(false);
 const attempts = useRef(new Map());
 function editComment(r,text) {
   setComments(prev => {
     const next = {...prev};
     if (text.trim()) next[r.id] = {text,rev:r.rev};
     else delete next[r.id];
     return next;
   });
 }
 async function sendComment(r) {
   const draft = comments[r.id];
   if (!draft?.text.trim() || draft.rev !== r.rev || busy || sending.current) return;
   sending.current = true;
   try {
     // Keep the same key after an uncertain response, even if spacing changed.
     const message = draft.text.trim();
     const last = attempts.current.get(r.id);
     const attempt = last?.rev === r.rev && last?.message === message ? last.attempt : crypto.randomUUID();
     attempts.current.set(r.id,{rev:r.rev,message,attempt});
     const ok = await run(r.id,'discuss',{message,attempt});
     if (!ok) return;
     attempts.current.delete(r.id);
     setComments(prev => {
       if (prev[r.id] !== draft) return prev;
       const next = {...prev};
       delete next[r.id];
       return next;
     });
   } finally { sending.current = false; }
 }
 const [dirtyRounds, setDirtyRounds] = useState(() => new Set());
 function mark(id, dirty) {
   setDirtyRounds(prev => {
     if (prev.has(id) === dirty) return prev;
     const next = new Set(prev);
     if (dirty) next.add(id); else next.delete(id);
     return next;
   });
 }
 useDraftGuard(role==="staff"?exitState:null, "monthly", role === "staff" && (dirtyRounds.size > 0 || Object.keys(comments).length > 0), role === "staff" && busy);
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
   if (comments[id] && ['reopen','notify'].includes(action)) {
     setError("กรุณาส่งหรือลบความเห็นที่ค้างอยู่ในหัวข้อหารือภายในหน่วยก่อน");
     return false;
   }
   if (action === 'close' && dirtyRounds.has(id)) {
     setError("กรุณาเซ็นชื่อในใบที่แก้ไขก่อนปิดรับคะแนน");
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
 const rounds=role==='admin'&&selectedMonth?data?.rounds?.filter(r=>r.month?.slice(0,7)===selectedMonth):data?.rounds;
 const visibleSelection=rounds?.some(r=>r.id===selected)?selected:null;
 const target=publication && rounds?.find(r=>r.id===publication.id && r.rev===publication.rev && r.stage==='notified' && r.coordinator);
 async function publish() {
   if (!target || busy) return;
   const ok=await run(target.id,'publish');
   if (ok) {
     setData(previous=>({...previous,rounds:previous.rounds.map(r=>r.id===target.id?{...r,stage:'published'}:r)}));
     setPublication(null);
   }
 }
 return <section ref={container} className="ms-card rc-monthly mv-root"><h2>ประเมินรายเดือน</h2>{error&&<p role="alert">{error}</p>}
 <fieldset disabled={busy} style={{border:0,padding:0,minWidth:0}}>{role==='admin'&&<Office selectedMonth={selectedMonth} onMonthChange={onMonthChange} exitState={exitState} userId={userId}/>}
 {visibleSelection&&<button onClick={()=>focus(null)}>‹ กลับรายชื่อ</button>}
 {role==='staff'&&!visibleSelection&&rounds&&<p>รอฉันประเมิน {rounds.filter(r=>r.stage==='collect'&&!r.mine).length} คน · รอเซ็นรับรอง {rounds.filter(r=>r.stage==='sign'&&!r.mine&&!r.my_accept).length} คน</p>}
 {!data&&!error&&<p>กำลังโหลด</p>}{role!=='admin'&&rounds?.length===0&&<p>ยังไม่มีรอบสำหรับคุณ</p>}
 {rounds?.map(r=><article hidden={!!visibleSelection&&visibleSelection!==r.id} key={r.id}><div className={selected===r.id?"mv-person":undefined}><h3>{r.name}</h3><small>{r.unit} · {monthLabel(r.month)}</small></div>
 <p>{stages[r.stage]} · เซ็นชื่อ {r.signed+r.accepted}/{r.required}</p>
 {dirtyRounds.has(r.id) && <p className="rc-unsaved" role="status">ยังไม่ได้เซ็นชื่อ · คะแนนที่แก้ไขยังไม่บันทึก</p>}
 {r.stage==='collect'&&role==='staff'&&<Sheet focus={focus} active={selected===r.id} mark={mark} key={r.rev} r={r} run={run} evaluator={evaluator} busy={busy} serverError={error}/>}
 {(r.mine || r.my_accept) && <SignedMonthlyDocuments round={r} evaluator={evaluator} version={version}/>}
 {r.stage==='collect'&&r.coordinator&&r.signed>0&&<button onClick={()=>run(r.id,'close')}>ปิดรับใบและดูผลเฉลี่ย</button>}
 {r.means&&<details><summary>คะแนนเฉลี่ยรายข้อ</summary>{items.map((label,i)=><p key={label}>{label} · {Number(r.means[i]).toFixed(2)}/5</p>)}{r.facts.one&&<p>มีข้อที่ได้รับ 1 คะแนน ให้หน่วยหารือก่อนลงมติ</p>}</details>}
 {role==='staff'&&['review','sign'].includes(r.stage)&&<details>
   <summary>หารือภายในหน่วย{comments[r.id] && ' · ยังไม่ได้ส่ง'}</summary>
   {r.messages?.map(m=><p key={m.id}><b>{m.name}</b> {m.message}</p>)}
   {(!comments[r.id] || comments[r.id].rev===r.rev) &&
     <form onSubmit={e=>{e.preventDefault();void sendComment(r)}}>
       <label>ความเห็นสำหรับหน่วย<textarea name="message" required maxLength={4000}
         value={comments[r.id]?.text ?? ''} onChange={e=>editComment(r,e.target.value)}/></label>
       <button disabled={busy || !comments[r.id]?.text.trim()}>ส่งความเห็น</button>
     </form>}
 </details>}
 {comments[r.id] && (comments[r.id].rev!==r.rev || !['review','sign'].includes(r.stage)) &&
   <div role="alert">รอบประเมินเปลี่ยนแล้ว คัดลอกความเห็นเดิมไว้ก่อนลบร่าง
     <textarea aria-label="ความเห็นเดิม" readOnly value={comments[r.id].text}/>
     <button type="button" onClick={()=>editComment(r,'')}>ลบร่างเดิม</button>
   </div>}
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
