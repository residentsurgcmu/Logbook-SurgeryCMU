import React, { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import "./chan.css";

const storageKey = account => "resident-corner:chan-place:v1:" + account;
const isPlace = id => Number.isInteger(id) && id >= 0 && id < 4;

function lastPlace(account) {
  try {
    const value = Number(localStorage.getItem(storageKey(account)));
    if (isPlace(value)) return value;
  } catch { /* Browsing preferences can be disabled. */ }
  return 0;
}

// Mount only on request. Removing the iframe also releases the canvases,
// event listeners and timers if the account or workspace changes.
function ChanDialog({ account, source, trigger, onDismiss }) {
  const modal = useRef(null);
  const frame = useRef(null);
  const [phase, setPhase] = useState("loading");

  useLayoutEffect(() => {
    const dialog = modal.current;
    const button = trigger.current;
    const previousOverflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    dialog.showModal();
    const timeout = setTimeout(() => setPhase("error"), 15000);
    function receive(event) {
      // A sandbox without allow-same-origin has an opaque origin. Only trust
      // the actual child window and the small set of expected message types.
      if (!frame.current || event.source !== frame.current.contentWindow || event.origin !== "null") return;
      const { type, place } = event.data || {};
      if (type === "chan:close") dialog.close();
      if (type === "chan:error") {
        clearTimeout(timeout);
        setPhase("error");
      }
      if (type !== "chan:ready" || !isPlace(place)) return;
      clearTimeout(timeout);
      setPhase("ready");
      try { localStorage.setItem(storageKey(account), String(place)); } catch { /* Optional. */ }
    }
    window.addEventListener("message", receive);
    return () => {
      clearTimeout(timeout);
      window.removeEventListener("message", receive);
      document.documentElement.style.overflow = previousOverflow;
      dialog.close();
      button?.focus({ preventScroll: true });
    };
  }, [account, trigger]);

  return createPortal(
    <dialog ref={modal} className="rc-chan-dialog" aria-label="CHĀN" onClose={event => { if (!event.currentTarget.open) onDismiss(); }}>
      {phase !== "error" && <iframe ref={frame} title="CHĀN" sandbox="allow-scripts"
        referrerPolicy="no-referrer" src={source} />}
      {phase !== "ready" && <div className="rc-chan-status">
        <p role="status">{phase === "loading" ? "กำลังเปิด CHĀN…" : "โหลดภาพไม่ได้ กรุณาลองเปิดใหม่"}</p>
        <button type="button" onClick={() => modal.current.close()}>กลับ My Space</button>
      </div>}
    </dialog>,
    document.body
  );
}

export default function Chan({ account }) {
  const trigger = useRef(null);
  const [source, setSource] = useState(null);
  function open() {
    const theme = trigger.current.closest("[data-workspace-theme]")?.dataset.workspaceTheme || "horizon";
    const options = new URLSearchParams({ scene: lastPlace(account), theme });
    setSource("/chan/v5/index.html#" + options);
  }
  return <>
    <button type="button" className="ms-chan-open" aria-label="เปิด CHĀN" aria-haspopup="dialog" ref={trigger} onClick={open}>
      <svg aria-hidden="true" viewBox="0 0 32 32" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinejoin="round" strokeLinecap="round">
        <rect x="4" y="3" width="24" height="25" rx="2"/><path d="M2 29.5h28M4 11h24M12 3v25M13 23q6-8 10-3l5 3M4 23l3-3 4-2"/><circle cx="21" cy="16" r="2"/>
      </svg>
      <span lang="en">CHĀN</span>
    </button>
    {source && <ChanDialog account={account} source={source} trigger={trigger} onDismiss={() => setSource(null)} />}
  </>;
}
