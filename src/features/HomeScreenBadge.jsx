import React, { useEffect, useRef, useState } from "react";

const installed = () => window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
export function clearHomeScreenBadge() {
  if (installed()) navigator.clearAppBadge?.().catch(() => {});
}

export function useHomeScreenBadge(userId, count) {
  const key = "rc.homeBadge." + userId;
  const available = installed() && typeof navigator.setAppBadge === "function" && typeof navigator.clearAppBadge === "function";
  const [enabled, setEnabled] = useState(() => {
    try { return localStorage.getItem(key) === "on"; } catch { return false; }
  });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; clearHomeScreenBadge(); };
  }, [userId]);
  useEffect(() => {
    if (!available) return;
    let current = true;
    const writing = enabled && count > 0 ? navigator.setAppBadge(count) : navigator.clearAppBadge();
    writing.catch(() => { if (current && enabled) setMessage("เครื่องนี้ยังแสดงเลขบนไอคอนไม่ได้"); });
    return () => { current = false; };
  }, [available, enabled, count]);

  async function toggle() {
    if (!available || busy) return;
    setBusy(true); setMessage("");
    try {
      // iPadOS can present a Mac user agent when it requests the desktop site.
      const appleMobile = /iPad|iPhone|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.platform) && navigator.maxTouchPoints > 1);
      if (!enabled && appleMobile && (await window.Notification?.requestPermission()) !== "granted") {
        if (mounted.current) setMessage("อนุญาตการแจ้งเตือนสำหรับ Resident Corner ในการตั้งค่าของเครื่องเพื่อแสดงเลขบนไอคอน");
        return;
      }
      if (!mounted.current) return;
      try {
        if (enabled) localStorage.removeItem(key);
        else localStorage.setItem(key, "on");
      } catch { /* The preference still works for this session. */ }
      setEnabled(!enabled);
    } catch {
      if (mounted.current) setMessage("เปิดเลขบนไอคอนไม่สำเร็จ กรุณาตรวจสิทธิ์การแจ้งเตือนของเครื่อง");
    } finally {
      if (mounted.current) setBusy(false);
    }
  }
  return { available, installed: installed(), enabled, busy, message, toggle };
}

export function HomeScreenBadgeSettings({ badge }) {
  return <details className="resident-panel home-badge-settings">
    <summary>เลขแจ้งเตือนบนไอคอนหน้าจอโฮม</summary>
    {badge.available ? <>
      <p>ใช้เลขเดียวกับกระดิ่ง อัปเดตเมื่อเปิดหรือกลับเข้า Resident Corner</p>
      <button type="button" className="secondary-button" aria-pressed={badge.enabled} disabled={badge.busy}
        onClick={badge.toggle}>{badge.enabled ? "ปิดเลขบนไอคอน" : "เปิดเลขบนไอคอน"}</button>
      {badge.message && <p role="status">{badge.message}</p>}
    </> : <p>{badge.installed ? "เครื่องนี้แสดงจำนวนได้ที่กระดิ่งภายในแอป" :
      "เพิ่ม Resident Corner ไปยังหน้าจอโฮม แล้วเปิดจากไอคอนเพื่อตั้งค่าบนอุปกรณ์ที่รองรับ"}</p>}
  </details>;
}
