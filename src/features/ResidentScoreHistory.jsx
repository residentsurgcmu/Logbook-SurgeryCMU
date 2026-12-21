import React, { useId, useState } from "react";
import { thaiDate } from "../residentAssessmentRules";
import { managedCellLabel } from "../managedExams.js";
import "./ResidentScoreHistory.css";

export function ResidentScoreHistory({ scores, date }) {
  const [compare, setCompare] = useState(false);
  const tableId = useId();
  const updated = scores.filter(s => s.retake);
  const confirmed = updated.every(c=>c.retake.same_mpl_confirmed === true && Number.isFinite(c.mpl));
  const outcomes = scores.map(c=> c.retake
    ? confirmed ? (c.retake.score >= c.mpl ? "pass" : "fail") : null
    : c.value_state==="scored" ? c.outcome : null);
  const passed = outcomes.filter(o=>o==="pass").length;
  const decided = outcomes.every(o=>o==="pass" || o==="fail");
  const makeup = updated.every(c=>c.value_state==="absent");
  const second = makeup ? "ชดเชย" : "แก้";
  return <div className="rc-history">
    <div className="rc-history-tools">
      <div><strong>{decided ? `ผ่านแล้ว ${passed} จาก ${scores.length} ส่วน` : "คะแนนล่าสุด"}</strong>
        {!!updated.length && <small>สอบ{second} {thaiDate(updated[0].retake.exam_date)}</small>}
      </div>
      {!!updated.length && <button type="button" aria-expanded={compare} aria-controls={tableId} onClick={()=>setCompare(!compare)}>
        <span aria-hidden="true">⇄ </span>{compare ? "ซ่อนครั้งแรก" : "เปรียบเทียบกับครั้งแรก"}
      </button>}
    </div>
    <table id={tableId} aria-label="คะแนนรายส่วน">
      <thead><tr><th scope="col">หน่วย</th>
        {compare ? <><th scope="col">ครั้งแรก<small>{thaiDate(date)}</small></th><th scope="col">สอบ{second}</th></> :
          <th scope="col">คะแนนล่าสุด</th>}
        <th scope="col">MPL{!confirmed && <small>ครั้งแรก</small>}</th>
        {!compare && <th scope="col">ผล</th>}
      </tr></thead>
      <tbody>{scores.map((c,i)=>{
        const original = c.value_state==="scored" ? c.score : managedCellLabel(c);
        return <tr key={c.part_id}>
          <th scope="row">{c.part_name}</th>
          {compare ? <><td>{original}</td><td><strong>{c.retake?.score ?? "—"}</strong></td></> :
            <td><strong>{c.retake?.score ?? original}</strong>{c.retake && <span className="rc-repeat" role="img" aria-label={"สอบ"+second}> ↻</span>}</td>}
          <td>{c.mpl}</td>
          {!compare && <td>{outcomes[i] && <span className={"rc-verdict "+outcomes[i]}>{outcomes[i]==="pass"?"ผ่าน":"ไม่ผ่าน"}</span>}</td>}
        </tr>;
      })}</tbody>
    </table>
  </div>;
}
