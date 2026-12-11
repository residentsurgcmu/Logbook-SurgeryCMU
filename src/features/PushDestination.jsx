import React, {useEffect,useRef,useState} from "react";
import {openPushTarget} from "../monthlyWebPush";

export default function PushDestination({job,userId,onResolve}) {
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
  return <section className="resident-panel"><h2>การแจ้งเตือน</h2><p role="status">{message}</p>
    {message==="เปิดรายการไม่สำเร็จ" && <button className="text-button" onClick={()=>setRetry(n=>n+1)}>ลองอีกครั้ง</button>}</section>;
}
