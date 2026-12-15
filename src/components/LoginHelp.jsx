import React, { useRef, useState } from "react";
import { createPortal } from "react-dom";
import "./loginHelp.css";

function DeviceSteps() {
  const [android, setAndroid] = useState(() => /Android/i.test(navigator.userAgent));
  const clean = location.pathname === "/" && !location.search && !location.hash;
  return <>
    <p>เพิ่มทางลัดได้ก่อนมีบัญชี โดยไม่ต้องเปิดการแจ้งเตือน</p>
    {!clean && <p className="lh-important">หน้านี้มีลิงก์เฉพาะ ให้เปิด <a href="/" target="_blank" rel="noopener noreferrer">หน้าแรก RC ในแท็บใหม่</a> แล้วเพิ่มไอคอนจากหน้าแรกเท่านั้น</p>}
    <div className="lh-switch" role="group" aria-label="เลือกอุปกรณ์">
      <button type="button" aria-pressed={!android} onClick={() => setAndroid(false)}>iPhone / iPad</button>
      <button type="button" aria-pressed={android} onClick={() => setAndroid(true)}>Android</button>
    </div>
    <ol aria-live="polite">
      <li>เปิดหน้าแรก RC บนมือถือด้วย <b>{android ? "Chrome" : "Safari"}</b></li>
      {android ? <>
        <li>แตะ <b>⋮</b> แล้วเลือก <b>เพิ่มลงในหน้าจอหลัก</b></li>
        <li>เลือก <b>ติดตั้ง</b> หรือ <b>สร้างทางลัด</b> ตามเมนูที่ปรากฏ แล้วยืนยัน</li>
      </> : <>
        <li>แตะ <b>แชร์</b> หากไม่พบ ให้เปิดเมนู <b>เพิ่มเติม</b> ก่อน</li>
        <li>เลือก <b>เพิ่มไปยังหน้าจอโฮม</b> เปิด “เปิดเป็นเว็บแอป” หากมี แล้วแตะ <b>เพิ่ม</b></li>
      </>}
    </ol>
    <p className="lh-tip">แตะไอคอน RC บนหน้าจอโฮมเพื่อกลับมาใช้งาน หากเปิดจาก LINE ให้เปิดใน {android ? "Chrome" : "Safari"} ก่อน</p>
  </>;
}

export default function LoginHelp({ account = false }) {
  const dialog = useRef(null);
  const [open, setOpen] = useState(false);
  const id = account ? "lh-account" : "lh-home";
  const title = account ? "ไม่ได้รับอีเมลเชิญหรือเข้าไม่ได้" : "เพิ่ม RC ไว้ที่หน้าจอโฮม";
  return <>
    <button type="button" className={account ? "lh-account" : "lh-home"} aria-haspopup="dialog"
      onClick={() => { setOpen(true); dialog.current.showModal(); }}>
      {!account && <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5"/><path d="M7 12h10M12 7v10"/></svg>}
      {title}
    </button>
    {createPortal(<dialog ref={dialog} aria-labelledby={id} className="lh-dialog" onClose={() => setOpen(false)}>
      <header><img src="/rc-relay-v1-192.png" width="40" height="40" alt="" />
        <h2 id={id}>{account ? "ช่วยเหลือการเข้าใช้" : title}</h2>
        <button type="button" aria-label="ปิดคำแนะนำ" onClick={() => dialog.current.close()}>×</button>
      </header>
      {open && (account ? <>
        <p>ตรวจกล่องจดหมายและอีเมลขยะของอีเมลที่แจ้งภาควิชาไว้</p>
        <ul>
          <li><b>ได้รับคำเชิญ</b> เปิดลิงก์จากอีเมลล่าสุด แล้วยืนยันและตั้งรหัสผ่าน ลิงก์ที่ส่งซ้ำอาจใช้ชื่อ “ตั้งรหัสผ่าน”</li>
          <li><b>เคยเข้าใช้แล้ว</b> เลือกบทบาทให้ตรงกับบัญชี หากจำรหัสไม่ได้ ให้กด “ลืมรหัสผ่าน” ที่หน้าเข้าสู่ระบบ</li>
          <li><b>ยังไม่มีบัญชี ไม่พบอีเมล หรือเปิดลิงก์ไม่ได้</b> ติดต่อเจ้าหน้าที่ฝ่ายการศึกษา ภาควิชาศัลยศาสตร์ เพื่อให้ผู้ดูแล RC ตรวจสอบ</li>
        </ul>
        <p className="lh-tip">แจ้งชื่อและอีเมลแก่เจ้าหน้าที่โดยตรง เก็บรหัสผ่านและลิงก์ในอีเมลไว้กับตัว</p>
      </> : <DeviceSteps />)}
    </dialog>, document.body)}
  </>;
}
