import { supabase } from "./supabase";

export const fridaySteps = [
  {name:"นำเสนอ", mic:"ทีมเสนอเคส", prompt:"เล่าเคสถึงจุดที่ต้องตัดสินใจ", next:"ส่งไมค์ให้ทีมอภิปราย"},
  {name:"อภิปราย", mic:"ทีมอภิปราย", prompt:"จากข้อมูลตอนนี้ ทีมจะทำอะไรต่อ เพราะอะไร?", next:"เปิดแผนที่ทำจริง"},
  {name:"แผนที่ทำจริง", mic:"ชีฟ / ทีมเจ้าของเคส", next:"ส่งไมค์ให้อาจารย์สรุป"},
  {name:"สรุป", mic:"อาจารย์ผู้สรุป", prompt:"ฝากประเด็นที่ทีมจะนำไปใช้กับเคสถัดไป", next:"จบเคสและกลับตาราง"},
];
export const fridayGroups = [
  {id:"presenter",name:"ผู้นำเสนอเคส",role:"resident"},
  {id:"discussion",name:"ทีมอภิปราย",role:"resident"},
  {id:"faculty",name:"อาจารย์ที่ร่วมอภิปราย",role:"staff"},
];
const messages = {
  FRIDAY_ACCESS:"บัญชีนี้เปิดรอบประชุมไม่ได้", FRIDAY_DATE:"วันที่ไม่ตรงกับรอบประชุมวันศุกร์",
  FRIDAY_MISSING:"ไม่พบรอบประชุมที่เลือก", FRIDAY_MODERATOR:"เฉพาะ Moderator ที่ได้รับมอบหมายจึงจะคุมรอบนี้ได้",
  FRIDAY_STALE:"อีกหน้าจอเปลี่ยนขั้นแล้ว กรุณาดูสถานะล่าสุด", FRIDAY_ROSTER:"กรุณาเลือกผู้มีสิทธิ์ตามบทบาท",
  FRIDAY_CASE:"รายการเคสเปลี่ยนแล้ว กรุณาเปิดวาระล่าสุดอีกครั้ง", FRIDAY_IMAGE:"ไม่พบภาพที่เลือกในเคสนี้",
  FRIDAY_ACTION:"บันทึกรายการนี้ไม่ได้",
};
export function fridayError(e) {
  return messages[e?.message] || "โหลดข้อมูลรอบประชุมไม่สำเร็จ กรุณาลองอีกครั้ง";
}
export async function fridayCommand(day, id, action="read", data={}) {
  const {data:result,error} = await supabase.rpc("rc_friday_discussion",{p_day:day,p_round:id || null,p_action:action,p_data:data});
  if(error) throw error;
  return result;
}
export async function fridayTableCases(ids) {
  const rows=[];
  for(let i=0;i<ids.length;i+=100) {
    const {data,error}=await supabase.from("resident_admission_cases").select("id,case_code,diagnosis,age_years,sex,admit_date")
      .in("id",ids.slice(i,i+100)).is("deleted_at",null);
    if(error) throw error;
    rows.push(...data);
  }
  return rows;
}
export async function fridayPlan(caseId) {
  const {data,error}=await supabase.from("resident_admission_cases")
    .select("id,treatment_type,operation,management,resident_case_media(id,deleted_at)").eq("id",caseId).is("deleted_at",null).maybeSingle();
  if(error) throw error;
  if(!data) throw Error("FRIDAY_CASE");
  return {...data,mediaCount:data.resident_case_media.filter(m=>!m.deleted_at).length};
}
export async function fridayImage(caseId,id) {
  const {data,error}=await supabase.from("resident_case_media").select("id,storage_path,caption,rotation_deg")
    .eq("case_id",caseId).eq("id",id).is("deleted_at",null).maybeSingle();
  if(error) throw error;
  if(!data) throw Error("FRIDAY_IMAGE");
  const {data:signed,error:signError}=await supabase.storage.from("resident-case-media").createSignedUrl(data.storage_path,600);
  if(signError) throw signError;
  return {...data,url:signed.signedUrl};
}
export function fridayScreenUrl(day,id) {
  const link=new URL("/",window.location.origin);
  link.searchParams.set("fridayDate",day);
  link.searchParams.set("fridayRoom",id);
  return link.href;
}
