import React from "react";
import { LOGIN_THEME_IDS } from "../loginThemes.mjs";
import "./relayLogo.css";

export default function RelayLogo({ theme, alt = "", ...props }) {
  const colorway = LOGIN_THEME_IDS.includes(theme) ? theme : "horizon";
  const src = colorway === "horizon" ? "/rc-relay-v1.svg" : `/rc-relay-v1-${colorway}.svg`;
  return <img {...props} src={src} alt={alt} data-relay-theme={colorway} />;
}
