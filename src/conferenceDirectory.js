export function conferenceDirectory(rawAttendance, directory) {
  const ids = directory?.testIds;
  if (!Array.isArray(ids) || !ids.length || ids.some(id => typeof id !== "string" || !id.trim())) {
    throw new Error("ตรวจสอบรายชื่อบัญชีทดสอบไม่ได้ กรุณาโหลดข้อมูลใหม่");
  }
  const testIds = new Set(ids);
  return { testIds, rawAttendance, attendance: rawAttendance.filter(row => !testIds.has(row.user_id)) };
}
