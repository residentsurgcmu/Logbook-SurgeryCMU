import { inspectReviewXlsx, XLSX_LIMITS } from "./managedExamZip.js";
import { loadManagedExcel, SHEETS } from "./managedExamExcel.js";

export function letter(n) {
  return n > 26 ? letter(Math.floor((n - 1) / 26)) + letter((n - 1) % 26 + 1) : String.fromCharCode(64 + n);
}
const clean = s => String(s ?? "").normalize("NFC").trim().toLowerCase().replace(/\s/g, "");
const person = s => clean(s).replace(/^\d+[.)-]?/, "").replace(/^(?:นายแพทย์|แพทย์หญิง|นพ\.|พญ\.)/, "");
const key = s => clean(s).replace("vascular", "vas");
function requireSheet(ok, message) { if (!ok) throw new Error(message); }
function plain(cell) {
  const v = cell.value;
  if (v == null || typeof v === "string" || typeof v === "number") return v;
  if (v.richText) return v.richText.map(t => t.text).join("");
  throw new Error("รูปแบบเซลล์ไม่รองรับที่ " + cell.address);
}
function value(cell, status, summary) {
  let x = cell.value;
  const formula = x?.formula;
  if (formula) {
    // Only verify sums/differences of decimal literals. Never execute workbook code.
    const text = formula.replace(/\s/g, "");
    if (!/^[+-]?\d+(?:\.\d+)?(?:[+-]\d+(?:\.\d+)?)*$/.test(text) || !Number.isFinite(x.result)) return "ตรวจสูตร";
    const total = text.match(/[+-]?\d+(?:\.\d+)?/g).reduce((sum, term) => sum + Number(term), 0);
    if (Math.abs(total - x.result) > 1e-8) return "ตรวจสูตร";
    x = x.result;
  }
  if (status && x != null && x !== "") return "สถานะซ้ำ";
  if (x == null || x === "" || (summary && x === "-")) return status || (summary ? "ขาด" : "ว่าง");
  return Number.isFinite(x) ? x : "ตรวจค่า";
}
function readSummary(s, parts) {
  const rows = [], criteria = [], years = new Set();
  let year, order;
  s.eachRow(row => {
    const label = String(plain(row.getCell(1)) ?? "").trim();
    const head = label.match(/^Resident\s*([1-4])$/i);
    if (head) {
      year = +head[1];
      requireSheet(!years.has(year), "หัวชั้นปีซ้ำที่แถว " + row.number);
      years.add(year);
      order = parts.map((_, i) => {
        const c = row.getCell(i + 2), m = String(plain(c)).match(/^(.+?)\s*\(([\d.]+)\)\s*$/);
        const part = parts.find(p => m && key(p.name) === key(m[1]));
        requireSheet(part && Number.isFinite(+m[2]), "ตรวจชื่อส่วนสอบและ MPL ที่ " + c.address);
        criteria.push({ year, part, ref:c.address, excel:+m[2], saved:part.mpl[year] });
        return part;
      });
      requireSheet(new Set(order).size === parts.length, "ส่วนสอบซ้ำในแถว " + row.number);
      return;
    }
    requireSheet(year && person(label), "ตรวจชื่อหรือหัวชั้นปีที่ A" + row.number);
    rows.push({ n:row.number, year, label, values: parts.map(p => {
      const c = row.getCell(order.indexOf(p) + 2);
      return { ref:c.address, x:value(c, null, true), formula:!!c.value?.formula };
    }) });
  });
  requireSheet(s.columnCount === parts.length + 1, "จำนวนคอลัมน์ไม่ตรงกับส่วนสอบ");
  return { rows, criteria, summary:true, sheet:s.name };
}
function readTemplate(book, snapshot) {
  const [s, criteriaSheet, info] = SHEETS.map(n => book.getWorksheet(n));
  const { exam, parts } = snapshot;
  requireSheet(s && criteriaSheet && info && plain(info.getCell("B3")) === exam.exam_id &&
    plain(info.getCell("B4")) === exam.revision_id, "กรุณาเลือกแม่แบบของการสอบและฉบับนี้");
  const criteria = [], rows = [];
  parts.forEach((part, i) => {
    const r = criteriaSheet.getRow(i + 2);
    requireSheet(plain(r.getCell(1)) === part.part_id && plain(s.getCell(1, 4 + i * 2)) === part.name + " · คะแนน" &&
      plain(s.getCell(1, 5 + i * 2)) === part.name + " · สถานะ", "ลำดับส่วนสอบไม่ตรงกับแม่แบบ");
    for (const year of [0,1,2,3,4]) {
      const c = r.getCell(5 + year);
      criteria.push({ part, year, ref:c.address, excel:plain(c), saved:year ? part.mpl[year] : part.max_score });
    }
  });
  requireSheet(s.columnCount === 3 + parts.length * 2 && criteriaSheet.actualRowCount === parts.length+1, "จำนวนส่วนสอบไม่ตรงกับแม่แบบ");
  s.eachRow(row => {
    if (row.number === 1) return;
    rows.push({ n:row.number, id:plain(row.getCell(1)), label:String(plain(row.getCell(2)) ?? ""), year:Number(plain(row.getCell(3))),
      values:parts.map((_, i) => {
        const c = row.getCell(4+i*2), st = row.getCell(5+i*2), status = plain(st);
        return { ref:status ? st.address : c.address, formula:!!c.value?.formula,
          x:value(c, status === "ขาดสอบ" ? "ขาด" : status === "ยังไม่สอบ" ? "รอ" : status ? "ตรวจสถานะ" : null, false) };
      }) });
  });
  return { sheet:s.name, rows, criteria, version:plain(info.getCell("B5")) };
}
export async function readReviewFile(file, snapshot) {
  requireSheet(file.size <= XLSX_LIMITS.file, "ไฟล์ต้องไม่เกิน 5 MB");
  const bytes = await inspectReviewXlsx(await file.arrayBuffer(), file.name);
  const Excel = await loadManagedExcel();
  const book = new Excel.Workbook();
  // Summary workbooks may style all 16,384 columns. Ignore formatting, never expand these ranges.
  await book.xlsx.load(bytes, {ignoreNodes:["cols","dataValidations","conditionalFormatting","drawing","hyperlinks"]});
  const sheet = book.getWorksheet("ผลรวมคะแนน");
  const data = sheet ? readSummary(sheet, snapshot.parts) : readTemplate(book, snapshot);
  requireSheet(data.rows.length > 0, "ไม่พบแถวข้อมูล");
  const hash = [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))].map(b=>b.toString(16).padStart(2,"0")).join("");
  return { ...data, name:file.name, history:(snapshot.review_sources || []).filter(x=>x.hash === hash) };
}

