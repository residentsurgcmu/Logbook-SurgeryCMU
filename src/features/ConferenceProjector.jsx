import React, { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { caseSexLabel, conferenceTreatmentField } from "../residentCases";
import { thaiDate } from "../residentAssessmentRules";
import "./conferenceProjector.css";
import { ChevronIcon, PhotoIcon, SettingsIcon } from "../components/Icons";

const WHEEL_PAUSE_MS = 200;

// The sticky column headings cover the top of the scrollable reading area.
function tableReadingArea(pane) {
  const { top, bottom } = pane.getBoundingClientRect();
  return { top: top + pane.querySelector("thead").getBoundingClientRect().height, bottom };
}

export default function ConferenceProjector({ rows, index, setIndex, size, setSize, onExit, onDeck, onBack, onPhoto, photoViewer, showingDeck, discussion = false, audience = false, tableTools, overlay, children }) {
  const dialog = useRef(null);
  const toggle = useRef(null);
  const optionsToggle = useRef(null);
  const viewport = useRef(null);
  const tableOrigin = useRef(null);
  const tablePosition = useRef(null);
  const previousDeck = useRef(false);
  useEffect(() => {
    if (previousDeck.current !== showingDeck) {
      const sourceButton = !showingDeck && tableOrigin.current?.fromRow
        ? viewport.current.querySelector('tr[aria-current] button') : null;
      const visibleControl = sourceButton || (toggle.current?.getClientRects().length ? toggle.current : optionsToggle.current);
      visibleControl?.focus({ preventScroll: true });
    }
    previousDeck.current = showingDeck;
    if (!showingDeck) tableOrigin.current = null;
  }, [showingDeck]);
  const [fullscreen, setFullscreen] = useState(false);
  const [fullscreenHint, setFullscreenHint] = useState(false);
  async function toggleFullscreen() {
    setFullscreenHint(false);
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch { setFullscreenHint(true); }
  }
  useEffect(() => {
    const sync = () => setFullscreen(Boolean(document.fullscreenElement));
    sync();
    document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  }, []);
  useLayoutEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);
  const photoOpen = Boolean(photoViewer);
  const photoTrigger = useRef(null);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const optionsId = useId();
  useEffect(() => {
    if (!photoOpen && photoTrigger.current) {
      photoTrigger.current.focus({ preventScroll: true });
      photoTrigger.current = null;
    }
  }, [photoOpen]);
  const selected = Math.min(index, rows.length - 1);
  const start = Math.floor(Math.max(0, selected) / size) * size;
  const current = rows[selected];
  const page = (direction) => setIndex(Math.max(0, Math.min(start + direction * size, Math.floor((rows.length - 1) / size) * size)));
  const step = (direction) => setIndex(Math.max(0, Math.min(selected + direction, rows.length - 1)));
  function openFromTable(position, fromRow) {
    if (audience || !rows[position]) return;
    tableOrigin.current = { id: rows[position].id, size, top: viewport.current.scrollTop, fromRow };
    setOptionsOpen(false);
    onDeck(position);
  }
  const previousSelection = useRef(selected);
  const selectionFromScroll = useRef(null);
  const touchStart = useRef(null);

  function followTableScroll(event) {
    if (!current || showingDeck) return;
    const pane = event.currentTarget;
    tablePosition.current = { first: rows[start]?.id, size, top: pane.scrollTop };
    if (audience) return;
    const active = pane.querySelector("tr[aria-current]");
    if (!active) return;
    const area = tableReadingArea(pane);
    const rect = active.getBoundingClientRect();
    if (rect.bottom > area.top + 1 && rect.top < area.bottom - 1) return;
    const pageRows = Array.from(active.parentElement.rows);
    // After dragging the scrollbar or swiping, follow the nearest row in view.
    const row = rect.bottom <= area.top + 1
      ? pageRows.find(tr => tr.getBoundingClientRect().bottom > area.top + 1)
      : pageRows.reverse().find(tr => tr.getBoundingClientRect().top < area.bottom - 1);
    if (row && row !== active) {
      const position = start + row.sectionRowIndex;
      selectionFromScroll.current = rows[position].id;
      setIndex(position);
    }
  }

  function rememberTouch(event) {
    touchStart.current = null;
    if (audience || showingDeck || !current || event.touches.length !== 1) return;
    const pane = event.currentTarget;
    const { clientX: x, clientY: y } = event.touches[0];
    touchStart.current = { x, y, atTop: pane.scrollTop <= 1, atBottom: pane.scrollHeight - pane.clientHeight - pane.scrollTop <= 1 };
  }
  function finishTouch(event) {
    const origin = touchStart.current;
    touchStart.current = null;
    if (!origin || event.touches.length || showingDeck) return;
    const { clientX, clientY } = event.changedTouches[0];
    const dy = origin.y - clientY;
    if (Math.abs(dy) < 40 || Math.abs(dy) <= Math.abs(origin.x - clientX)) return;
    // A new outward swipe at the edge can continue into the next case or page.
    if (dy > 0 ? origin.atBottom : origin.atTop) {
      if (event.cancelable) event.preventDefault();
      step(Math.sign(dy));
    }
  }

  useLayoutEffect(() => {
    const pane = viewport.current;
    const backwards = selected === previousSelection.current - 1;
    previousSelection.current = selected;
    const reading = current && selectionFromScroll.current === current.id;
    selectionFromScroll.current = null;
    if (showingDeck) {
      const last = tablePosition.current;
      if (discussion && !tableOrigin.current && last?.size === size && last.first === rows[start]?.id) {
        tableOrigin.current = {id: current?.id, size, top: last.top, fromRow: false};
      }
      pane.scrollTop = 0;
      return;
    }
    const row = pane.querySelector('tr[aria-current="true"]');
    if (!row) return;
    function revealSelection(keepReadingPosition = false) {
      const { top, bottom } = tableReadingArea(pane);
      const rect = row.getBoundingClientRect();
      if (rect.height > bottom - top) {
        if (keepReadingPosition && rect.top < bottom && rect.bottom > top) return;
        pane.scrollTop += backwards ? rect.bottom - bottom : rect.top - top;
      } else if (rect.top < top) pane.scrollTop += rect.top - top;
      else if (rect.bottom > bottom) pane.scrollTop += rect.bottom - bottom;
    }
    const origin = tableOrigin.current;
    if (origin?.id === current?.id && origin.size === size) {
      pane.scrollTop = origin.top;
      const rect = row.getBoundingClientRect();
      const area = tableReadingArea(pane);
      if (rect.bottom <= area.top || rect.top >= area.bottom) revealSelection();
    } else if (!reading) revealSelection();
    tablePosition.current = { first: rows[start]?.id, size, top: pane.scrollTop };
    let width = pane.clientWidth;
    let height = pane.clientHeight;
    const observer = new ResizeObserver(() => {
      if (width === pane.clientWidth && height === pane.clientHeight) return;
      width = pane.clientWidth;
      height = pane.clientHeight;
      revealSelection(true);
    });
    observer.observe(pane);
    return () => observer.disconnect();
  }, [current?.id, selected, size, showingDeck, discussion, rows, start]);
  useEffect(() => {
    if (audience || (discussion && showingDeck)) return;
    const element = viewport.current;
    let lastWheel = -Infinity;
    let distance = 0;
    let consumed = false;
    let direction = 0;
    let tableReadyAt = -Infinity;
    function wheel(event) {
      const target = event.target;
      if (!rows.length || event.ctrlKey || event.shiftKey || Math.abs(event.deltaX) > Math.abs(event.deltaY) ||
          target.closest("dialog") !== dialog.current || target.closest("textarea,input,select,[contenteditable=true]")) return;
      const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? element.clientHeight : 1);
      if (!delta) return;
      const sign = Math.sign(delta);
      const now = performance.now();
      if (now - lastWheel > WHEEL_PAUSE_MS || sign !== direction) {
        consumed = false;
        distance = 0;
        tableReadyAt = -Infinity;
      }
      lastWheel = now;
      direction = sign;
      if (!showingDeck) {
        const row = element.querySelector("tr[aria-current]");
        if (!row) return;
        event.preventDefault();
        if (now < tableReadyAt) return;
        const { top, bottom } = tableReadingArea(element);
        const rect = row.getBoundingClientRect();
        const remaining = sign > 0
          ? Math.min(rect.bottom - bottom, element.scrollHeight - element.clientHeight - element.scrollTop)
          : Math.min(top - rect.top, element.scrollTop);
        // Read the part of this case outside the viewport before stepping to another.
        if (remaining > 1) {
          const amount = Math.min(Math.abs(delta), remaining);
          element.scrollTop += sign * amount;
          distance = 0;
          if (remaining - amount <= 1) tableReadyAt = now + WHEEL_PAUSE_MS;
          return;
        }
      } else {
        // Read through a long Deck before a fresh gesture at its edge advances the case.
        for (let node = target; node; node = node.parentElement) {
          const remaining = sign > 0 ? node.scrollHeight - node.clientHeight - node.scrollTop : node.scrollTop;
          if (remaining > 2 && /(auto|scroll)/.test(getComputedStyle(node).overflowY)) {
            consumed = true;
            return;
          }
          if (node === element) break;
        }
        event.preventDefault();
        if (consumed) return;
      }
      distance += Math.abs(delta);
      if (distance >= 36) {
        distance = 0;
        if (showingDeck) consumed = true;
        else tableReadyAt = now + WHEEL_PAUSE_MS;
        setIndex(value => Math.max(0, Math.min(Math.min(value, rows.length - 1) + sign, rows.length - 1)));
      }
    }
    element.addEventListener("wheel", wheel, { passive: false });
    return () => element.removeEventListener("wheel", wheel);
  }, [rows, setIndex, showingDeck, discussion, audience]);
  let tinted = false;
  const bands = rows.map((row, i) => {
    if (i && rows[i - 1].admit_date !== row.admit_date) tinted = !tinted;
    return tinted;
  });
  function handleKey(event) {
    if (audience || (discussion && showingDeck) || !current || event.ctrlKey || event.altKey || event.metaKey) return;
    if (event.defaultPrevented || event.target.closest("dialog") !== dialog.current || event.target.closest("textarea,input,select,[contenteditable=true]")) return;
    const keys = { ArrowUp: () => step(-1), ArrowDown: () => step(1), ArrowLeft: () => showingDeck ? step(-1) : page(-1), ArrowRight: () => showingDeck ? step(1) : page(1) };
    if (keys[event.key]) { event.preventDefault(); keys[event.key](); }
  }
  return <dialog className="rc-projector conf-projector" data-discussion={discussion || undefined} ref={dialog} aria-label="Friday Conference" onCancel={event => {
    if (event.target !== dialog.current) return;
    event.preventDefault();
    if (audience && !optionsOpen) return;
    if (optionsOpen) { setOptionsOpen(false); optionsToggle.current?.focus({ preventScroll: true }); }
    else if (showingDeck) onBack(); else onExit();
  }} onKeyDown={handleKey}>
    <header><div className="conf-stage-heading"><small>Resident Corner</small><h2>Friday Conference</h2></div>
      <div className="conf-stage-date" aria-live="polite"><small>วันที่รับ</small><strong>{current ? thaiDate(current.admit_date) : "—"}</strong></div>
      {!audience && <button type="button" className="conf-stage-exit" aria-label="ออกจากโหมดนำเสนอ" title="ออกจากโหมดนำเสนอ" onClick={onExit}>×</button>}
    </header>
    <div className={showingDeck ? "projected-case" : "conf-projector-table"} ref={viewport} role="region" aria-label={showingDeck ? "รายละเอียดเคสที่นำเสนอ" : "ตารางเคสที่นำเสนอ"} tabIndex={0}
      onScroll={followTableScroll} onTouchStart={rememberTouch} onTouchEnd={finishTouch} onTouchCancel={() => { touchStart.current = null; }}>
      {showingDeck && current ? children : current ? <table className={size === 3 ? "large" : ""} data-full-page={start + size <= rows.length || undefined}>
        <thead><tr>{(discussion ? ["ลำดับ","อายุ / เพศ","Diag"] : ["ลำดับ","อายุ / เพศ","Diag","Operation"]).map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
        <tbody>{rows.slice(start, start + size).map((row, offset) => {
          const position = start + offset;
          const field = conferenceTreatmentField(row);
          return <tr key={row.id} className={bands[position] ? "band" : ""} aria-current={selected === position ? "true" : undefined} onClick={audience ? undefined : () => openFromTable(position, true)}>
            <td><b>{position + 1}</b>
              {row.case_code && <span className="conf-adm">{row.case_code}</span>}
              {(!offset || rows[position - 1].admit_date !== row.admit_date) && <small className="conf-row-date"><time dateTime={row.admit_date} aria-label={thaiDate(row.admit_date)}><span className="conf-date-full">{thaiDate(row.admit_date)}</span><span className="conf-date-compact">{row.admit_date ? `${Number(row.admit_date.slice(8,10))}/${Number(row.admit_date.slice(5,7))}` : "—"}</span></time></small>}</td>
            <td>{row.age_years ?? "NA"} · {caseSexLabel(row.sex)}</td><td>{audience ? <strong>{row.diagnosis || "—"}</strong>
              : <button type="button" onClick={e => { e.stopPropagation(); openFromTable(position, true); }}>{row.diagnosis || "—"}</button>}
              {!discussion && row.media_count > 0 && <button type="button" className="conf-stage-image" aria-label={`ดูภาพเคส ${position + 1}`}
                onClick={event => { event.stopPropagation(); photoTrigger.current = event.currentTarget; onPhoto(position); }}><PhotoIcon size={17} /><span>{row.media_count} ภาพ</span></button>}</td>
            {!discussion && <td>{field === "management" && <small>Management</small>}{row[field] || "—"}</td>}</tr>;
        })}</tbody>
      </table> : <p>ไม่มีเคสที่ตรงกับตัวกรอง</p>}
    </div>
    {photoViewer}
    {overlay}
    <footer className="conf-stage-controls" data-table-options={optionsOpen && !showingDeck || undefined}>
      <div className="conf-stage-steps">
        {!audience && !(discussion && showingDeck) && <button type="button" disabled={selected <= 0} aria-label="เคสก่อน" title="เคสก่อน" onClick={() => step(-1)}>←</button>}
        <span aria-live="polite">{current ? selected + 1 : 0} / {rows.length}</span>
        {!audience && !(discussion && showingDeck) && <button type="button" disabled={selected >= rows.length - 1} aria-label="เคสถัดไป" title="เคสถัดไป" onClick={() => step(1)}>→</button>}
      </div>
      {!audience && <button type="button" ref={toggle} className="conf-stage-switch" disabled={!current} onClick={() => showingDeck ? onBack() : openFromTable(selected, false)}>{showingDeck ? "กลับตาราง" : "เปิด Deck"}</button>}
      <div className="conf-stage-options">
        <button type="button" className="conf-stage-options-toggle" ref={optionsToggle} aria-expanded={optionsOpen} aria-controls={optionsId}
          aria-label="ตัวเลือกการนำเสนอ" title="ตัวเลือกการนำเสนอ" onClick={() => setOptionsOpen(open => !open)}>
          <SettingsIcon size={20} /><span>ตัวเลือกการนำเสนอ</span>
        </button>
        <div className="conf-stage-optiontray" id={optionsId} hidden={!optionsOpen}>
          {!showingDeck && !audience && <>
            <div role="group" aria-label="เคสต่อหน้า">{[3, 5].map(n =>
              <button type="button" key={n} aria-label={`${n} เคส`} title={`${n} เคสต่อหน้า`} aria-pressed={size === n} onClick={() => setSize(n)}>{n}</button>
            )}</div>
            <div role="group" aria-label="เลื่อนหน้า">
              <button type="button" aria-label="หน้าก่อน" title="หน้าก่อน" disabled={!start} onClick={() => page(-1)}><ChevronIcon className="conf-stage-prev" size={20} /></button>
              <button type="button" aria-label="หน้าถัดไป" title="หน้าถัดไป" disabled={start + size >= rows.length} onClick={() => page(1)}><ChevronIcon size={20} /></button>
            </div>
          </>}
          {tableTools}
          <button type="button" aria-label={fullscreen ? "ออกเต็มจอ" : "เต็มจอ"} title={fullscreen ? "ออกเต็มจอ" : "เต็มจอ"} onClick={toggleFullscreen}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d={fullscreen ? "M9 3v6H3m12-6v6h6M3 15h6v6m6 0v-6h6" : "M3 9V3h6m6 0h6v6M3 15v6h6m6 0h6v-6"} />
            </svg>
          </button>
        </div>
        {fullscreenHint && optionsOpen && <small className="conf-fullscreen-hint" role="status">ใช้คำสั่งเต็มจอของเบราว์เซอร์</small>}
      </div>
    </footer>
  </dialog>;
}
