import React, {useEffect,useState} from "react";
import {monthlyPushConfigured,deviceSupport,inspectPushDevice,enablePushDevice,disablePushDevice,requestMonthlyPermission,deviceTopics} from "../monthlyWebPush";
import {pushOptions,savedPushChoices,rememberPushChoices,orderedTopics} from "../pushTopics";
import "./supportMailbox.css";

const native = {
  configured:monthlyPushConfigured,support:deviceSupport,inspect:inspectPushDevice,
  enable:enablePushDevice,disable:disablePushDevice,permission:requestMonthlyPermission,topics:deviceTopics,
};
export default function MonthlyPushSettings({user,device=native}) {
  const [enabled,setEnabled]=useState(false), [busy,setBusy]=useState(true), [note,setNote]=useState("");
  const [choices,setChoices]=useState(()=>savedPushChoices(user)), [saved,setSaved]=useState([]);
  const availability=device.configured?device.support():"off";
  useEffect(()=>{
    if(availability!=="supported")return;
    let live=true;
    setBusy(true);
    async function load() {
      const on=await device.inspect(user);
      const values=on?orderedTopics(user.role,await device.topics(user)):savedPushChoices(user);
      if(live){setChoices(values);setSaved(values);setEnabled(on);}
    }
    load().catch(()=>{if(live)setNote("ตรวจการตั้งค่าเครื่องไม่สำเร็จ");})
      .finally(()=>{if(live)setBusy(false);});
    return ()=>{live=false;};
  },[availability,device,user.id,user.role]);
  if(availability==="off")return null;
  const dirty=choices.join()!==saved.join();
  const empty=choices.length===0;
  function choose(key,checked) {
    const next=orderedTopics(user.role,checked?[...choices,key]:choices.filter(item=>item!==key));
    setChoices(next);setNote("");
    if(!enabled)rememberPushChoices(user,next);
  }
  async function toggle() {
    if(busy || (!enabled && empty))return;
    setBusy(true);setNote("");
    try {
      if(enabled){
        await device.disable(user);setEnabled(false);rememberPushChoices(user,choices);
        setNote("ปิดการแจ้งเตือนบนเครื่องนี้แล้ว");
      } else {
        const permission=await device.permission();
        if(permission!=="granted"){
          setNote("ยังใช้กระดิ่งในเว็บได้ หากต้องการเปิดภายหลัง ให้ตรวจสิทธิ์แจ้งเตือนในการตั้งค่าเครื่อง");return;
        }
        await device.enable(user,choices);setEnabled(true);setSaved(choices);rememberPushChoices(user,choices);
        setNote("เปิดรับตามประเภทที่เลือกแล้ว");
      }
    } catch {setNote("บันทึกไม่สำเร็จ กรุณาตรวจการเชื่อมต่อแล้วลองอีกครั้ง");}
    finally {setBusy(false);}
  }
  async function save() {
    if(busy || empty || !enabled || !dirty)return;
    setBusy(true);setNote("");
    try {
      const next=orderedTopics(user.role,await device.topics(user,choices));
      setChoices(next);setSaved(next);rememberPushChoices(user,next);setNote("บันทึกประเภทการแจ้งเตือนแล้ว");
    } catch {setNote("บันทึกไม่สำเร็จ กรุณาลองอีกครั้ง");}
    finally {setBusy(false);}
  }
  return <section className="resident-panel month-push">
    <div className="push-master">
      <h2>Push บนเครื่องนี้</h2>
      {availability==="supported" && <button type="button" className="push-toggle"
        aria-label={enabled?"ปิดการแจ้งเตือนบนเครื่องนี้":"เปิดการแจ้งเตือนบนเครื่องนี้"}
        aria-pressed={enabled} disabled={busy || (!enabled && empty)} onClick={toggle}>
        {enabled?"เปิด":"ปิด"}<span aria-hidden="true" />
      </button>}
    </div>
    {availability==="supported"?<>
      <fieldset className="push-choices" disabled={busy}><legend>เลือกเรื่องที่ต้องการรับ</legend>
        {pushOptions(user.role).map(({key,label})=><label key={key}><input type="checkbox" checked={choices.includes(key)} onChange={e=>choose(key,e.target.checked)}/><span>{label}</span></label>)}
      </fieldset>
      {empty && !busy && <p role="status">{enabled ? "เลือกอย่างน้อยหนึ่งเรื่อง หรือปิด Push บนเครื่องนี้ที่สวิตช์ด้านบน" : "เลือกอย่างน้อยหนึ่งเรื่องเพื่อเปิด Push"}</p>}
      {enabled && dirty && !empty && <button type="button" className="primary-button" onClick={save} disabled={busy}>บันทึกประเภทที่เลือก</button>}
    </>:<p>{availability==="install"?"บน iPhone ให้เพิ่มเว็บไปยังหน้าจอโฮม แล้วเปิดจากไอคอนเพื่อตั้งค่า":"เบราว์เซอร์นี้ใช้การแจ้งเตือนในเว็บได้"}</p>}
    {note && <p role="status">{note}</p>}
  </section>;
}
