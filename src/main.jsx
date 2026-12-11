import React, { lazy, Suspense } from "react";
import { createRoot } from "react-dom/client";
import "./tokens.css";
import "./styles.css";
import "./resident.css";
import "./mobile-assessment.css";
import "./residentCorner.css";
import "./mySpace.css";
import "./seatMap.css";
import "./workspaceThemes.css";

const Page = window.location.pathname.replace(/\/$/, "") === "/elective-feedback"
  ? lazy(() => import("./features/ElectiveGuest"))
  : lazy(() => import("./App"));

createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <Suspense fallback={<p role="status">กำลังเปิด Resident Corner…</p>}><Page /></Suspense>
  </React.StrictMode>,
);
