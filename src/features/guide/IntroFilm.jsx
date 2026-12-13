import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { RefreshIcon, VideoLibraryIcon, XIcon } from "../../components/Icons";
import { chapterAt, filmAsset, filmChapters } from "./introChapters.mjs";
import "./introFilm.css";

const portraitQuery = "(max-width: 900px) and (orientation: portrait)";
const roleName = role => role === "resident" ? "Resident" : role === "staff" ? "Staff" : null;

function Play() {
  return <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="currentColor">
    <path d="M6 4.4v15.2c0 .9 1 1.3 1.8.9l12-7.6c.7-.4.7-1.4 0-1.8l-12-7.6c-.8-.4-1.8 0-1.8.9Z" />
  </svg>;
}

export function IntroButton({ role, onClick }) {
  return <button type="button" className="rc-film-launch" aria-haspopup="dialog" onClick={onClick}>
    <span><Play /></span>
    {roleName(role) ? `ดูวิดีโอ ${roleName(role)}` : "เลือกวิดีโอแนะนำ"}
    <time dateTime="PT45S">0:45</time>
  </button>;
}

function FilmDialog({ title, className = "", onClose, children }) {
  const dialog = useRef(null);
  useLayoutEffect(() => {
    const el = dialog.current;
    el.showModal();
    return () => el.close();
  }, []);
  function cancel(e) {
    e.preventDefault();
    e.stopPropagation();
    onClose();
  }
  return createPortal(
    <dialog ref={dialog} className={`rc-film ${className}`} aria-label={title} onCancel={cancel}>
      <div className="rc-film-head">
        <strong>{title}</strong>
        <button type="button" aria-label="ปิด" onClick={onClose}><XIcon /></button>
      </div>
      {children}
    </dialog>, document.body,
  );
}

function Chapters({ role, part, time, onSelect, onClose }) {
  const [page, setPage] = useState(part);
  const rows = filmChapters[role][page - 1];
  const active = page === part ? chapterAt(rows, time) : -1;
  return <FilmDialog title={`${roleName(role)} · เลือกฉาก`} className="rc-film-sheet" onClose={onClose}>
    <div className="rc-film-tabs" role="group" aria-label="เลือกช่วง">
      {["45 วินาทีแรก", "45 วินาทีถัดไป"].map((label, i) =>
        <button type="button" key={label} aria-pressed={page === i + 1} onClick={() => setPage(i + 1)}>{label}</button>)}
    </div>
    <div className="rc-film-list" key={page}>
      {rows.map(([at, title, text], i) => (
        <button type="button" key={at} aria-current={active === i ? "true" : undefined} onClick={() => onSelect(page, at)}>
          <time dateTime={`PT${at}S`}>0:{String(Math.floor(at)).padStart(2, "0")}</time>
          <span>{title}<small>{text}</small></span>
          <Play />
        </button>
      ))}
    </div>
    <button type="button" className="rc-film-back" onClick={onClose}>กลับไปที่วิดีโอ</button>
  </FilmDialog>;
}

function Ending({ role, part, onSelect }) {
  const first = part === 1;
  const next = useRef(null);
  useLayoutEffect(() => { next.current.focus({ preventScroll: true }); }, []);
  const [title, subtitle] = role === "resident"
    ? ["จากห้องประชุมถึง My Space", "เลือกที่นั่ง ดูผลสอบ จัดหน้า My Space แล้วแวะพักที่ CHĀN"]
    : ["จากห้องประชุมสู่คิวประเมิน", "ค้นชื่อผู้เข้าร่วม ตั้งเตือน Grand Round และติดตามคำขอประเมิน"];
  return <div className="rc-film-end">
    <img src="/rc-relay-v1.svg" alt="" />
    <strong aria-live="polite">{first ? title : "Resident Corner"}</strong>
    <span>{first ? subtitle : "เคส ประชุม ประเมิน ในที่เดียว"}</span>
    {first && <button ref={next} className="rc-film-next" type="button" onClick={() => onSelect(2)}><Play />ดูต่ออีก 45 วินาที</button>}
    <button ref={first ? null : next} type="button" onClick={() => onSelect(1)}><RefreshIcon size={18} />{first ? "ดูอีกครั้ง" : "ดูใหม่ตั้งแต่ต้น"}</button>
  </div>;
}

