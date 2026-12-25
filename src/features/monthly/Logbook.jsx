import React,{useState,useEffect} from 'react';
import {supabase} from '../../supabase';
import {CaseModal} from '../CaseParts';
import {MonthlyDocumentFields} from '../MonthlySheetFields';

export function monthLabel(date){
 return new Date(date).toLocaleDateString('th-TH',{month:'long',year:'numeric',timeZone:'UTC'});
}

function Report({round,close,values,update}){
 const [report,set]=useState(null),[error,fail]=useState(false),[attempt,retry]=useState(0);
 const [role,filter]=useState(''),[query,search]=useState('');
 useEffect(()=>{
   let live=true;
   async function read(){
     try{
       const {data,error}=await supabase.rpc('rcst_open_logbook',{p_round:round.id,p_revision:round.rev});
       if(error||typeof data?.available!=='boolean'||(data.available&&(!Array.isArray(data.ops)||data.found!==data.ops.length))) throw Error();
       if(live)set(data);
     }catch{if(live)fail(true)}
   }
   read();return ()=>{live=false};
 },[round.id,round.rev,attempt]);
 const rows=report?.ops?.filter(o=>(!role||o.role_label?.trim().toLowerCase()===role)
   &&(o.procedure_name||'').toLowerCase().includes(query.trim().toLowerCase()))||[];
 return <CaseModal title="Logbook · RCST" className="mv-log" onClose={close}>
 <div className="mv-log-grid"><div><b>{round.name} · {round.unit}</b><p>{monthLabel(round.month)}</p>
 {error?<p role="alert">เปิดรายงานไม่ได้ กรุณาตรวจสิทธิ์และสถานะรอบ <button type="button" onClick={()=>{fail(false);retry(attempt+1)}}>ลองอีกครั้ง</button></p>
 :!report?<p role="status">กำลังเปิดรายงาน…</p>:!report.available?<p>ยังไม่มีรายงานเดือนนี้ กรุณาติดต่อฝ่ายการศึกษา</p>:<>
 {report.changed&&<p role="status">มีข้อมูลใหม่ หน้านี้แสดงชุดเดิมที่ใช้ประเมินรอบนี้</p>}
 <small>ชุดข้อมูล {report.tag}</small>
 <div className="mv-count">{[['','ทั้งหมด',report.found],['surgeon','Surgeon',report.surgeon],['assistant','Assistant',report.assistant]].map(([v,t,n])=>
 <button key={v} type="button" aria-pressed={v===role} onClick={()=>filter(v)}>{t}<strong>{n}</strong></button>)}</div>
 <input type="search" aria-label="ค้นหาหัตถการ" placeholder="ค้นหาหัตถการ" value={query} onChange={e=>search(e.target.value)}/>
 <div className="mv-cases">{!report.found?<p>รายงานนี้บันทึก 0 เคส</p>:!rows.length?<p>ไม่พบเคสที่ตรงกับตัวกรอง</p>:rows.map(o=>
 <details key={o.seq}><summary>{new Date(o.operated_on).toLocaleDateString('th-TH',{timeZone:'UTC'})} · {o.role_label||'—'}<br/><b>{o.procedure_name||'ไม่ระบุหัตถการ'}</b></summary>
 {Object.entries({Diagnosis:o.diagnosis,อาจารย์:o.teacher,Outcome:o.outcome,Pathology:o.pathology}).map(([k,v])=><p key={k}>{k} · {v||'—'}</p>)}</details>)}</div>
 </>}
 <button type="button" className="primary-button mv-wide" onClick={close}>กลับไปประเมินหมวด 5</button></div>
 {report?.available&&<aside className="msheet mv-score"><h3>หมวด 5 · Logbook และ operative note</h3>
 <MonthlyDocumentFields values={values} update={update}/><small>ตรวจ operative note แยกต่างหาก</small></aside>}</div></CaseModal>
}
export default function Logbook({round,values,update}){
 const [show,toggle]=useState(false);
 return <div className="mv-source">
 <div className="mv-line"><b>{monthLabel(round.month)}</b><button className="primary-button" type="button" onClick={()=>toggle(true)}>ดู Logbook</button></div>
 <small>ใช้ประกอบการประเมิน · ตรวจ operative note แยกต่างหาก</small>
 {show&&<Report key={round.id+':'+round.rev} round={round} values={values} update={update} close={()=>toggle(false)}/>}
 </div>
}
