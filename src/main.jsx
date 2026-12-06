import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./tokens.css";
import "./styles.css";
import "./resident.css";
import "./mobile-assessment.css";
import "./residentCorner.css";
import "./mySpace.css";
import "./seatMap.css";
import "./workspaceThemes.css";

createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
