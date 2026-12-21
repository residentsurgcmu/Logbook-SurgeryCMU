import test from "node:test";
import assert from "node:assert/strict";
import { attachAgenda, orderedEntries, agendaDigest, exportProblem } from "../src/fridayExport.js";
const day = "2026-12-25", keyId = "a".repeat(64), format="rc-hn-prod-v1";
const fixtures = n=>Array.from({length:n},(_,i)=>({id:crypto.randomUUID(),case_code:"ADM-"+String(99000-i)}));
const batch = rows=>({format,type:"bundle",keyId,records:rows.map(r=>({
  format,type:"record",keyId,caseId:r.case_code,caseUuid:r.id,ciphertext:"A".repeat(512),revision:1
}))});
test("35 agenda entries retain their own order, not code or export selection order", async()=>{
  const rows=fixtures(35), file=await attachAgenda(batch(rows),keyId,day,rows);
  assert.equal(file.agenda.digest,await agendaDigest(day,orderedEntries(rows)));
  assert.notEqual(file.agenda.digest,await agendaDigest(day,orderedEntries([...rows].reverse())));
  assert.notEqual(file.agenda.digest,await agendaDigest("2027-01-01",orderedEntries(rows)));
  assert.notEqual(file.agenda.digest,await agendaDigest(day,orderedEntries(rows.slice(1))));
});
test("refuse missing, swapped, extra, wrong-key or mislabeled records",async()=>{
  const rows=fixtures(3);
  for(const wrong of [rows.slice(1), [...rows].reverse(), [...rows,rows[0]], rows.map(r=>({...r,case_code:"ADM-00001"}))])
    await assert.rejects(attachAgenda(batch(wrong),keyId,day,rows));
  await assert.rejects(attachAgenda(batch(rows),"other",day,rows));
});
test("reject duplicates, empty, oversized or conflicting live order",()=>{
  const rows=fixtures(50);
  assert.equal(exportProblem(rows,{presenting:true,caseIds:rows.map(r=>r.id)}),"");
  for(const invalid of [[],fixtures(51),[rows[0],rows[0]]]) assert.ok(exportProblem(invalid));
  assert.ok(exportProblem(rows,{presenting:true,caseIds:rows.map(r=>r.id).reverse()}));
});
