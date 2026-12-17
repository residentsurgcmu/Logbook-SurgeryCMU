import React, { useEffect, useRef, useState } from "react";
import IntroFilm, { IntroButton } from "../features/guide/IntroFilm";
import LoginHelp from "./LoginHelp";
import LoginArtwork from "./LoginArtwork";
import RelayMark, { MOTION_KEY, MOTION_QUERY } from "./RelayMark";
import { suturePose } from "../loginSuture.mjs";
import "./loginAppearance.css";

const INTERVAL_MS = 15000;
const PULL_MS = 2350;
function getStorage() {
  try { return window.localStorage; } catch { return null; }
}

export default function LoginAppearance({ children, theme, introRole = null, playLogo = false, label = "เข้าสู่ระบบ Resident Corner" }) {
  const [watching, setWatching] = useState(false);
  const [reduced, setReduced] = useState(() => window.matchMedia(MOTION_QUERY).matches);
  const [paused, setPaused] = useState(() => {
    try { return getStorage()?.getItem(MOTION_KEY) === "1"; } catch { return false; }
  });
  const artwork = useRef(null);
  useEffect(() => {
    const query = window.matchMedia(MOTION_QUERY);
    const change = (event) => setReduced(event.matches);
    query.addEventListener("change", change);
    return () => query.removeEventListener("change", change);
  }, []);

  useEffect(() => {
    if (!theme || paused || reduced) return;
    const surface = artwork.current;
    const thread = surface.querySelector("[data-suture-thread]");
    const needle = surface.querySelector("[data-suture-needle]");
    let timer, frame;
    function draw(phase) {
      if (!thread || !needle) return;
      const pose = suturePose(phase);
      thread.setAttribute("d", pose.d);
      needle.setAttribute("transform", pose.transform);
    }
    function stop() {
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      surface.classList.remove("lg-running");
      draw(0);
    }
    function play() {
      stop();
      if (document.hidden) return;
      // Restart only the illustration. The form and selected theme stay mounted.
      void surface.offsetWidth;
      surface.classList.add("lg-running");
      if (thread && needle) {
        const started = performance.now();
        function step(now) {
          const phase = Math.min(1, (now - started) / PULL_MS);
          draw(phase);
          if (phase < 1) frame = requestAnimationFrame(step);
        }
        frame = requestAnimationFrame(step);
      }
      timer = setTimeout(play, INTERVAL_MS);
    }
    function visibility() {
      stop();
      if (!document.hidden) timer = setTimeout(play, INTERVAL_MS);
    }
    function restore(event) { if (event.persisted) visibility(); }
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("pagehide", stop);
    window.addEventListener("pageshow", restore);
    play();
    return () => {
      stop();
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("pagehide", stop);
      window.removeEventListener("pageshow", restore);
    };
  }, [theme, paused, reduced]);

  function toggleMotion() {
    const next = !paused;
    setPaused(next);
    try { getStorage()?.setItem(MOTION_KEY, next ? "1" : "0"); } catch { /* In-memory choice still works. */ }
  }

  return <main className="lg-page">
    <div className={`lg-screen lg-${theme ?? "horizon"}`} data-login-theme={theme || undefined}>
      <header className="lg-identity">
        <RelayMark play={playLogo && !paused && !reduced} theme={theme} className="lg-identity-mark" width="56" height="56" alt="Resident Corner" />
        <div><strong>ภาควิชาศัลยศาสตร์</strong><small>คณะแพทยศาสตร์ มหาวิทยาลัยเชียงใหม่</small></div>
      </header>
      <div className="lg-intro">
        <h1>Resident <span>Corner</span></h1>
        <p>พื้นที่ทำงานและการเรียนรู้<br />ของแพทย์ประจำบ้านศัลยศาสตร์</p>
        {introRole && <IntroButton role={introRole} onClick={() => setWatching(true)} />}
        {introRole && <LoginHelp />}
      </div>
      {introRole && watching && <IntroFilm role={introRole} onClose={() => setWatching(false)} />}
      <div className="lg-art" ref={artwork} aria-hidden="true">{theme && <LoginArtwork theme={theme} />}</div>
      <section className="lg-formarea" aria-label={label}>
        {children}
        {introRole && <LoginHelp account />}
        <p className="lg-helper">ใช้เฉพาะบัญชีที่ภาควิชาสร้างให้<wbr /> หรือส่งคำเชิญให้ใช้งาน</p>
        <button type="button" className="lg-motion" role="switch" disabled={reduced}
          aria-checked={!paused && !reduced} onClick={toggleMotion}>
          <span>แอนิเมชันหน้าเข้าสู่ระบบ</span>
          <span className="lg-track" aria-hidden="true" />
          {reduced ? "ปิดตามการตั้งค่าอุปกรณ์" : <span aria-hidden="true">{paused ? "ปิด" : "เปิด"}</span>}
        </button>
      </section>
    </div>
  </main>;
}
