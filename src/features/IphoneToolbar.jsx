import React, { useLayoutEffect, useRef, useState } from "react";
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
  const menu = useRef(null);
  useLayoutEffect(() => {
    if (panel === "more") {
      const dialog = menu.current;
      dialog.showModal();
      const position = () => {
        const bar = dialog.closest(".app-topbar");
        if (bar) dialog.style.setProperty("--menu-top", bar.getBoundingClientRect().bottom + 4 + "px");
      };
      position();
      window.addEventListener("resize", position);
      return () => {
        window.removeEventListener("resize", position);
        dialog.close();
      };
    }
  }, [panel]);
  const home = shareHome(window.location);
  const allowed = id => nav.some(([key]) => key === id);
  const current = allowed(tab) ? tab : null;
  useLayoutEffect(() => {
    setTrail(previous => visit(previous, current));
  }, [current]);

  function previousPage() {
    let index = trail.index - 1;
    while (index >= 0 && index < trail.pages.length) {
      const id = trail.pages[index];
      // QR over a request is an overlay, not a page transition.
      if (allowed(id) && id !== current && !(current === "request" && id === "qr")) {
        return () => guardExit(() => {
          setTrail({ pages: trail.pages, index });
          openPage(id, false);
        });
      }
      index--;
    }
  }
  const back = previousPage();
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
    <Tool data-action="back" label="ย้อนกลับ" path="M15 5l-7 7 7 7" disabled={!back} onClick={back}/>
    <Tool data-action="refresh" label="โหลดหน้าใหม่" onClick={() => guardExit(() => window.location.reload())}>
      <RefreshIcon size={22}/>
    </Tool>
    <Tool label="เพิ่มเติม" aria-haspopup="dialog" aria-expanded={panel === "more"} onClick={() => setPanel("more")}>
      <svg width="24" height="24" fill="currentColor" aria-hidden="true">
        {[5,12,19].map(cx => <circle key={cx} cx={cx} cy="12" r="1.7"/>)}
      </svg>
    </Tool>
    {panel === "more" && <dialog ref={menu} className="iosrc-dialog" aria-label="เพิ่มเติม"
      onCancel={close} onClick={e => { if (e.target === e.currentTarget) close(); }}>
      <div className="iosrc-inner">
        <div className="iosrc-head">
          <div><strong>{user}</strong><small>{role}</small>{conference && <small>กำลังประชุม · {conference}</small>}</div>
          <button type="button" aria-label="ปิด" onClick={close}><Icon k="close"/></button>
        </div>
        <div className="iosrc-tools">
          <button type="button" onClick={share}><Icon k="share"/>แชร์ลิงก์ RC</button>
          <button type="button" onClick={copy} aria-live="polite"><Icon k="copy"/>{copied ? "คัดลอกแล้ว" : "คัดลอกลิงก์"}</button>
          <button type="button" className="iosrc-out" onClick={() => setPanel("logout")}><Icon k="out"/>ออกจากระบบ</button>
        </div>
      </div>
    </dialog>}
    {panel === "logout" && <ActionDialog title="ออกจากระบบ?" cancel="ยกเลิก" confirm="ออกจากระบบ" danger
      onCancel={close} onConfirm={() => { close(); guardExit(onLogout); }}/> }
    {(panel === "manual" || panel === "copy") && <CaseModal title="ลิงก์หน้าแรก RC" className="iphone-options" onClose={close}>
      <label>แตะค้างเพื่อคัดลอกลิงก์
        <input readOnly value={home.url} onFocus={e => e.target.select()}/>
      </label>
      {panel === "copy" && <button type="button" className="secondary-button" onClick={copy} aria-live="polite">
        {copied ? "คัดลอกแล้ว" : "คัดลอกลิงก์"}
      </button>}
    </CaseModal>}
  </>;
}

const paths={share:'M12 15V2m-5 5 5-5 5 5M7 10H4v11h16V10h-3',copy:'M9 9h12v12H9zM15 6V3H3v12h3',out:'M10 4H4v16h6m-1-8h12m-5-5 5 5-5 5',close:'M6 6l12 12M18 6 6 18'};
function Icon({ k }) {
  return <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[k]}/></svg>;
}
