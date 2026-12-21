// The same ordered identifiers are available in the encrypted records and the agenda.
// This checksum detects accidental mix-ups. It is not an authorization mechanism.
export async function agendaDigest(day, entries) {
  const bytes = new TextEncoder().encode(JSON.stringify([day, entries]));
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, "0")).join("");
}

export function orderedEntries(rows) {
  return rows.map(r => [r.id, r.case_code]);
}

export function exportProblem(rows, room) {
  if (!rows.length) return "ยังไม่มีเคสในวาระ";
  if (rows.length > 50) return "เกิน 50 เคสต่อไฟล์ ใช้การส่งออกเดิมแบบแบ่งชุดและค้นด้วย ADM";
  if (new Set(rows.map(r => r.id)).size !== rows.length ||
      new Set(rows.map(r => r.case_code)).size !== rows.length ||
      rows.some(r => !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(r.id) || !/^ADM-\d{5}$/.test(r.case_code)))
    return "รหัสเคสซ้ำหรือไม่ครบ กรุณาตรวจรายการ";
  if (room?.presenting && (room.caseIds.length !== rows.length || rows.some((r,i) => room.caseIds[i] !== r.id)))
    return "รอบที่กำลังนำเสนอมีลำดับต่างจากวาระ ใช้ ADM หรือเริ่มรอบใหม่ด้วยวาระล่าสุด";
  return "";
}

export async function attachAgenda(batch, keyId, day, rows) {
  if (exportProblem(rows) || !keyId || batch?.format !== "rc-hn-prod-v1" || batch.type !== "bundle" ||
      batch.keyId !== keyId || !Array.isArray(batch.records) || batch.records.length !== rows.length ||
      !batch.records.every((r,i) => r?.caseUuid === rows[i].id && r.caseId === rows[i].case_code &&
        r.keyId === keyId && r.type === "record" && r.format === batch.format &&
        typeof r.ciphertext === "string" && /^[A-Za-z0-9+/]{512}$/.test(r.ciphertext)))
    throw new Error("Incomplete or mismatched agenda export");
  const digest = await agendaDigest(day, orderedEntries(rows));
  return {...batch, agenda: {version:1, day, digest, exportedAt:new Date().toISOString()}};
}
