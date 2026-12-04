import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { thaiDate } from "./CaseParts";
import { hnPilotWebExport } from "../residentCasesApi";

import ConferenceDateFilter from "../components/ConferenceDateFilter";
import { bangkokIsoDate, shiftIsoDate } from "../roundSchedule";

const EMPTY_RANGE = { start: "", end: "" };
const MAX_EXPORT_CASES = 50;

export default function CaseHnExport({ keyId }) {
  const [grouped, setGrouped] = useState(true);
  const [prefix, setPrefix] = useState("");
  const [search, setSearch] = useState({ prefix: "" });
  const [rows, setRows] = useState(null);
  const [selected, setSelected] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const mounted = useRef(false);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  useEffect(() => {
    let current = true;
    async function listCases() {
      if (!search.start) return hnPilotWebExport("list", { p_prefix: search.prefix });
      const all = [];
      let day = search.start;
      const last = search.end || day;
      while (current && day <= last) {
        const dates = [];
        while (dates.length < 4 && day <= last) {
          dates.push(day);
          day = shiftIsoDate(day, 1);
        }
        const days = await Promise.all(dates.map(date => hnPilotWebExport("list-day", { p_prefix: date })));
        if (days.some(rows => rows.length > 500)) throw new RangeError();
        for (const rows of days) all.push(...rows);
      }
      return all;
    }
    listCases().then((value) => {
      if (current) setRows(value);
    }).catch((err) => {
      if (current) {
        setRows([]);
        setError(err instanceof RangeError ? "มีวันที่เกิน 500 เคส กรุณาค้นหาตามรหัสเคส" : "โหลดรายการไม่ได้ โปรดตรวจสิทธิ์หรือค้นหาอีกครั้ง");
      }
    });
    return () => { current = false; };
  }, [search]);

  function find(event) {
    event.preventDefault();
    const normalized = prefix.trim().toUpperCase();
    if (!/^(ADM-)?[0-9]{0,5}$/.test(normalized)) {
      setError("ค้นหาด้วยรหัสเคส เช่น ADM-00012");
      return;
    }
    setError("");
    setRows(null);
    setSearch({ prefix: normalized });
  }

  function loadRange(range) {
    if (busy) return;
    setError("");
    setRows(null);
    setPrefix("");
    setSearch(range.start ? range : { prefix: "" });
  }

  async function download(batch = selected, suffix = "") {
    if (!batch.length || batch.length > MAX_EXPORT_CASES || busy) return;
    const ids = batch.map(({ id }) => id);
    setBusy(true);
    setError("");
    try {
      const bundle = await hnPilotWebExport("download", { p_case_ids: ids });
      if (!mounted.current) return;
      if (bundle?.format !== "rc-hn-prod-v1" || bundle.type !== "bundle" || bundle.keyId !== keyId
          || bundle.records?.length !== ids.length
          || !bundle.records.every((row, i) => row.caseUuid === ids[i] && row.keyId === keyId)) {
        throw new Error("Unexpected export bundle");
      }
      const url = URL.createObjectURL(new Blob([JSON.stringify(bundle)], { type: "application/json" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = `grand-rounds-hn-encrypted${suffix}.json`;
      try { link.click(); } finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
    } catch {
      if (mounted.current) setError("ส่งออกไม่ได้ ตรวจสิทธิ์หรือสถานะเคส แล้วลองใหม่");
    } finally {
      if (mounted.current) setBusy(false);
    }
  }

  const visibleRows = rows ?? [];
  const byDay = new Map();
  for (const row of visibleRows) {
    const date = row.admitDate ?? "";
    if (!byDay.has(date)) byDay.set(date, []);
    byDay.get(date).push(row);
  }
  const groups = grouped || search.start ? [...byDay.entries()].sort(([a], [b]) => b.localeCompare(a)) : [["", visibleRows]];
  const selectedIds = new Set(selected.map(({ id }) => id));
  const unselectedVisible = visibleRows.filter(({ id }) => !selectedIds.has(id));
  const allVisibleSelected = visibleRows.length > 0 && unselectedVisible.length === 0;
  const wouldExceedLimit = selected.length + unselectedVisible.length > MAX_EXPORT_CASES;

  function selectRows(batch) {
    setSelected((current) => {
      const ids = new Set(current.map(({ id }) => id));
      const next = [...current, ...batch.filter(({ id }) => !ids.has(id))];
      return next.length <= MAX_EXPORT_CASES ? next : current;
    });
  }

  return <div className="case-form hn-export">
    <div className="hn-export-content">
      <div className="hn-export-controls">
        <p className="case-muted">แสดงเฉพาะเคส Grand Rounds ที่มี HN เข้ารหัส ส่งออกได้สูงสุด {MAX_EXPORT_CASES} เคสต่อไฟล์ เปิดไฟล์ด้วยกุญแจบนเครื่องของคุณ</p>
        <div className="hn-export-filters">
          <form className="hn-export-search" onSubmit={find}>
            <label>ค้นหารหัสเคส<input value={prefix} maxLength={9} disabled={busy}
              onChange={(e) => setPrefix(e.target.value)} placeholder="ADM-00012" /></label>
            <button className="secondary-button" disabled={busy}>ค้นหา</button>
          </form>
          <fieldset className="hn-export-calendar" disabled={busy}>
            <ConferenceDateFilter value={search.start ? search : EMPTY_RANGE} initialDate={bangkokIsoDate()} onChange={loadRange} />
          </fieldset>
        </div>
        <div className="hn-export-options">
          <button type="button" className="secondary-button" disabled={busy || Boolean(search.start)} aria-pressed={Boolean(grouped || search.start)}
            onClick={() => setGrouped(!grouped)}>จัดกลุ่มตามวันที่รับ</button>
          {!!visibleRows.length && <button type="button" className="secondary-button"
            disabled={busy || allVisibleSelected || wouldExceedLimit} onClick={() => selectRows(visibleRows)}>เลือกทั้งหมดที่แสดง ({visibleRows.length})</button>}
        </div>
      </div>
      <div className="hn-export-results" role="region" aria-label="รายการเคสที่ส่งออกได้" tabIndex={0}>
        {rows === null && <p role="status">กำลังโหลดเคส…</p>}
        {!error && rows?.length === 0 && <p>ไม่พบเคสที่ส่งออกได้</p>}
        {!search.start && rows?.length === MAX_EXPORT_CASES && <p>แสดงได้สูงสุด {MAX_EXPORT_CASES} รายการล่าสุดที่ตรงกับคำค้น ค้นหาด้วยรหัสเคสเพื่อดูรายการอื่น</p>}
        {wouldExceedLimit && <p className="case-muted">เลือกทั้งหมดไม่ได้ เพราะรวมกับเคสที่เลือกไว้แล้วจะเกิน {MAX_EXPORT_CASES} เคส กรุณาล้างรายการหรือเลือกเฉพาะเคสที่ต้องการ</p>}
        {!!visibleRows.length && <fieldset>
          <legend>รหัสเคสที่ส่งออกได้ ({visibleRows.length})</legend>
          {groups.map(([date, dailyRows]) => <div key={date} className="hn-export-day">
            {date && <div className="hn-export-day-head">
              <strong>{thaiDate(date)} <span className="case-muted">· {dailyRows.length} เคส</span></strong>
              <button type="button" className="secondary-button" disabled={busy || rows === null} onClick={async () => {
                setBusy(true);
                setError("");
                try {
                  const all = search.start ? dailyRows : await hnPilotWebExport("list-day", { p_prefix: date });
                  if (all.length > 500) throw new RangeError();
                  if (selected.length + all.filter(row => !selectedIds.has(row.id)).length > MAX_EXPORT_CASES) {
                    setError("เลือกทั้งวันนี้แล้วจะเกิน 50 เคส กรุณาแบ่งดาวน์โหลดเป็นชุด");
                    if (!search.start) loadRange({ start: date, end: date });
                  } else selectRows(all);
                } catch {
                  setError("เลือกทั้งวันไม่ได้ กรุณาเลือกช่วงวันที่หรือค้นหาตามรหัสเคส");
                } finally { setBusy(false); }
              }}>เลือกทั้งวัน</button>
            </div>}
            {search.start && Array.from({ length: Math.ceil(dailyRows.length / MAX_EXPORT_CASES) }, (_, i) =>
              <button key={i} type="button" className="secondary-button" disabled={busy}
                onClick={() => download(dailyRows.slice(i * MAX_EXPORT_CASES, (i + 1) * MAX_EXPORT_CASES), `-${date}${dailyRows.length > MAX_EXPORT_CASES ? `-part-${i + 1}` : ""}`)}>
                {dailyRows.length <= MAX_EXPORT_CASES ? "ดาวน์โหลดทั้งวัน" : `ดาวน์โหลดชุดที่ ${i + 1}`}
              </button>)}
            <div className="hn-export-cases">
              {dailyRows.map((row) => {
                const checked = selectedIds.has(row.id);
                return <label key={row.id} className="case-check">
                  <input type="checkbox" checked={checked} disabled={busy || (!checked && selected.length >= MAX_EXPORT_CASES)}
                    onChange={(e) => {
                      const add = e.target.checked;
                      setSelected((all) => add
                        ? (all.length >= MAX_EXPORT_CASES || all.some(({ id }) => id === row.id) ? all : [...all, row])
                        : all.filter(({ id }) => id !== row.id));
                    }} />{row.code}
                </label>;
              })}
            </div>
          </div>)}
        </fieldset>}
      </div>
    </div>
    <div className="hn-export-footer">
      {error && <p role="alert" className="form-error">{error}</p>}
      <div className="hn-export-footer-row">
        <div className="hn-export-selection">
          <strong role="status">เลือก {selected.length}/{MAX_EXPORT_CASES} เคส</strong>
          {selected.length > 0 && <button type="button" className="link-button" disabled={busy} onClick={() => setSelected([])}>ล้างรายการ</button>}
        </div>
        <button type="button" className="primary-button" disabled={busy || !selected.length} onClick={() => download()}>
          {busy ? "กำลังเตรียมไฟล์…" : "ดาวน์โหลดไฟล์เข้ารหัส"}
        </button>
      </div>
    </div>
  </div>;
}
