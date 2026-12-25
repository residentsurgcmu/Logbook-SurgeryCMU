import React, { useId, useRef } from "react";
import student from "./student.svg?inline";
import { systemRoot } from "./systems.mjs";
import "./switcher.css";

export const systems = {
  rc: { name: "Resident Corner", description: "งานแพทย์ประจำบ้านและอาจารย์" },
  student: { name: "Logbook นศพ.", url: systemRoot(import.meta.env.VITE_STUDENT_LOGBOOK_ORIGIN), description: "บันทึกและรับรองกิจกรรมนักศึกษาแพทย์" },
};

const icons = { rc: "/rc-relay-v1.svg", student };

export function ExternalArrow() {
  return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d="M5 19 19 5M6 5h13v13" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
  </svg>;
}

export function SystemLink({ to, children, ...props }) {
  return <a {...props} href={systems[to].url} target="_blank" rel="noopener noreferrer">{children}</a>;
}

export function StudentLoginCard() {
  const app = systems.student;
  if (!app.url) return null;
  return (
    <SystemLink to="student" className="os-login-card" aria-label={`ไป ${app.name} (เปิดหน้าต่างใหม่)`}>
      <img src={student} width="40" height="40" alt="" />
      <span><strong>ไป {app.name}</strong><small>{app.description}</small></span>
      <ExternalArrow />
    </SystemLink>
  );
}

export default function SystemSwitcher({ current }) {
  const dialog = useRef(null);
  const title = useId();
  function open(event) {
    const box = event.currentTarget.getBoundingClientRect();
    const panel = dialog.current;
    panel.style.setProperty("--os-top", Math.max(8, Math.min(box.bottom + 6, window.innerHeight - 325)) + "px");
    panel.style.setProperty("--os-right", Math.max(12, window.innerWidth - box.right) + "px");
    panel.showModal();
  }
  return <>
    <button type="button" className="os-trigger" aria-haspopup="dialog" onClick={open}>
      <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
        {Array.from({length:9}, (_, i) => <circle key={i} cx={3+i%3*6} cy={3+Math.floor(i/3)*6} r="1.8" fill="currentColor"/>)}
      </svg>สลับระบบ
    </button>
    <dialog className="os-dialog" ref={dialog} aria-labelledby={title}
      onClick={event => { if (event.target === dialog.current) dialog.current.close(); }}>
      <div className="os-body">
        <div className="os-heading"><strong id={title}>สลับระบบ</strong>
          <button type="button" aria-label="ปิดเมนูสลับระบบ" onClick={() => dialog.current.close()}>×</button>
        </div>
        {Object.entries(systems).map(([key, app]) => {
          const info = <><img width="40" height="40" src={icons[key]} alt=""/>
            <span><strong>{app.name}</strong><small>{app.description}</small></span></>;
          return current === key
            ? <div className="os-item" key={key} aria-current="true">{info}<b>ใช้อยู่</b></div>
            : <SystemLink key={key} to={key} className="os-item" aria-label={app.name + " (เปิดหน้าต่างใหม่)"}
                onClick={() => dialog.current.close()}>{info}<ExternalArrow/></SystemLink>;
        })}
        <p>ถ้าต้องเข้าสู่ระบบอีกครั้ง ให้ใช้บัญชีของเว็บที่เลือก</p>
      </div>
    </dialog>
  </>;
}
