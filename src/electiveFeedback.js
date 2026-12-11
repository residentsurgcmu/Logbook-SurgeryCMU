export const electiveStages = {
  invited: "รออาจารย์ตอบ", returned: "ส่งคืนให้แก้ไข", submitted: "รอตรวจรับ",
  accepted: "รอประกาศ", published: "ประกาศแล้ว", revoked: "ถอนคำเชิญแล้ว",
};
const messages = {
  ADMIN_ONLY: "เฉพาะ Admin ที่มีสิทธิ์ใช้งานเท่านั้น",
  LINK: "ลิงก์นี้หมดอายุ ถูกแทนที่ หรือส่งใบประเมินแล้ว หากยังประเมินไม่เสร็จ กรุณาขอลิงก์ใหม่จากฝ่ายการศึกษา",
  CODE: "รหัสไม่ตรง หมดอายุ หรือใช้ครบจำนวนครั้งแล้ว ตรวจรหัสล่าสุดหรือขอรหัสใหม่",
  SESSION: "หมดเวลายืนยันอีเมล กรุณาขอรหัสใหม่ คะแนนที่กรอกยังอยู่ในหน้านี้",
  WAIT: "โปรดรอ 1 นาทีก่อนขอรหัสอีกครั้ง และตรวจกล่องจดหมายขยะด้วย",
  LIMIT: "ขอรหัสครบจำนวนครั้งของคำเชิญนี้แล้ว กรุณาติดต่อฝ่ายการศึกษาให้ออกลิงก์ใหม่",
  CODE_MAIL: "ยังยืนยันการส่งรหัสไม่ได้ โปรดตรวจอีเมล หรือรอ 1 นาทีแล้วขอรหัสอีกครั้ง",
  STALE: "ใบนี้ถูกอัปเดตแล้ว กรุณาโหลดรายการล่าสุดก่อนทำต่อ",
  COMMITTEE: "ใบนี้พบ Red flag ต้องให้คณะกรรมการพิจารณาตามเกณฑ์ประจำเดือน",
  RUBRIC: "กรุณาตรวจผลตามเกณฑ์ประจำเดือนอีกครั้ง",
  TOO_LARGE: "บันทึกเหตุการณ์ยาวเกินไป กรุณาย่อข้อความก่อนส่ง",
  STAGE: "สถานะใบประเมินเปลี่ยนแล้ว กรุณาโหลดรายการล่าสุด",
  DUPLICATE: "มีคำเชิญของผู้ประเมินสำหรับรอบนี้แล้ว ตรวจรายการเดิมหรือออกลิงก์ใหม่",
  INVALID_RESIDENT: "บัญชี Resident ที่เลือกยังไม่พร้อมใช้งาน",
  INVALID: "กรุณาตรวจข้อมูลที่กรอกและลองอีกครั้ง",
};
export function electiveMessage(error) {
  return messages[error?.message] || "เชื่อมต่อไม่สำเร็จ กรุณาลองอีกครั้ง";
}
export function invitationFromHash(hash) {
  const fields = new URLSearchParams(hash.replace(/^#/, ""));
  const id = fields.get("id"), key = fields.get("key");
  return /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id || "") && /^[0-9a-f]{64}$/.test(key || "") ? { id, key } : null;
}
const dateFormat = new Intl.DateTimeFormat("th-TH", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
export function electiveDates(start, end) {
  const print = day => dateFormat.format(new Date(day));
  return print(start) + " – " + print(end);
}

const monthFormat = new Intl.DateTimeFormat("th-TH", { month: "long", year: "numeric", timeZone: "UTC" });
export const electiveMonth = date => monthFormat.format(new Date(date));
