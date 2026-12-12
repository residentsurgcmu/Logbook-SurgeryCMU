import React, {useEffect,useId,useRef,useState} from 'react';
import {QRCodeSVG} from 'qrcode.react';
import {Btn} from './Icons.jsx';
import {hasSeat, readSeatQR, seatQR} from './live.js';

// Serialise camera sessions, including the interval while an OS prompt is open.
let closing = Promise.resolve();
function Camera({onRead,onError}) {
  const id='room-qr-'+useId().replace(/[^a-zA-Z0-9_-]/g,'');
  const callbacks=useRef();
  callbacks.current={onRead,onError};
  useEffect(()=>{
    let dead=false, scanner, found=false;
    const start=Promise.all([closing,import('html5-qrcode')]).then(([,module])=>{
      if(dead)return;
      scanner=new module.Html5Qrcode(id,false);
      return scanner.start({facingMode:'environment'},{fps:8},raw=>{
        if(dead||found)return;
        found=true;
        callbacks.current.onRead(raw);
      },()=>{});
    }).catch(()=>{if(!dead)callbacks.current.onError('เปิดกล้องไม่ได้ กรุณาเลือกที่นั่งจากผังหรือกรอกรหัสโต๊ะ');});
    return ()=>{
      dead=true;
      closing=start.then(async()=>{
        if(!scanner)return;
        try {await scanner.stop();}catch { /* camera didn't start */ }
        try {scanner.clear();}catch { /* host already removed */ }
      });
    };
  },[id]);
  return <div className="r4-camera" id={id}/>;
}

export function SeatQR({pick,focus,admin}) {
  const [camera,setCamera]=useState(false);
  const [code,setCode]=useState(''),[error,setError]=useState('');
  function fail(text){setCamera(false);setError(text);}
  function read(text){
    const key=readSeatQR(text);
    if(!key)return fail('รหัสนี้ไม่ใช่ QR ประจำโต๊ะของห้อง 64 ที่นั่ง');
    setCamera(false);setError('');pick(key);
  }
  return <>
    <strong>QR ประจำโต๊ะ</strong>
    <small>สแกนเพื่อหาตำแหน่งเท่านั้น การเช็กชื่อและยืนยันที่นั่งต้องทำแยกกัน</small>
    <Btn icon="expand" onClick={()=>{setError('');setCamera(v=>!v)}}>{camera?'ปิดกล้อง':'สแกนที่โต๊ะ'}</Btn>
    {camera&&<Camera onRead={read} onError={fail}/>}
    <div className="r4-line">
      <input placeholder="รหัสโต๊ะ เช่น L5" aria-label="รหัสโต๊ะ" value={code} maxLength={40} onChange={e=>setCode(e.target.value)}/>
      <Btn disabled={!code.trim()} onClick={()=>read(seatQR(code.trim().toUpperCase())||code.trim())}>ดูที่นั่ง</Btn>
    </div>
    {error&&<small role="alert">{error}</small>}
    {admin&&hasSeat(focus)&&<details><summary>แสดง QR สำหรับโต๊ะ {focus}</summary>
      <QRCodeSVG marginSize={4} size={176} title={'QR ประจำโต๊ะ '+focus} value={seatQR(focus)}/>
    </details>}
  </>;
}