export function reviewRows({roster,parts,cells}, source, links = {}) {
  const index = new Map(cells.map(c => [c.resident_id + "/" + c.part_id, c]));
  const used = new Set(), out = [];
  function append(r, row) {
    const values = parts.map((p, i) => {
      const cell = r && index.get(r.resident_id + "/" + p.part_id);
      const saved = !r ? "—" : cell?.value_state === "scored" ? cell.score :
        cell?.value_state === "absent" ? "ขาด" : cell?.value_state === "awaiting" ? "รอ" : "?";
      const input = row?.values[i], missing = r && (saved === "?" || saved === "รอ" || p.mpl[r.pgy_at_exam] == null || !p.max_score);
      const difference = !!(r && input && saved !== input.x);
      return { ...input, saved, missing, difference, type:difference ? typeof saved === "number" && typeof input.x === "number" ? "score" : "status" : null,
        low:cell?.outcome === "fail" };
    });
    out.push({ r, row, year:r?.pgy_at_exam ?? row?.year, values, identity:!!source && (!r || !row), manual:!!(row && links[row.n]) });
  }
  if (source) {
    const candidates = source.rows.map(row => {
      const matches = roster.filter(r => r.pgy_at_exam === row.year && (links[row.n] ? links[row.n] === r.resident_id :
        source.summary ? person(r.reference_name) === person(row.label) :
        r.resident_id === row.id && clean(r.reference_name) === clean(row.label)));
      return matches.length === 1 ? matches[0] : null;
    });
    source.rows.forEach((row,i) => {
      const match = candidates[i], r = match && candidates.indexOf(match) === candidates.lastIndexOf(match) ? match : null;
      if (r) used.add(r);
      append(r, row);
    });
  }
  roster.filter(r => !used.has(r)).sort((a,b)=>a.pgy_at_exam-b.pgy_at_exam).forEach(r=>append(r,null));
  return out;
}
