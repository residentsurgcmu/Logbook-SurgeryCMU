import React, { useId, useLayoutEffect, useRef } from "react";
import { CaseModal } from "./CaseParts";
import "./actionDialog.css";

// Keep draft contents in the mounted form. Only its exit policy is shared.
export function useDraftGuard(exitState, kind, dirty, busy = false) {
  useLayoutEffect(() => {
    if (exitState) exitState.current = busy ? "saving" : dirty ? kind : "";
    function warn(event) {
      event.preventDefault();
      event.returnValue = "";
    }
    if (dirty || busy) window.addEventListener("beforeunload", warn);
    return () => {
      if (exitState) exitState.current = "";
      window.removeEventListener("beforeunload", warn);
    };
  }, [exitState, kind, dirty, busy]);
}

export function ActionButtons({ cancel, confirm, onCancel, onConfirm, danger, busy, confirmDisabled, pending = "กำลังบันทึก…", initialFocusRef }) {
  const localRef = useRef(null);
  const safe = initialFocusRef || localRef;
  useLayoutEffect(() => {
    if (!busy && safe.current?.closest("dialog[open]")) safe.current.focus({ preventScroll: true });
  }, [busy, safe]);
  return <div className="rc-confirm-buttons">
    <button ref={safe} type="button" className="secondary-button" disabled={busy} onClick={onCancel}>{cancel}</button>
    <button type="button" className={danger ? "danger-button" : "primary-button"} disabled={busy || confirmDisabled} onClick={onConfirm}>
      {busy ? pending : confirm}
    </button>
  </div>;
}

export function ActionDialog({ title, details, children, error, closeLabel = "ปิดหน้าต่าง", onDismiss, ...actions }) {
  const description = useId();
  const safe = useRef(null);
  return <CaseModal title={title} role="alertdialog" describedBy={description} initialFocusRef={safe}
    className="rc-confirm" closeLabel={closeLabel} closeDisabled={actions.busy} onClose={onDismiss || actions.onCancel}>
    <div id={description}>
      {details && <dl className="rc-confirm-details">
        {details.map(([label,value]) => <div key={label}><dt>{label}</dt><dd>{value || "—"}</dd></div>)}
      </dl>}
      {children}
    </div>
    {error && <p className="form-error" role="alert">{error}</p>}
    <ActionButtons {...actions} initialFocusRef={safe}/>
  </CaseModal>;
}
