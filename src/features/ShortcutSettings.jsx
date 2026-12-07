import React, { useState } from "react";
import { BOTTOM_NAV, shortcutOptions } from "../navGroups";

const editableIds = items => [items[0][0], items[1][0], items[3][0]];

export default function ShortcutSettings({ role, nav, current, onSave }) {
  const [draft, setDraft] = useState(() => editableIds(current));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const choices = shortcutOptions(role, nav);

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
    <p>เลือกเมนูสำหรับ 3 ตำแหน่ง ปุ่มสแกนอยู่ตรงกลาง และปุ่มเพิ่มเติมอยู่ขวาสุด</p>
    <fieldset disabled={busy}>
      {["ซ้ายสุด", "ซ้ายของปุ่มสแกน", "ขวาของปุ่มสแกน"].map((label, index) =>
        <label key={label}>{label}
          <select value={draft[index]} onChange={event => choose(index, event.target.value)}>
            {choices.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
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
