import {randomUUID} from "node:crypto";
export const testSubscription=(id,topics)=>({endpoint:"https://fcm.googleapis.com/fcm/send/"+id,keys:{p256dh:"X".repeat(87),auth:"Y".repeat(22)},topics});
export async function setCalendarEvent(f,opts={}) {
  const {db,people}=f;
  const {days=7,audience="selected",userIds=[people.a.id],id=randomUUID(),version=0,kind="grand_round",status="published",title="Grand Round · การสอนประจำหน่วย"}=opts;
  const {rows:[{start,finish}]}=await db.query("select now()+make_interval(days=>$1)-interval '1 minute' as start, now()+make_interval(days=>$1)+interval '1 hour' as finish",[days]);
  const payload={title,kind,status,starts_at:new Date(start).toISOString(),ends_at:new Date(finish).toISOString(),
    location:"ห้องประชุมตัวอย่าง",description:"กำหนดการสมมติ",audience_mode:audience,pgys:[],user_ids:audience==="selected"?userIds:[],exam_id:null};
  await f.scalar(people.office,"select public.save_resident_calendar_event($1,$2,$3)",[id,version,JSON.stringify(payload)]);
  return {id,payload};
}
