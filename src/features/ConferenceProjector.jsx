import React, { useEffect, useRef, useState } from "react";
import { caseSexLabel, caseTreatmentField } from "../residentCases";
import { thaiDate } from "./CaseParts";
import "./conferenceProjector.css";

export default function ConferenceProjector({ rows, index, setIndex, size, setSize, onExit, onDeck, onBack, showingDeck, children }) {
  const dialog = useRef(null);
  const toggle = useRef(null);
  const content = useRef(null);
  const previousDeck = useRef(false);
  useEffect(() => {
    if (previousDeck.current !== showingDeck) toggle.current?.focus({ preventScroll: true });
    previousDeck.current = showingDeck;
    if (content.current) content.current.scrollTop = 0;
  }, [showingDeck, index]);
  const [fullscreen, setFullscreen] = useState(false);
  const [fullscreenHint, setFullscreenHint] = useState(false);
  async function toggleFullscreen() {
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
  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);
  const selected = Math.min(index, rows.length - 1);
  const start = Math.floor(Math.max(0, selected) / size) * size;
  const current = rows[selected];
  const page = (direction) => setIndex(Math.max(0, Math.min(start + direction * size, Math.floor((rows.length - 1) / size) * size)));
  const step = (direction) => setIndex(Math.max(0, Math.min(selected + direction, rows.length - 1)));
  useEffect(() => {
    const element = dialog.current;
    let lastWheel = -Infinity;
    let distance = 0;
    let consumed = false;
    let direction = 0;
    function wheel(event) {
      const target = event.target;
      if (!rows.length || event.ctrlKey || event.shiftKey || Math.abs(event.deltaX) > Math.abs(event.deltaY) ||
          target.closest("dialog") !== element || target.closest("textarea,input,select,[contenteditable=true]")) return;
      const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? element.clientHeight : 1);
      if (!delta) return;
      const sign = Math.sign(delta);
      const now = performance.now();
      if (now - lastWheel > 200 || sign !== direction) {
        consumed = false;
        distance = 0;
      }
      lastWheel = now;
      direction = sign;
      // Let a long case (or a small screen) finish scrolling before a fresh gesture changes cases.
      for (let node = target; node; node = node.parentElement) {
        if (/(auto|scroll)/.test(getComputedStyle(node).overflowY) &&
            (sign > 0 ? node.scrollHeight - node.clientHeight - node.scrollTop > 2 : node.scrollTop > 2)) {
          consumed = true;
          return;
        }
        if (node === element) break;
      }
      event.preventDefault();
      if (consumed) return;
      distance += Math.abs(delta);
      if (distance >= 36) {
        consumed = true;
        setIndex(value => Math.max(0, Math.min(Math.min(value, rows.length - 1) + sign, rows.length - 1)));
      }
    }
    element.addEventListener("wheel", wheel, { passive: false });
    return () => element.removeEventListener("wheel", wheel);
  }, [rows, setIndex, showingDeck]);
  let tinted = false;
  const bands = rows.map((row, i) => {
    if (i && rows[i - 1].admit_date !== row.admit_date) tinted = !tinted;
    return tinted;
  });
  function handleKey(event) {
    if (!current || event.ctrlKey || event.altKey || event.metaKey) return;
    if (event.defaultPrevented || event.target.closest("dialog") !== dialog.current || event.target.closest("textarea,input,select,[contenteditable=true]")) return;
    const keys = { ArrowUp: () => step(-1), ArrowDown: () => step(1), ArrowLeft: () => showingDeck ? step(-1) : page(-1), ArrowRight: () => showingDeck ? step(1) : page(1) };
    if (keys[event.key]) { event.preventDefault(); keys[event.key](); }
  }
  return <dialog className="rc-projector" ref={dialog} aria-label="Friday Conference" onCancel={event => {
    if (event.target !== dialog.current) return;
    event.preventDefault();
    if (showingDeck) onBack(); else onExit();
  }} onKeyDown={handleKey}>
    <header><div><small>Resident Corner</small><h2>Friday Conference</h2></div>
      <div aria-live="polite"><small>วันที่รับ</small><strong>{current ? thaiDate(current.admit_date) : "—"}</strong></div></header>
    {showingDeck && current ? <div ref={content} className="projected-case">{children}</div> : current ? <table className={size === 3 ? "large" : ""}><thead><tr>{["ลำดับ","อายุ / เพศ","Diag","Operation"].map(label => <th key={label}>{label}</th>)}</tr></thead>
      <tbody>{rows.slice(start, start + size).map((row, offset) => {
        const position = start + offset;
        const field = caseTreatmentField(row.treatment_type);
        return <tr key={row.id} className={bands[position] ? "band" : ""} aria-current={selected === position ? "true" : undefined} onClick={() => onDeck(position)}>
          <td><b>{position + 1}</b>{(!offset || rows[position - 1].admit_date !== row.admit_date) && <small>{thaiDate(row.admit_date)}</small>}</td>
          <td>{row.age_years ?? "—"} · {caseSexLabel(row.sex)}</td><td><button onClick={e => { e.stopPropagation(); onDeck(position); }}>{row.diagnosis || "—"}</button></td>
          <td>{field === "management" && <small>Management</small>}{row[field] || "—"}</td></tr>;
      })}</tbody></table> : <p>ไม่มีเคสที่ตรงกับตัวกรอง</p>}
    <footer><div><button disabled={selected <= 0} onClick={() => step(-1)}>เคสก่อน</button> {current ? selected + 1 : 0}/{rows.length} <button disabled={selected >= rows.length - 1} onClick={() => step(1)}>เคสถัดไป</button> <button ref={toggle} disabled={!current} onClick={() => showingDeck ? onBack() : onDeck(selected)}>{showingDeck ? "กลับตาราง" : "เปิด Deck"}</button></div>
      {!showingDeck && <div><button disabled={!start} onClick={() => page(-1)}>หน้าก่อน</button> <button disabled={start + size >= rows.length} onClick={() => page(1)}>หน้าถัดไป</button></div>}
      <div>{!showingDeck && [3,5].map(n => <button key={n} aria-pressed={size === n} onClick={() => setSize(n)}>{n} เคส</button>)} <button onClick={toggleFullscreen}>{fullscreen ? "ออกเต็มจอ" : "เต็มจอ"}</button> {fullscreenHint && <small>ใช้คำสั่งเต็มจอของเบราว์เซอร์</small>} <button onClick={onExit}>ออกจากโหมดฉาย</button></div></footer>
  </dialog>;
}
