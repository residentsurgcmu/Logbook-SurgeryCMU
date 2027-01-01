import { supabase } from "./supabase";
import { loadConferenceSession } from "./residentCasesApi";
import { conferenceWeek, conferenceWindow } from "./residentCases";
import { buildAgenda, includedRows } from "./conferenceAgenda";
import { fridayCommand } from "./fridayDiscussion";
import { fetchAllRows } from "./supabasePaging";
import { bangkokIsoDate } from "./roundSchedule";

export function fridayNoteDay(session, checked, user) {
  if (!session || !["resident","staff"].includes(user?.role)) return null;
  const name = session.conference_name?.trim() || "MM & Grand Round";
  if (!/^(MM & Grand Round|Friday Conference|ประชุมวันศุกร์)$/i.test(name)) return null;
  const time = new Date(session.meeting_date || session.starts_at || checked || session.effective_end);
  if (!Number.isFinite(+time)) return null;
  const day = bangkokIsoDate(time);
  return conferenceWeek(day)?.end === day ? day : null;
}

const columns = "id,case_code,diagnosis,operation,admit_date";
async function byIds(ids) {
  const result = new Map();
  for (let i=0; i<ids.length; i+=100) {
    const { data,error } = await supabase.from("resident_admission_cases").select(columns)
      .in("id",ids.slice(i,i+100)).is("deleted_at",null);
    if (error) throw error;
    for (const row of data) result.set(row.id,row);
  }
  // Never renumber subsequent cases if one has been withdrawn.
  return ids.map((id,i)=>result.has(id) ? {...result.get(id),number:i+1} : null).filter(Boolean);
}

async function manualAgenda(day) {
  const session = await loadConferenceSession(day);
  const range = conferenceWindow(conferenceWeek(day).start);
  const from = session?.range_from || range.from, to = session?.range_to || range.to;
  const {data,error} = await fetchAllRows(()=>supabase.from("resident_admission_cases").select(columns)
    .is("deleted_at",null).gte("admit_date",from).lte("admit_date",to).order("id"));
  if (error) throw error;
  const added = session?.added_case_ids || [];
  const cases = [...data,...await byIds(added.filter(id=>!data.some(row=>row.id===id)))];
  return includedRows(buildAgenda({cases,from,to,added,excluded:session?.excluded_case_ids ?? [],order:session?.case_order ?? []}))
    .map((row,i)=>({...row,number:i+1}));
}

// One cache per mounted room. A local projector has no active RC case.
export function agendaReader(day) {
  let rows=[], lastKey, fetched=0;
  return async (force=false)=>{
    let room, offline=false;
    try { room=(await fridayCommand(day,null,"read"))?.round; }
    catch { offline=true; }
    const ids=room?.presenting && room.caseIds?.length ? room.caseIds : null;
    const key=ids ? ids.join(",") : "manual";
    if (force || lastKey!==key || Date.now()-fetched>60000) {
      rows=ids ? await byIds(ids) : await manualAgenda(day);
      lastKey=key;
      fetched=Date.now();
    }
    return {rows,offline,live:ids && !room.paused ? rows.find(row=>row.id===room.active) : null};
  };
}

export async function noteRpc(name,userId,day,caseId,extra={}) {
  const {data,error}=await supabase.rpc(name,{
    p_expected_author:userId,p_meeting_date:day,p_case_id:caseId,...extra,
  });
  if (error) throw error;
  if (!data) throw new Error("Missing receipt");
  return data;
}
