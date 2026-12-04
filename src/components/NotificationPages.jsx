import React, { useState } from "react";

const pageSize = 5;

export default function NotificationPages({ rows, label, children }) {
  const [index, setIndex] = useState(0);
  const pages = Math.ceil(rows.length / pageSize);
  const page = Math.min(index, Math.max(0, pages - 1));
  const start = page * pageSize;
  return <>
    {children(rows.slice(start, start + pageSize))}
    {pages > 1 && <nav className="notice-pages" aria-label={label}>
      <button type="button" className="text-button" disabled={!page} onClick={() => setIndex(page - 1)}>ก่อนหน้า</button>
      <span aria-live="polite">{start + 1}–{Math.min(start + pageSize, rows.length)} จาก {rows.length}</span>
      <button type="button" className="text-button" disabled={page === pages - 1} onClick={() => setIndex(page + 1)}>ถัดไป</button>
    </nav>}
  </>;
}
