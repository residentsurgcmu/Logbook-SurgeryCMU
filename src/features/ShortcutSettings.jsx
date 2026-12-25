import React, { useState } from "react";
import { SCHEDULE_TITLE } from "../embedLinkRules";
import { BOTTOM_NAV, shortcutOptions } from "../navGroups";

const editableIds = items => [items[0][0], items[1][0], items[3][0]];

export default function ShortcutSettings({ role, nav, current, onSave }) {
  const [draft, setDraft] = useState(() => editableIds(current));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const choices = shortcutOptions(role, nav);
  const center = BOTTOM_NAV[role][2][1];
  const labels = new Map(choices);
  const example = draft.map(id => labels.get(id));
  example.splice(2, 0, center);
  example.push("เมนู");

  function choose(slot, id) {
    const next = [...draft];
    const previous = next.indexOf(id);
    if (previous >= 0) next[previous] = next[slot];
    next[slot] = id;
    setDraft(next);
    setMessage("");
  }

  async function save() {
    setBusy(true);
    try {
      await onSave(draft);
      setMessage("บันทึกเมนูลัดแล้ว");
    } catch {
      setMessage("บันทึกไม่สำเร็จ กรุณาลองอีกครั้ง");
    } finally {
      setBusy(false);
    }
  }

  return <section className="resident-panel shortcut-settings">
    <h2>เมนูลัดของฉัน</h2>
    <p>เลือกเมนูสำหรับ 3 ตำแหน่ง ปุ่ม “{center}” อยู่ตรงกลาง และปุ่ม “เมนู” อยู่ขวาสุด</p>
    <div className="rc-shortcut-demo" role="group" aria-label="ตัวอย่างแถบด้านล่าง" aria-live="polite">
      {example.map((label, i) => <span key={i}>{label}</span>)}
    </div>
    <fieldset disabled={busy}>
      {["ซ้ายสุด", "ซ้ายของปุ่ม" + center, "ขวาของปุ่ม" + center].map((label, index) =>
        <label key={label}>{label}
          <select value={draft[index]} onChange={event => choose(index, event.target.value)}>
            {choices.map(([id, name]) => <option key={id} value={id}>{id === "schedule" ? SCHEDULE_TITLE : name}</option>)}
          </select>
        </label>)}
      <div className="shortcut-actions">
        <button type="button" className="secondary-button" onClick={() => { setDraft(editableIds(BOTTOM_NAV[role])); setMessage("กดบันทึกเพื่อใช้ค่าเริ่มต้น"); }}>คืนค่าเริ่มต้น</button>
        <button type="button" className="primary-button" onClick={save}>{busy ? "กำลังบันทึก…" : "บันทึกเมนูลัด"}</button>
      </div>
    </fieldset>
    <div role="status">{message}</div>
  </section>;
}
