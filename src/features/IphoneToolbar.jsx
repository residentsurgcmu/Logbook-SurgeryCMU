import React, { useLayoutEffect, useState } from "react";
import { RefreshIcon } from "../components/Icons";
import { ActionDialog } from "./ActionDialog";
import { CaseModal } from "./CaseParts";
import { shareHome, visit } from "./iphoneNavigation";
import "./iphoneToolbar.css";

function Tool({ label, path, children, ...props }) {
  return <button type="button" className="iphone-tool" aria-label={label} title={label} {...props}>
    {children || <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={path}/></svg>}
  </button>;
}

export default function IphoneToolbar({ tab, nav, user, role, conference, guardExit, openPage, onLogout }) {
  const [trail, setTrail] = useState({ pages: [], index: -1 });
  const [panel, setPanel] = useState("");
  const [copied, setCopied] = useState(false);
  const home = shareHome(window.location);
  const allowed = id => nav.some(([key]) => key === id);
  const current = allowed(tab) ? tab : null;
  useLayoutEffect(() => {
    setTrail(previous => visit(previous, current));
  }, [current]);

  function direction(step) {
    let index = trail.index + step;
    while (index >= 0 && index < trail.pages.length) {
      const id = trail.pages[index];
      // QR over a request is an overlay, not a page transition.
      if (allowed(id) && id !== current && !(current === "request" && id === "qr")) {
        return () => guardExit(() => {
          setTrail({ pages: trail.pages, index });
          openPage(id, false);
        });
      }
      index += step;
    }
  }
  const back = direction(-1), forward = direction(1);
  function close() { setPanel(""); setCopied(false); }
  async function share() {
    try {
      if (navigator.share) return await navigator.share(home);
    } catch (error) {
      if (error.name === "AbortError") return;
    }
    setPanel("copy");
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(home.url);
      setCopied(true);
    } catch {
      setPanel("manual");
    }
  }

  return <>
    <Tool label="ย้อนกลับ" path="M15 5l-7 7 7 7" disabled={!back} onClick={back}/>
    <Tool data-compact-action="forward" label="ไปข้างหน้า" path="M9 5l7 7-7 7" disabled={!forward} onClick={forward}/>
    <Tool data-compact-action="reload" label="โหลดใหม่" onClick={() => setPanel("reload")}><RefreshIcon size={22}/></Tool>
    <Tool label="แชร์ลิงก์หน้าแรก RC" path="M12 15V2m-5 5 5-5 5 5M7 10H4v11h16V10h-3" onClick={share}/>
    <Tool label="เพิ่มเติม" aria-haspopup="dialog" onClick={() => setPanel("more")}>
      <svg width="24" height="24" fill="currentColor" aria-hidden="true">
        {[5,12,19].map(cx => <circle key={cx} cx={cx} cy="12" r="1.7"/>)}
      </svg>
    </Tool>
    {panel === "reload" ? <ActionDialog title="โหลด RC ใหม่หรือไม่" cancel="ยกเลิก" confirm="โหลดใหม่"
      onCancel={close} onConfirm={() => { close(); guardExit(() => window.location.reload()); }}>
      <p>หน้าอาจกลับไปที่หน้าแรก ข้อมูลที่ยังไม่ได้บันทึกอาจหายได้</p>
    </ActionDialog> : panel && <CaseModal title={panel === "more" ? "เพิ่มเติม" : "ลิงก์หน้าแรก RC"}
      className="iphone-options" onClose={close}>
      {panel === "more" && <p>{user} · {role}{conference && <><br/>กำลังประชุม · {conference}</>}</p>}
      {panel === "more" && <>
        <button className="secondary-button" type="button" data-compact-action="forward" disabled={!forward}
          onClick={() => { close(); forward?.(); }}>ไปข้างหน้า</button>
        <button className="secondary-button" type="button" data-compact-action="reload"
          onClick={() => setPanel("reload")}>โหลดใหม่</button>
      </>}
      {panel === "manual" ? <label>แตะค้างเพื่อคัดลอกลิงก์
        <input readOnly value={home.url} onFocus={e => e.target.select()}/>
      </label> : <button type="button" className="secondary-button" onClick={copy} aria-live="polite">
        {copied ? "คัดลอกแล้ว" : "คัดลอกลิงก์หน้าแรก RC"}
      </button>}
      {panel === "more" && <button type="button" className="text-button"
        onClick={() => { close(); guardExit(onLogout); }}>ออกจากระบบ</button>}
    </CaseModal>}
  </>;
}
