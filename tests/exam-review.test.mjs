import test from "node:test";
import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import { readReviewFile, reviewRows } from "../src/examReview.js";
import { inspectManagedXlsx } from "../src/managedExamZip.js";

const part = { part_id:"a", name:"A", mpl:{1:1}, max_score:10 };
const r = { resident_id:"r", reference_name:"Test", pgy_at_exam:1 };
const snapshot = { parts:[part], roster:[r], cells:[{resident_id:"r",part_id:"a",value_state:"scored",score:0}] };
test("local comparison checks cached sums, preserves zero and distinguishes absence",async()=>{
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet("ผลรวมคะแนน");
  sheet.addRow(["Resident 1","A (1)"]);
  [0,null,"-",{formula:"3-1",result:2},{formula:"3-1",result:9},{formula:"SUM(B2)",result:0}]
    .forEach((v,i)=>sheet.addRow([i ? "Other"+i : "1. นพ. Test",v]));
  const bytes = await book.xlsx.writeBuffer();
  const source = await readReviewFile(new File([bytes],"test.xlsx"),snapshot);
  assert.deepEqual(source.rows.map(x=>x.values[0].x),[0,"ขาด","ขาด",2,"ตรวจสูตร","ตรวจสูตร"]);
  assert.equal(reviewRows(snapshot,source)[0].values[0].difference,false);
  await assert.rejects(inspectManagedXlsx(bytes,"test.xlsx"));
});
test("same score never resolves identity, links must be unique and within year",()=>{
  const row = {year:1,label:"Alias",n:2,values:[{x:0}]};
  const compare = (rows, links)=>reviewRows(snapshot,{summary:true,rows},links);
  assert.equal(compare([row])[0].identity,true);
  assert.equal(compare([row],{2:"r"})[0].identity,false);
  assert.equal(compare([{...row,year:2}],{2:"r"})[0].identity,true);
  assert.ok(compare([row,{...row,n:3}],{2:"r",3:"r"}).every(x=>x.identity));
});
