// Keep the exercise out of published manifests and exports. All identifiers are fictional.
export function practiceRows(data, mode = "mixed") {
  if (mode === "empty") return [];
  const rows = data.parts.map(([name, state, value, max, mpl], i) => {
    const value_state = mode === "absent" ? "absent" : mode === "mixed" ? state : "scored";
    const score = value_state !== "scored" ? null : mode === "fail" && !i ? 0 : mode === "mixed" ? value : mpl;
    return {
      exam_id:"TEST", revision_id:"TEST-1", resident_id:"DEMO", reference_name:"ผู้สอบจำลอง",
      title:"[TEST] X-ray & Anatomy · ข้อมูลจำลอง", academic_year:data.year, exam_date:data.date,
      pgy_at_exam:data.pgy, part_id:"TEST-"+(i+1), part_sort_order:i+1, part_name:name,
      max_score:max, mpl, value_state, score, outcome:score == null ? null : score >= mpl ? "pass" : "fail"
    };
  });
  const failed = rows.filter(r=>r.outcome==="fail").map(r=>r.part_id);
  const status = rows.some(r=>r.value_state!=="scored") ? "incomplete" : failed.length ? "failed_some" : "all_passed";
  return rows.map(row=>({...row, overall:{status, failed_part_ids:failed}}));
}