function Player({ role, signedIn, onClose }) {
  const video = useRef(null);
  const [clip, setClip] = useState(() => ({
    part: 1, portrait: window.matchMedia(portraitQuery).matches, at: 0, play: true,
  }));
  const [status, setStatus] = useState("loading");
  const [chapterTime, setChapterTime] = useState(null);
  const { part, portrait } = clip;
  const asset = filmAsset(role, part, portrait);
  const title = `${roleName(role)} · ${part === 1 ? "ภาพรวม" : "ดูเพิ่มเติม"}`;

  function play(el) {
    if (document.hidden) return;
    el.play().catch(error => {
      if (el === video.current && error.name !== "AbortError") {
        setStatus(error.name === "NotAllowedError" ? "manual" : "error");
      }
    });
  }

  useLayoutEffect(() => {
    const el = video.current;
    function position() {
      if (clip.at > 0 || el.currentTime !== 0) el.currentTime = clip.at;
      if (!clip.play) setStatus("ready");
    }
    if (el.readyState) position();
    else el.addEventListener("loadedmetadata", position, { once: true });
    if (clip.play) play(el);
    return () => {
      el.removeEventListener("loadedmetadata", position);
      el.pause();
    };
  }, [clip]);

  useEffect(() => {
    const query = window.matchMedia(portraitQuery);
    function rotate() {
      const el = video.current;
      // Keep the continuation choice on screen. The next selection uses
      // the current orientation, without downloading the finished cut again.
      if (el.ended) return;
      const at = el.readyState ? el.currentTime : clip.at;
      const resume = !el.paused && !document.hidden;
      setStatus("loading");
      setClip({ portrait: query.matches, part, at, play: resume });
    }
    function pauseHidden() { if (document.hidden) video.current.pause(); }
    query.addEventListener("change", rotate);
    document.addEventListener("visibilitychange", pauseHidden);
    return () => {
      query.removeEventListener("change", rotate);
      document.removeEventListener("visibilitychange", pauseHidden);
    };
  }, [clip, part]);

  function select(next, at = 0) {
    setChapterTime(null);
    setStatus("loading");
    if (video.current.error && part === next) video.current.load();
    setClip({ part: next, portrait: window.matchMedia(portraitQuery).matches, at, play: true });
  }
  function ended() {
    const el = video.current;
    if (document.fullscreenElement === el) document.exitFullscreen().catch(() => {});
    if (el.webkitDisplayingFullscreen) el.webkitExitFullscreen?.();
    setStatus("ended");
  }
  function openChapters() {
    video.current.pause();
    setChapterTime(video.current.readyState ? video.current.currentTime : clip.at);
  }
  return <FilmDialog title={title} className={portrait ? "rc-film-portrait" : ""} onClose={onClose}>
    <div className="rc-film-screen">
      <video key={asset} ref={video} src={asset + ".mp4"} controls playsInline
        aria-label={`วิดีโอ ${roleName(role)} ช่วงที่ ${part} จาก 2`} inert={status === "ended"}
        onPlaying={() => setStatus("ready")} onError={() => setStatus("error")} onEnded={ended} />
      {status === "loading" && <span className="rc-film-status" role="status"><img width={22} height={22} alt="" src="/rc-relay-v1.svg" />กำลังโหลดวิดีโอ…</span>}
      {status === "manual" && <button type="button" className="rc-film-status" onClick={() => play(video.current)}><Play />แตะเพื่อเล่น</button>}
      {status === "error" && <div role="alert" className="rc-film-status">
        เปิดวิดีโอไม่ได้ <button type="button" onClick={() => select(part, clip.at)}>ลองอีกครั้ง</button>
      </div>}
      {status === "ended" && <Ending role={role} part={part} onSelect={select} />}
    </div>
    <div className="rc-film-foot">
      <button type="button" aria-haspopup="dialog" onClick={openChapters}><VideoLibraryIcon />เลือกฉาก</button>
      <button type="button" className="rc-film-back" onClick={onClose}>{signedIn ? "กลับไปใช้งาน" : "กลับไปเข้าสู่ระบบ"}</button>
    </div>
    {chapterTime !== null && <Chapters role={role} part={part} time={chapterTime} onClose={() => setChapterTime(null)} onSelect={select} />}
  </FilmDialog>;
}

export default function IntroFilm({ role, signedIn = false, onClose }) {
  const [choice, setChoice] = useState(null);
  const audience = roleName(role) ? role : choice;
  if (!audience) return <FilmDialog title="เลือกวิดีโอแนะนำ" className="rc-film-sheet" onClose={onClose}>
    <div className="rc-film-list">
      {["resident", "staff"].map(key => (
        <button type="button" key={key} onClick={() => setChoice(key)}>
          <Play />
          <span>{roleName(key)}<small>{key === "resident" ? "เคสรับใหม่ การฝึก และ My Space" : "การสอน การประเมิน และการลงนาม"}</small></span>
        </button>
      ))}
    </div>
  </FilmDialog>;
  return <Player key={audience} role={audience} signedIn={signedIn} onClose={onClose} />;
}
