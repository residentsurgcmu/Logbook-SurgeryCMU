// Only the raw scores and MPL are documented for this sitting.
// Remove this exception once Education confirms the maxima and RC is corrected.
export function rawScoresOnly(row) {
  return row.exam_type === "xray_anatomy" && row.exam_date === "2026-10-09";
}

export function publishedScore(row) {
  return rawScoresOnly(row) || row.max_score == null ? String(row.score) : `${row.score} / ${row.max_score}`;
}
