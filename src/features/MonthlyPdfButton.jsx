import React, {useState} from "react";
import {electiveMonth} from "../electiveFeedback";

export default function MonthlyPdfButton({sheet, context}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (!sheet || !context.signedAt) return null;
  async function save() {
    setBusy(true); setError("");
    try {
      const {downloadMonthlySheetPdf} = await import("../monthlySheetPdf");
      await downloadMonthlySheetPdf(sheet, {...context, monthLabel: electiveMonth(context.month)});
    } catch {
      setError("สร้าง PDF ไม่สำเร็จ กรุณาลองดาวน์โหลดอีกครั้ง");
    } finally { setBusy(false); }
  }
  return <div><button type="button" className="secondary-button" disabled={busy} onClick={save}>
    {busy ? "กำลังสร้าง PDF…" : context.kind === "accept" ? "ดาวน์โหลดใบรับรองค่าเฉลี่ย (PDF)" : "ดาวน์โหลดใบที่เซ็นชื่อ (PDF 2 หน้า)"}</button>
    {error && <p role="alert">{error}</p>}</div>;
}
