// Pure helpers for New admissions + Friday conference (kept separate for tests).
import { bangkokIsoDate, shiftIsoDate } from "./roundSchedule.js";

export const CASE_UNITS = ["Upper GI", "Colorectal", "HPB", "B&E", "Vascular", "Trauma"];
// Preserve existing database values; use the department label for forms and exports.
export const caseUnitLabel = (value) => value === "HPB" ? "HBP" : value;
export const CASE_SEXES = [["male", "ชาย"], ["female", "หญิง"], ["unspecified", "NA"]];
// Planned treatment, decided on the admission day. It replaces the visible case status;
// the old status value is still stored (hidden) so existing rows and old app versions keep working.
export const CASE_TYPES = [["conservative", "Non-operative"], ["operative", "Operative"]];
export const CASE_LIMITS = { diagnosis: 180, management: 1000, operation: 180, caption: 200, note: 2000 };
export const CASE_IMAGE_INPUT_TYPES = ["image/jpeg", "image/png", "image/webp"];
// Phone photos are often larger than 5 MB; they are re-encoded before upload,
// and the stored result must still be <= CASE_IMAGE_MAX_BYTES.
export const CASE_IMAGE_INPUT_MAX_BYTES = 20 * 1024 * 1024;
export const CASE_IMAGE_MAX_BYTES = 5 * 1024 * 1024;
export const CASE_IMAGE_MAX_EDGE = 2000;
export const CASE_IMAGE_QUALITY = 0.85;
export const CASE_MIN_ADMIT_DATE = "2020-01-01";
export const CASE_IMAGE_MAX_PER_SAVE = 10;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const labelOf = (pairs, value) => pairs.find(([key]) => key === value)?.[1] || value || "—";
export const caseSexLabel = (value) => labelOf(CASE_SEXES, value);
export const caseAgeLabel = (years) => years == null ? "NA" : `${years} ปี`;
export const caseTypeLabel = (value) => (value ? labelOf(CASE_TYPES, value) : "ยังไม่ระบุ");

export function caseTreatmentField(type) {
  if (type === "operative") return "operation";
  if (type === "conservative") return "management";
  return null;
}

// Older admissions can have saved treatment text without an assigned treatment type.
export function conferenceTreatmentField(row) {
  const typed = caseTreatmentField(row.treatment_type);
  if (typed) return typed;
  return !row.operation?.trim() && row.management?.trim() ? "management" : "operation";
}

// Do not save hidden drafts on new cases or erase historical fields on edits.
export function caseFormForSave(form, initial) {
  const field = caseTreatmentField(form.treatment_type);
  return {
    ...form,
    operation: field === "operation" ? String(form.operation ?? "").trim() : (initial?.operation ?? ""),
    management: field ? String(form.management ?? "").trim() : (initial?.management ?? ""),
  };
}

