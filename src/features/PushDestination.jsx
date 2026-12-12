import React, {useEffect,useRef,useState} from "react";
import {openPushTarget} from "../monthlyWebPush";

export default function PushDestination({job,userId,onResolve,onOpenInbox}) {
  const [message,setMessage]=useState("กำลังเปิดรายการ…"), [retry,setRetry]=useState(0);
  const resolve=useRef(onResolve);
  resolve.current=onResolve;
  useEffect(()=>{
    let current=true;
    setMessage("กำลังเปิดรายการ…");
    openPushTarget(job).then(target=>{
      if(current && (!target || !resolve.current(target)))setMessage("ไม่พบรายการที่เปิดได้");
    }).catch(()=>{if(current)setMessage("เปิดรายการไม่สำเร็จ");});
    return ()=>{current=false;};
  },[job,userId,retry]);
  return <section className="resident-panel push-destination">
    <h2 role="status">{message}</h2>
    {message==="ไม่พบรายการที่เปิดได้" && <p>รายการนี้อาจปิดแล้ว หรือบัญชีนี้ไม่มีสิทธิ์เปิดดู</p>}
    {message!=="กำลังเปิดรายการ…" && <div className="button-row">
      {message==="เปิดรายการไม่สำเร็จ" && <button className="secondary-button" onClick={()=>setRetry(n=>n+1)}>ลองอีกครั้ง</button>}
      <button className="primary-button" onClick={onOpenInbox}>เปิดกล่องแจ้งเตือน</button>
    </div>}
  </section>;
}
