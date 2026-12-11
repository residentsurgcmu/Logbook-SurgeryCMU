import React from "react";
import { CalendarIcon, TeachingIcon } from "../components/Icons";

export default function ConferenceToolbar({ label, detail, disabled, onPresent }) {
  return <div className="conf-toolbar">
    <div className="conf-toolbar-title">
      <span className="conf-toolbar-icon"><CalendarIcon size={26} /></span>
      <div><strong className="case-week-label">{label}</strong><span>{detail}</span></div>
    </div>
    <button type="button" className="primary-button conf-primary" disabled={disabled} onClick={onPresent}>
      <TeachingIcon size={20} /> เริ่มการนำเสนอ
    </button>
  </div>;
}