// Returns "" when the form is acceptable, otherwise a Thai message.
export function validateCaseForm(form, at = new Date(), { requireType = false, requireTreatmentDetail = false } = {}) {
  const date = String(form.admit_date || "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return "กรุณาเลือกวันที่รับ";
  const year = Number(date.slice(0, 4));
  if (year > 2400) return `ปีที่ใส่ (${year}) น่าจะเป็นปี พ.ศ. กรุณาใส่ปี ค.ศ. เช่น ${year - 543}`;
  if (date < CASE_MIN_ADMIT_DATE) return "วันที่รับต้องไม่เก่ากว่า 1 ม.ค. 2020";
  if (date > bangkokIsoDate(at)) return "วันที่รับต้องไม่เกินวันนี้";
  const age = Number(form.age_years);
  if (form.age_years !== null && (String(form.age_years ?? "").trim() === "" || !Number.isInteger(age) || age < 0 || age > 120)) return "กรอกอายุ 0–120 ปี หรือเลือก NA หากไม่ทราบอายุ";
  if (!CASE_SEXES.some(([key]) => key === form.sex)) return "กรุณาเลือกเพศ";
  const diagnosis = String(form.diagnosis || "").trim();
  if (!diagnosis) return "กรุณาระบุ Diagnosis";
  if (diagnosis.length > CASE_LIMITS.diagnosis) return `Diagnosis ต้องไม่เกิน ${CASE_LIMITS.diagnosis} ตัวอักษร`;
  if (String(form.management || "").length > CASE_LIMITS.management) return `Management ต้องไม่เกิน ${CASE_LIMITS.management} ตัวอักษร`;
  if (String(form.operation || "").length > CASE_LIMITS.operation) return `Operation ต้องไม่เกิน ${CASE_LIMITS.operation} ตัวอักษร`;
  if (!CASE_UNITS.includes(form.unit_name)) return "กรุณาเลือกหน่วย";
  if (requireType && !form.treatment_type) return "กรุณาเลือก Type (Non-operative หรือ Operative)";
  if (form.treatment_type && !CASE_TYPES.some(([key]) => key === form.treatment_type)) return "กรุณาเลือก Type ให้ถูกต้อง";
  if (requireTreatmentDetail) {
    const field = caseTreatmentField(form.treatment_type);
    if (field && !String(form[field] ?? "").trim()) return field === "operation" ? "กรุณาระบุ Operation" : "กรุณาระบุ Management";
  }
  if (!form.owner_id) return "กรุณาเลือก Owner (Resident)";
  return "";
}

// UI gating only; the RPCs enforce the same rules on the server.
export function canEditCase(user, row) {
  if (!user || !row || row.deleted_at) return false;
  if (user.role === "staff" || user.role === "admin") return true;
  return user.role === "resident" && (row.created_by === user.id || row.owner_id === user.id);
}
export function canDeleteCase(user, row) {
  if (!user || !row || row.deleted_at) return false;
  return user.role === "admin" || (user.role === "resident" && row.created_by === user.id);
}
export const canDeleteMedia = (user, media) => Boolean(user && media) && (user.role === "admin" || media.created_by === user.id);
export const canEditNote = (user, note) => Boolean(user && note) && note.author_id === user.id;
export const canDeleteNote = (user, note) => Boolean(user && note) && (user.role === "admin" || note.author_id === user.id);

// Monday..Friday of the week containing `iso`. Saturday maps to the same week,
// Sunday to the week that just ended (never an empty future week).
export function conferenceWeek(iso) {
  const ms = Date.parse(`${iso}T00:00:00Z`);
  if (Number.isNaN(ms)) return null;
  const day = new Date(ms).getUTCDay(); // 0 = Sunday
  const start = shiftIsoDate(iso, day === 0 ? -6 : 1 - day);
  return { start, end: shiftIsoDate(start, 4) };
}

// Friday conference window: everything admitted since the previous Friday
// through the Thursday before this meeting.
export function conferenceWindow(weekStart) {
  return { from: shiftIsoDate(weekStart, -3), to: shiftIsoDate(weekStart, 3) };
}

// Friday, Saturday and Sunday admissions belong to the following Friday meeting.
export function conferenceWeekForCase(iso) {
  const ms = Date.parse(`${iso}T00:00:00Z`);
  if (Number.isNaN(ms)) return null;
  const day = new Date(ms).getUTCDay();
  return conferenceWeek(shiftIsoDate(iso, day === 5 ? 3 : day === 6 ? 2 : day === 0 ? 1 : 0));
}

export function caseImagePath(caseId, fileId = crypto.randomUUID()) {
  if (!UUID.test(String(caseId || ""))) throw new Error("ไม่พบรหัสเคส");
  return `${String(caseId).toLowerCase()}/${fileId}.jpg`;
}

export function validateCaseImageFile(file) {
  if (!file) return "กรุณาเลือกภาพ";
  if (!CASE_IMAGE_INPUT_TYPES.includes(file.type)) return "รองรับเฉพาะภาพ JPEG, PNG หรือ WebP";
  if (!file.size) return "ไฟล์ภาพว่างเปล่า";
  if (file.size > CASE_IMAGE_INPUT_MAX_BYTES) return "ภาพต้องมีขนาดไม่เกิน 20 MB (ระบบจะย่อให้ไม่เกิน 5 MB ก่อนอัปโหลด)";
  return "";
}

// Splits a FileList into files to upload and Thai messages for the rest,
// numbered by position (file names are never echoed back).
export function splitCaseImageFiles(files, alreadyCount = 0) {
  const accepted = [];
  const rejected = [];
  [...(files || [])].forEach((file, index) => {
    const position = index + 1;
    const problem = validateCaseImageFile(file)
      || (alreadyCount + accepted.length >= CASE_IMAGE_MAX_PER_SAVE ? `เลือกได้ไม่เกิน ${CASE_IMAGE_MAX_PER_SAVE} ภาพต่อครั้ง` : "");
    if (problem) rejected.push({ position, message: `ภาพที่ ${position}: ${problem}` });
    else accepted.push(file);
  });
  return { accepted, rejected };
}

export function scaledSize(width, height, maxEdge = CASE_IMAGE_MAX_EDGE) {
  const longest = Math.max(width, height);
  if (longest <= maxEdge) return { width, height };
  const ratio = maxEdge / longest;
  return { width: Math.max(1, Math.round(width * ratio)), height: Math.max(1, Math.round(height * ratio)) };
}

export const isCaseConflict = (error) => /CASE_CONFLICT/.test(String(error?.message || error || ""));

export function caseErrorMessage(error) {
  const text = String(error?.message || error || "");
  if (isCaseConflict(error)) return "มีผู้อื่นแก้เคสนี้ไปแล้ว กรุณาโหลดข้อมูลล่าสุดแล้วลองใหม่";
  if (/Invalid treatment type/i.test(text)) return "Type ไม่ถูกต้อง กรุณาเลือก Non-operative หรือ Operative";
  if (/Treatment type is required/i.test(text)) return "กรุณาเลือก Type (Non-operative หรือ Operative)";
  if (/CONFERENCE_CONFLICT/.test(text)) return "มีผู้อื่นแก้รายการประชุมนี้ไปแล้ว ระบบโหลดรายการล่าสุดให้ กรุณาจัดอีกครั้ง";
  if (/cannot arrange the conference/i.test(text)) return "บัญชีนี้ไม่มีสิทธิ์จัดรายการประชุม";
  if (/Invalid date range/i.test(text)) return "ช่วงวันที่ไม่ถูกต้อง (วันเริ่มต้องไม่เกินวันสิ้นสุด และยาวไม่เกิน 63 วัน)";
  if (/unknown case/i.test(text)) return "รายการมีเคสที่ไม่พบหรือถูกลบไปแล้ว กรุณาโหลดใหม่";
  if (/cannot (edit|delete|change)/i.test(text)) return "บัญชีนี้ไม่มีสิทธิ์ทำรายการนี้";
  if (/Owner must be an active Resident/i.test(text)) return "Owner ต้องเป็น Resident ที่ยังใช้งานอยู่";
  if (/not found/i.test(text)) return "ไม่พบเคสหรือรายการนี้ อาจถูกลบไปแล้ว";
  return text || "ทำรายการไม่สำเร็จ";
}
