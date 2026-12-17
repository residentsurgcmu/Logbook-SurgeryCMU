export function canCancelPendingInvite(account, row) {
  return Boolean(account && account.role !== "admin" && row?.sent_at &&
    !row.activated_at && !row.prior_auth_sign_in && row.mail_status !== "sending");
}

export function inviteState(row) {
  if (!row) return { key: "unknown", label: "ไม่ทราบสถานะ", resend: false };
  if (row.activated_at) return { key: "activated", label: "เปิดใช้งานแล้ว", resend: false };
  if (row.mail_status === "rate_limited") return { key: "failed", label: "ส่งล่าสุดไม่สำเร็จ · ถึงขีดจำกัด", resend: true };
  if (row.mail_status === "failed") return { key: "failed", label: "ส่งล่าสุดไม่สำเร็จ", resend: true };
  if (row.mail_status === "sending") return { key: "unknown", label: "กำลังส่งหรือรอยืนยันผล", resend: true };
  if (row.mail_status === "unknown") return { key: "unknown", label: "ยังไม่ยืนยันผลการส่งล่าสุด", resend: true };
  if (row.sent_at) return { key: "sent", label: "ส่งคำเชิญแล้ว", resend: true };
  if (row.prior_auth_sign_in) return { key: "unknown", label: "ยังไม่ยืนยันการเข้าใช้งาน", resend: true };
  return { key: "pending", label: "ไม่มีประวัติการส่งคำเชิญ", resend: true };
}

export function accountProvisionMessage(result) {
  if (result.invitationSent) return "ส่งคำเชิญเปิดบัญชีแล้ว";
  if (result.linkedExistingAccount) {
    if (result.setupMailStatus === "sent") return "ผูกบัญชีเดิมแล้ว และส่งลิงก์ตั้งรหัสผ่านแล้ว";
    if (result.setupMailStatus === "rate_limited") return "ผูกบัญชีเดิมแล้ว แต่ส่งอีเมลไม่สำเร็จเพราะถึงขีดจำกัด กรุณารอแล้วกดส่งซ้ำจากรายชื่อบัญชี";
    if (result.setupMailStatus === "failed") return "ผูกบัญชีเดิมแล้ว แต่ส่งอีเมลไม่สำเร็จ กดส่งซ้ำได้จากรายชื่อบัญชี";
    return "ผูกบัญชีเดิมแล้ว แต่ยังยืนยันผลการส่งอีเมลไม่ได้ กรุณาตรวจในรายชื่อบัญชี";
  }
  return result.alreadyProvisioned ? "บัญชี Staff พร้อมใช้งานตามสิทธิ์เดิม" : "บันทึกสิทธิ์บัญชีแล้ว";
}

export function inviteGuidance(row) {
  if (row?.activated_at) return "เคยเปิดใช้งานแล้ว หากลืมรหัสผ่าน ให้ใช้ลิงก์ลืมรหัสผ่านจากหน้าเข้าสู่ระบบ";
  if (row?.mail_status === "sending") return "ยังรอผลการส่ง รออย่างน้อย 1 นาทีแล้วโหลดสถานะใหม่ ตรวจสอบกับผู้รับก่อนส่งซ้ำ";
  if (row?.mail_status === "rate_limited") return "ถึงขีดจำกัดการส่งอีเมล รอให้ระบบเปิดรับอีกครั้งก่อนส่งซ้ำ";
  switch (inviteState(row).key) {
    case "failed": return "การส่งล่าสุดไม่สำเร็จ ตรวจสอบอีเมลกับเจ้าของบัญชีก่อนส่งลิงก์ใหม่";
    case "sent": return "ระบบรับคำขอส่งแล้ว แต่ยังยืนยันไม่ได้ว่าอีเมลถึงผู้รับ ให้ตรวจอีเมลขยะและที่อยู่ก่อนส่งซ้ำ ลิงก์ใหม่ใช้ตั้งรหัสผ่าน";
    case "pending": return "มีบัญชี แต่ไม่พบประวัติส่งคำเชิญ ตรวจสอบกับเจ้าของบัญชีก่อนส่งลิงก์ตั้งรหัสผ่าน";
    default: return "ยังยืนยันสถานะไม่ได้ โหลดข้อมูลใหม่และสอบถามผู้รับก่อนตัดสินใจส่งซ้ำ";
  }
}
