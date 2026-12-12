import React, { useId, useState } from "react";
import { documentLabels, monthlyGraph } from "../monthlyAssessment";

const monthFormat = new Intl.DateTimeFormat("th-TH", { month: "long", year: "numeric", timeZone: "UTC" });

function period(round) {
  return `${monthFormat.format(new Date(round.month))} · ${round.unit}`;
}

function resultKey(row) {
  return row.source === "elective" ? "elective:" + row.round_id : row.round_id;
}

function ScoreList({ points }) {
  return <dl className="ms-monthly-scores">
    {points.map(({ label, value, status }) => <div key={label}>
      <dt>{label}</dt>
      <dd>{value == null ? "ยังไม่มีข้อมูล" : <>{status && `${status} · `}<strong>{Math.round(value)}</strong></>}</dd>
      {value != null && <dd className="ms-monthly-bar"><progress aria-label={label} max={100} value={value} /></dd>}
    </div>)}
  </dl>;
}

export default function ResidentMonthlyResults({ rounds, busy, error, onRetry, onAcknowledge, noticeRound, onChangePeriod }) {
  const id = useId();
  const [selection, setSelection] = useState("");
  // The publications API orders by newest month, then unit. Two units may publish in the same month.
  const selectedKey = selection || noticeRound;
  const current = selectedKey ? rounds?.find(row => resultKey(row) === selectedKey) : rounds?.[0];
  const points = current ? monthlyGraph(current) : [];
  const documentStart = points.length - documentLabels.length;
  const outcomeClass = current?.outcome === "ไม่ผ่าน" ? "fail" : current?.outcome === "ผ่าน" ? "pass" : "follow";
  return <section className="ms-monthly" aria-labelledby={`${id}-title`}>
    <h2 className="visually-hidden" id={`${id}-title`}>ผลประเมินรายเดือน</h2>
    {error && <div role="alert" className="ms-note">โหลดหรือบันทึกผลไม่สำเร็จ <button className="ms-link" type="button" onClick={onRetry}>โหลดอีกครั้ง</button></div>}
    {!rounds && !error && <p role="status">กำลังโหลดผลรายเดือน…</p>}
    {rounds?.length === 0 && <p className="ms-card ms-monthly-empty">ยังไม่มีผลที่ประกาศ</p>}
    {current && <article className="ms-monthly-result">
      <div className="ms-card ms-monthly-summary">
        {rounds.length > 1 ? <label className="ms-period-control">
          <span className="visually-hidden">เดือนและหน่วย</span>
          <select value={resultKey(current)} disabled={busy} onChange={(e) => {
            setSelection(e.target.value);
            onChangePeriod?.();
          }}>
            {rounds.map((row) => <option key={resultKey(row)} value={resultKey(row)}>{period(row)}{!row.acknowledged && " · รอรับทราบ"}</option>)}
          </select>
          <span className="ms-period-caption" aria-hidden="true">{period(current)}</span>
        </label> : <p className="ms-monthly-period">{period(current)}</p>}
        <h3 className={`ms-outcome ms-outcome-${outcomeClass}`}>ผลประจำเดือน · {current.outcome}</h3>
        <dl className="ms-monthly-notes">
          <dt>{current.source === "elective" ? "เหตุผลจากฝ่ายการศึกษา" : "เหตุผลของหน่วย"}</dt><dd>{current.reason}</dd>
          {current.feedback && <><dt>คำแนะนำ</dt><dd>{current.feedback}</dd></>}
        </dl>
        <div className="ms-monthly-ack" aria-live="polite">
          <button type="button" className="ms-link" aria-disabled={busy || current.acknowledged}
            onClick={() => { if (!busy && !current.acknowledged) onAcknowledge(current.round_id, current.source); }}>
            {current.acknowledged ? "รับทราบแล้ว" : busy ? "กำลังบันทึก…" : "รับทราบผล"}
          </button>
        </div>
      </div>
      <figure className="ms-card ms-monthly-graph">
        <figcaption>คะแนนรายด้าน <span>0–100</span></figcaption>
        <ScoreList points={points.slice(0, documentStart)} />
      </figure>
      <section className="ms-card ms-monthly-documents" aria-labelledby={`${id}-documents`}>
        <h3 id={`${id}-documents`}>สถานะเอกสาร</h3>
        <ScoreList points={points.slice(documentStart)} />
        <p className="ms-muted">สเกลชั่วคราว · ไม่ทำ 0 · ไม่ครบ 50 · ครบ 100</p>
      </section>
    </article>}
  </section>;
}
