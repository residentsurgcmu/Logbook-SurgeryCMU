import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {PDFDocument} from "pdf-lib";
import {createMonthlySheetPdf} from "../src/monthlySheetPdf.js";
import {emptyMonthlySheet, incidentList, monthlyDraft, sheetProgress} from "../src/monthlySheet.js";

test("a returned older sheet keeps its evidence and requires the evaluator to classify and date it", () => {
  const scores = Array(20).fill(4); scores[7]=1;
  const old={scores,logs:["ครบ","ครบ"],absent_days:0,red_flag:true,evidence:{8:"บันทึกเดิม",red_flag:"อธิบายเหตุการณ์เดิม"}};
  const draft=monthlyDraft(old);
  assert.equal(sheetProgress(draft)[0].done,false);
  assert.deepEqual(draft.evidence[8],{date:"",text:"บันทึกเดิม"});
  assert.equal(draft.evidence.flags,null);
  assert.equal(sheetProgress(draft)[5].done,false);
  assert.deepEqual(incidentList(old).map(note=>note.text),["บันทึกเดิม","อธิบายเหตุการณ์เดิม"]);
  assert.equal(sheetProgress(emptyMonthlySheet()).filter(p=>p.done).length,0);
});

test("large signed forms produce two A4 pages and retain full private narratives inside the PDF", async t => {
  t.mock.method(globalThis,"fetch",async path => new Response(await readFile(new URL("../public"+path,import.meta.url))));
  const note={date:"2026-11-12",text:"ทดสอบเหตุการณ์ระหว่างปฏิบัติงาน ".repeat(30)};
  const evidence={version:2,flags:{},strength:"จุดเด่น ".repeat(90),growth:"การพัฒนา ".repeat(90)};
  for(let i=1;i<=20;i++) evidence[i]=note;
  for(let i=1;i<=6;i++) evidence.flags["6."+i]=note;
  const sheet={scores:Array(20).fill(1),logs:["ไม่ครบ","ครบ"],red_flag:true,absent_days:1,evidence};
  const context={resident:"แพทย์ตัวอย่าง",evaluator:"อาจารย์ตัวอย่าง",institution:"สถาบันตัวอย่าง",monthLabel:"พฤศจิกายน 2569",signedAt:"2026-12-01T09:20:00Z",external:true};
  const pdf=await PDFDocument.load(await (await createMonthlySheetPdf(sheet,context)).arrayBuffer());
  assert.equal(pdf.getPageCount(),2);
  for(const page of pdf.getPages()) assert.deepEqual(page.getSize(),{width:595.28,height:841.89});
  assert.equal(pdf.catalog.lookup(pdf.context.obj("Names")).lookup(pdf.context.obj("EmbeddedFiles")).lookup(pdf.context.obj("Names")).size(),2);
  await assert.rejects(createMonthlySheetPdf(sheet,{...context,signedAt:null}),/UNSIGNED/);
});
