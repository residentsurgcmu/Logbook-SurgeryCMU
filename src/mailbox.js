import { supabase } from "./supabase";

export const mailboxPages = {
  home:"หน้าแรก", myspace:"My Space", cases:"เคสรับใหม่", conference:"ประชุมวันศุกร์", calendar:"ปฏิทินกิจกรรม",
  schedule:"คิว OR / Rotation / เวรวันนี้", videos:"คลังวิดีโอ", attendance:"เช็กชื่อประชุม", request:"ส่งแบบประเมิน",
  pending:"รอประเมิน", scan:"สแกน QR", dashboard:"ภาพรวม EPA / PBA", qr:"QR ของฉัน", history:"ประวัติการประเมิน",
  exams:"ผลสอบ", notifications:"การแจ้งเตือน", shortcuts:"เมนูลัด", accounts:"บัญชีที่เชื่อมต่อ",
};
export const mailboxCategories = { access:"บัญชีและการเข้าใช้", assessment:"การประเมิน", schedule:"ตารางและกิจกรรม", other:"การใช้งานอื่น ๆ" };
export const mailboxStates = { sent:"ส่งแล้ว", claimed:"รับเรื่องแล้ว", closed:"ปิดเรื่อง" };

export async function mailboxRequest(action, thread = null, data = {}) {
  const response = await supabase.rpc("rc_mailbox", {p_action:action, p_thread:thread, p_data:data});
  if (response.error) throw response.error;
  return response.data;
}
export function mailboxError(error) {
  return ({
    MAILBOX_UNAVAILABLE:"เปิดเรื่องนี้ไม่ได้", MAILBOX_CLOSED:"เรื่องนี้ปิดแล้ว",
    MAILBOX_ASSIGNEE:"เฉพาะผู้รับผิดชอบจึงจะตอบหรือปิดเรื่องได้",
  })[error?.message] || "โหลดหรือบันทึกไม่สำเร็จ กรุณาลองอีกครั้ง";
}
