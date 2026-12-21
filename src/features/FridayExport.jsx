import React, { useEffect, useRef, useState } from "react";
import { hnPilotWebExport, loadConferenceSession } from "../residentCasesApi";
import { caseHnPilotEnabled, pinnedKeyId } from "./CaseHnPilot";
import { buildAgenda, includedRows } from "../conferenceAgenda";
import { fridayCommand } from "../fridayDiscussion";
import { agendaDigest, orderedEntries, exportProblem, attachAgenda } from "../fridayExport";
import { supabase } from "../supabase";
import { fetchAllRows } from "../supabasePaging";

async function latest(day, range) {
  const [saved, info] = await Promise.all([loadConferenceSession(day), fridayCommand(day, null)]);
  const from = saved?.range_from || range.from, to = saved?.range_to || range.to;
  const added = saved?.added_case_ids || [];
  const query = () => supabase.from("resident_admission_cases")
    .select("id,case_code,admit_date").is("deleted_at", null);
  const {data, error} = await fetchAllRows(() => query().gte("admit_date",from).lte("admit_date",to)
    .order("admit_date").order("case_code"));
  if (error) throw error;
  const byId = new Map(data.map(r => [r.id,r]));
  for (let i=0; i<added.length; i+=100) {
    const extra = await query().in("id",added.slice(i,i+100));
    if (extra.error) throw extra.error;
    for (const r of extra.data) byId.set(r.id,r);
  }
  const rows = includedRows(buildAgenda({cases:[...byId.values()], from, to, added,
    excluded:saved?.excluded_case_ids || [], order:saved?.case_order || []}));
  if (!info || !Object.hasOwn(info, "round")) throw new Error("Invalid room response");
  const problem = exportProblem(rows,info.round);
  return {problem, digest:await agendaDigest(day, orderedEntries(rows)), count:rows.length};
}

export default function FridayExport({user,day,range,rows,filtered,onReload}) {
  const [allowed,setAllowed] = useState(false);
  const [state,setState] = useState({});
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const [refresh,setRefresh] = useState(0);
  const storage = "rc-friday-export:"+user.id+":"+day;
  const [previous,setPrevious] = useState(() => {
    try { return sessionStorage.getItem(storage); } catch { return null; }
  });
  const trigger = useRef(null);
  const generation = useRef(0);
  useEffect(() => {
    let live=true;
    if (caseHnPilotEnabled) hnPilotWebExport("status").then(result=>{
      if(live) setAllowed(result?.allowed === true);
    }).catch(()=>{});
    return ()=>{ live=false; };
  },[]);
  useEffect(() => {
    const token=++generation.current;
    setState({}); setError(""); setBusy(false);
    if(!allowed || !rows || filtered) return;
    let checking=false;
    async function check(download=false) {
      if(checking || token!==generation.current) return;
      checking=true; setBusy(true);
      setError("");
      try {
        const expected=await agendaDigest(day,orderedEntries(rows));
        const verify=async()=>{
          const snapshot=await latest(day,range);
          if(token!==generation.current) return false;
          const changed=snapshot.digest!==expected;
          setState({...snapshot,changed,checked:new Date().toLocaleTimeString("th-TH",{timeZone:"Asia/Bangkok"})});
          return !changed && !snapshot.problem;
        };
        if(!await verify() || !download || token!==generation.current) return;
        const batch=await hnPilotWebExport("download",{p_case_ids:rows.map(r=>r.id)});
        const file=await attachAgenda(batch,pinnedKeyId,day,rows);
        if(!await verify() || token!==generation.current) return;
        const url=URL.createObjectURL(new Blob([JSON.stringify(file)],{type:"application/json"}));
        const link=document.createElement("a");
        link.href=url; link.download="RC-Friday-"+day+"-"+file.agenda.exportedAt.replace(/[^0-9]/g,"").slice(8,17)+".json";
        link.click(); setTimeout(()=>URL.revokeObjectURL(url),10000);
        setPrevious(expected);
        try { sessionStorage.setItem(storage,expected); } catch { /* tab-only fallback */ }
      } catch {
        if(token!==generation.current) return;
        setState({});
        if(download) setError("ไม่ได้สร้างไฟล์ โปรดตรวจสิทธิ์และ HN ของทุกเคส แล้วลองอีกครั้ง");
        else setState({problem:"ตรวจวาระไม่ได้ กรุณาตรวจการเชื่อมต่อแล้วลองใหม่"});
      } finally {
        checking=false;
        if(token===generation.current) setBusy(false);
      }
    }
    trigger.current=check;
    const poll=()=>{ if(!document.hidden) check(); };
    check();
    const timer=setInterval(poll,30000);
    window.addEventListener("focus",poll);
    document.addEventListener("visibilitychange",poll);
    return ()=>{
      generation.current++; clearInterval(timer);
      window.removeEventListener("focus",poll);
      document.removeEventListener("visibilitychange",poll);
    };
  },[allowed,day,range,rows,filtered,refresh,storage]);
  if(!allowed || !rows) return null;
  const stale=previous && state.digest && previous!==state.digest;
  const warning=filtered ? "ล้างตัวกรองก่อนส่งออกทั้งวาระ" :
    state.changed ? "วาระเปลี่ยนแล้ว ("+state.count+" เคส) โหลดรายการใหม่ก่อนส่งออก" :
    state.problem || error || (stale ? "วาระเปลี่ยนหลังส่งออก กรุณาดาวน์โหลดใหม่" : "");
  return <div className="friday-export" data-warn={Boolean(warning)}>
    <div><strong>ไฟล์สำหรับ Moderator · {rows.length} เคส</strong>
      <div role="status">{warning || (state.digest ?
        (previous===state.digest ? "ส่งออกแล้วในแท็บนี้ · " : "")+"รหัสวาระ "+state.digest.slice(0,8).toUpperCase()+" · ตรวจเมื่อ "+state.checked
        : "กำลังตรวจวาระ…")}</div>
      <small>ตรวจวาระทุก 30 วินาทีในแท็บนี้ · ใช้ Local 1.1</small>
    </div>
    {state.changed ? <button type="button" className="secondary-button" onClick={onReload}>โหลดรายการใหม่</button> :
      !state.digest && (error || state.problem) ? <button type="button" className="secondary-button" onClick={()=>setRefresh(n=>n+1)}>ตรวจอีกครั้ง</button> :
      <button type="button" className="primary-button" disabled={busy || filtered || !state.digest || !!state.problem}
        onClick={()=>trigger.current?.(true)}>ดาวน์โหลดไฟล์สำหรับ Moderator</button>}
  </div>;
}
