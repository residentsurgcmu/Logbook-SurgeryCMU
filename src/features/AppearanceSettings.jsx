import React from "react";
import RelayLogo from "../components/RelayLogo";
import { LOGIN_THEME_IDS } from "../loginThemes.mjs";

export default function AppearanceSettings({ theme, onThemeChange }) {
  return (
    <section className="resident-panel appearance-settings">
      <fieldset aria-describedby="theme-scope">
        <legend>ธีมของ Resident Corner</legend>
        <p id="theme-scope">ใช้ธีมนี้ตั้งแต่หน้าเข้าสู่ระบบจนถึงหน้าทำงาน ระบบจะจำไว้ในเบราว์เซอร์นี้</p>
        <div className="appearance-options">
          {LOGIN_THEME_IDS.map(id => (
            <label key={id}>
              <RelayLogo theme={id} width="40" height="40" />
              <span lang="en">{id[0].toUpperCase() + id.slice(1)}</span>
              <input type="radio" name="workspace-theme" value={id} checked={theme === id}
                onChange={() => onThemeChange(id)} />
            </label>
          ))}
        </div>
      </fieldset>
    </section>
  );
}
