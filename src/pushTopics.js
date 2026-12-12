const programmes = {
  monthly: "หน่วยประกาศผลประเมินรายเดือน",
  epa_request: "มีคำขอ EPA/PBA ใหม่ถึงฉัน",
  epa_reminder: "คำขอ EPA/PBA รอฉันประเมินครบ 24 ชั่วโมง",
  epa_result: "Staff ประเมิน EPA/PBA ของฉันเสร็จแล้ว",
  friday_qr: "เปิดสแกนเช็กชื่อ Friday Conference",
  grand_7: "ก่อน Grand Round 7 วัน",
  grand_3: "ก่อน Grand Round 3 วัน",
};
const topics = {
  resident: ["monthly","epa_result","friday_qr","grand_7","grand_3"],
  staff: ["epa_request","epa_reminder","friday_qr","grand_7","grand_3"],
  admin: ["grand_7","grand_3"],
};
export function pushOptions(role) {
  return (topics[role] || []).map(key=>({key,label:programmes[key]}));
}
export function suggestedTopics(role) {
  return role==="resident"?["monthly"]:role==="staff"?["epa_request"]:["grand_3"];
}
export function orderedTopics(role,values) {
  return (topics[role] || []).filter(t=>values.includes(t));
}
export function savedPushChoices(user) {
  try {
    const saved=JSON.parse(localStorage.getItem("rc-push-choices:"+user.id+":"+user.role));
    if(Array.isArray(saved))return orderedTopics(user.role,saved);
  } catch { /* storage may be unavailable in private browsing */ }
  return suggestedTopics(user.role);
}
export function rememberPushChoices(user,values) {
  try {localStorage.setItem("rc-push-choices:"+user.id+":"+user.role,JSON.stringify(values));} catch { /* server settings still apply */ }
}
