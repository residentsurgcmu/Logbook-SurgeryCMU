export const ROUND_HISTORY_TYPES = [
  ["all", "ทั้งหมด"], ["central", "Conference กลาง"], ["breakout", "Conference ย่อย"],
];

export const roundHistoryType = (row) => row.conference_name?.trim() ? "breakout" : "central";

export function roundHistoryView(rows, yearStart, type = "all") {
  const start = yearStart ? Date.parse(`${yearStart}T00:00:00+07:00`) : -Infinity;
  const end = yearStart ? Date.parse(`${Number(yearStart.slice(0, 4)) + 1}-07-01T00:00:00+07:00`) : Infinity;
  const counts = { all: 0, central: 0, breakout: 0 };
  const matches = [];
  for (const row of rows) {
    const at = Date.parse(row.checked_in_at);
    if (!Number.isFinite(at) || at < start || at >= end) continue;
    const kind = roundHistoryType(row);
    counts.all++;
    counts[kind]++;
    if (type === "all" || type === kind) matches.push(row);
  }
  return { counts, matches };
}
