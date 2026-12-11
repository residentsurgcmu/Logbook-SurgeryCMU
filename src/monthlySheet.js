import { documentScale, items, redFlagLabels, sections } from "./monthlyAssessment.js";

export const flagCode = index => "6." + (index + 1);
export const scoreNumber = (section, index) => (section + 1) + "." + (index - sections[section].start + 1);
export const dayLabel = day => day
  ? new Intl.DateTimeFormat("th-TH", {dateStyle: "medium", timeZone: "UTC"}).format(new Date(day))
  : "";
export const signedLabel = stamp => stamp
  ? new Intl.DateTimeFormat("th-TH", {dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Bangkok"}).format(new Date(stamp))
  : "";

export function emptyMonthlySheet() {
  return {scores: Array(items.length).fill(""), logs: ["", ""], absent_days: "", red_flag: false,
    evidence: {version: 2, flags: null, strength: "", growth: ""}};
}

// Older signed sheets have narrative evidence but do not specify a flag category.
export function monthlyDraft(stored) {
  if (!stored) return emptyMonthlySheet();
  const old = stored.evidence || {};
  const evidence = {...old, version: 2, flags: old.flags ?? (stored.red_flag ? null : {})};
  for (const [key, value] of Object.entries(old)) {
    if (/^\d+$/.test(key) && typeof value === "string") evidence[key] = {date: "", text: value};
  }
  return {...stored, evidence};
}

function eventComplete(note) {
  return Boolean(note?.date && /^\d{4}-\d{2}-\d{2}$/.test(note.date) && note.text?.trim());
}
export function sheetProgress(sheet) {
  const progress = sections.map(({start, end}) => {
    const group = sheet.scores.slice(start, end);
    const count = group.filter(n => Number.isInteger(n) && n >= 1 && n <= 5).length;
    return {count, total: end - start, done: count === end - start &&
      group.every((score, i) => score !== 1 || eventComplete(sheet.evidence[start + i + 1]))};
  });
  const count = sheet.logs.filter(v => documentScale.has(v)).length;
  const flags = sheet.evidence.flags;
  const selected = Object.keys(flags || {});
  const days = Number(sheet.absent_days);
  const done = sheet.absent_days !== "" && Number.isInteger(days) && days >= 0 && days <= 31 &&
    flags != null && sheet.red_flag === Boolean(selected.length) && selected.every(key => eventComplete(flags[key]));
  return [...progress, {count, total: 2, done: count === 2}, {count: selected.length, done}];
}
export function incidentList(sheet) {
  const notes = [];
  function append(number, label, entry) {
    notes.push({number, label, date: entry?.date || "", text: typeof entry === "string" ? entry : entry?.text || ""});
  }
  sections.forEach(({start, end}, group) => {
    for (let i = start; i < end; i++) {
      if (sheet.scores[i] === 1) append(scoreNumber(group, i), "คะแนน 1", sheet.evidence?.[i + 1]);
    }
  });
  redFlagLabels.forEach((_, i) => {
    const key = flagCode(i);
    if (sheet.evidence?.flags?.[key]) append(key, "Red flag", sheet.evidence.flags[key]);
  });
  if (sheet.red_flag && !Object.keys(sheet.evidence?.flags || {}).length && sheet.evidence?.red_flag)
    append("", "Red flag · ใบเดิมไม่ได้ระบุข้อ", sheet.evidence.red_flag);
  return notes;
}
