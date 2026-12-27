import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { BookIcon, CheckIcon, SearchIcon, VideoLibraryIcon, XIcon } from "../../components/Icons";
import Practice, { hasTour } from "./Practice";
import IntroFilm from "./IntroFilm";
import { claimWelcome } from "./firstVisit.mjs";
import { searchTopics, topicsFor } from "./topics.mjs";
import "./guide.css";

export function HelpTrigger({ onClick }) {
  return (
    <button type="button" className="rc-help-trigger" aria-haspopup="dialog" onClick={onClick}>
      <BookIcon size={19} />วิธีใช้งาน
    </button>
  );
}

function Welcome({ user, topic, onStart }) {
  const [visible, setVisible] = useState(false);
  // Share the same promise across StrictMode's setup/cleanup cycle.
  const initial = useRef(null);
  useEffect(() => {
    let active = true;
    initial.current ??= claimWelcome(user.role, user.id);
    initial.current.then(first => { if (active) setVisible(first); });
    return () => { active = false; };
  }, [user.id, user.role]);
  if (!visible) return null;
  return (
    <section className="rc-guidance" aria-label="เริ่มใช้งานครั้งแรก">
      <BookIcon size={24} />
      <div className="rc-guidance-copy">
        <strong>เริ่มต้นที่นี่ · {topic.title}</strong>
        <span>เปิดคำแนะนำอีกครั้งได้ที่เมนู “วิธีใช้งาน”</span>
      </div>
      <div className="rc-guide-actions">
        <button type="button" className="rc-guide-primary" onClick={onStart}>ลองทีละขั้น</button>
        <button type="button" onClick={() => setVisible(false)}>ข้าม</button>
      </div>
    </section>
  );
}

function Steps({ topic, onDone }) {
  const [step, setStep] = useState(0);
  const banner = useRef(null);
  useLayoutEffect(() => {
    banner.current.focus({ preventScroll: true });
    banner.current.scrollIntoView({ block: "nearest" });
  }, []);
  const last = step === topic.steps.length - 1;
  return (
    <section ref={banner} tabIndex={-1} className="rc-guidance" aria-label={topic.title}>
      <div className="rc-guidance-copy" aria-live="polite" aria-atomic="true">
        <strong>{topic.title} · ขั้นที่ {step + 1} จาก {topic.steps.length}</strong>
        <span>{topic.steps[step]}</span>
      </div>
      <div className="rc-guide-actions">
        {step > 0 && <button type="button" onClick={() => setStep(step - 1)}>ย้อนกลับ</button>}
        <button type="button" className="rc-guide-primary" onClick={last ? onDone : () => setStep(step + 1)}>
          {last ? <><CheckIcon size={17} />เข้าใจแล้ว</> : "ถัดไป"}
        </button>
        <button type="button" aria-label="ปิดคำแนะนำ" onClick={onDone}><XIcon size={18} /></button>
      </div>
    </section>
  );
}

function HelpCenter({ initialTour, offline, contact, role, topics, page, primaryId, onClose, onOpenPage }) {
  const dialog = useRef(null);
  const [query, setQuery] = useState("");
  const [film, setFilm] = useState(false);
  const [expanded, setExpanded] = useState(page);
  const [tour, setTour] = useState(initialTour);
  const [showAll, setShowAll] = useState(false);
  const guided = topics.filter(t => hasTour(role, t.id));
  const active = guided.find(t => t.id === tour);
  const compact = guided.length > 0 && !query.trim() && !showAll;
  const matches = compact ? [] : searchTopics(topics, query);
  const lastTour = useRef(null);

  // The list unmounts during practice. Put focus back on the chosen topic on return.
  useLayoutEffect(() => {
    if (active) {
      lastTour.current = active.id;
    } else if (lastTour.current) {
      const el = dialog.current;
      const trigger = el.querySelector('[data-tour="' + lastTour.current + '"]');
      lastTour.current = null;
      (trigger || el.querySelector(".rc-help-topic") || el.querySelector("input"))?.focus();
    }
  }, [active]);

  function allTopics() {
    setQuery("");
    setShowAll(true);
  }

  useLayoutEffect(() => {
    const el = dialog.current;
    el.showModal();
    return () => el.close();
  }, []);
  return createPortal(
    <dialog ref={dialog} className="rc-help" aria-labelledby="rc-help-title"
      onCancel={e => { e.preventDefault(); onClose(); }}>
      <div className="rc-help-head">
        <h2 id="rc-help-title">วิธีใช้งาน</h2>
        <button type="button" aria-label="ปิดวิธีใช้งาน" onClick={onClose}><XIcon size={22} /></button>
      </div>
      {active ? (
        <Practice key={active.id} offline={offline} topic={active} back={() => setTour(null)} open={onOpenPage} />
      ) : <>
        <div className="rc-help-tools">
          <label><SearchIcon size={20} />
            <input type="search" value={query} maxLength={80} autoComplete="off" aria-label="ค้นหาวิธีใช้งาน"
              placeholder="ค้นหา เช่น ประชุม หรือ EPA" onChange={e => { setQuery(e.target.value); setExpanded(null); }} />
          </label>
          {!offline && <button type="button" className="rc-help-video" aria-haspopup="dialog" onClick={() => setFilm(true)}>
            <VideoLibraryIcon size={21} /> ดูวิดีโอแนะนำ
            <span>45 + 45 วินาที</span>
          </button>}
        </div>
        <div className="rc-help-results" key={query}>
          {contact && page !== "mailbox" && <button className="text-button" type="button" onClick={() => onOpenPage("mailbox")}>แจ้งปัญหา / ติดต่อ Admin →</button>}
          {compact && <>
            <h3>ลองทำทีละขั้น</h3>
            {guided.map(t => (
              <button type="button" key={t.id} data-tour={t.id} className="rc-tour-link" onClick={() => setTour(t.id)}>
                {t.title}<span aria-hidden="true">›</span>
              </button>
            ))}
            <button type="button" onClick={allTopics}>ดูทุกหัวข้อ</button>
          </>}
          {showAll && !query.trim() && guided.length > 0 &&
            <button type="button" onClick={() => setShowAll(false)}>กลับไปที่โหมดฝึก</button>}
          {!compact && !matches.length && <div role="status">ไม่พบหัวข้อนี้ ลองคำค้นอื่นหรือ
            <button type="button" onClick={allTopics}>ดูทุกหัวข้อ</button>
          </div>}
          {matches.map(({ id, title, summary, steps }) => (
            <div className="rc-help-item" key={id}>
              <button type="button" className="rc-help-topic" data-tour={id} aria-expanded={expanded === id}
                aria-controls={'rc-topic-' + id} onClick={() => setExpanded(expanded === id ? null : id)}>
                <span><strong>{title}</strong><small>{summary}</small></span>
                <span aria-hidden="true">{expanded === id ? "−" : "+"}</span>
              </button>
              <div className="rc-help-detail" id={'rc-topic-' + id} hidden={expanded !== id}>
                <ol>{steps.map(text => <li key={text}>{text}</li>)}</ol>
                <button type="button" className="rc-guide-primary" onClick={() => hasTour(role, id) ? setTour(id) : onOpenPage(id)}>
                  {hasTour(role, id) || id === primaryId ? "ลองทีละขั้น" : page === id ? "กลับไปหน้านี้" : "เปิดหน้านี้"}
                </button>
              </div>
            </div>
          ))}
        </div>
      </>}
      {film && <IntroFilm role={role} signedIn onClose={() => setFilm(false)} />}
    </dialog>, document.body,
  );
}

const primaryTask = { resident: "request", staff: "pending", admin: "exams" };

export default function WorkspaceGuide({ offline = false, user, nav, page, isOpen, onClose, navigate, startGuide }) {
  const [intro, setIntro] = useState(null);
  const [guide, setGuide] = useState(null);
  const topics = topicsFor(user.role, nav);
  const first = topics.find(topic => topic.id === primaryTask[user.role]);
  // The staff scanner is a detour within the same evaluation.
  const inGuide = first && (first.id === page || (first.id === "pending" && page === "scan"));
  useEffect(() => { if (!inGuide) setGuide(null); }, [inGuide]);

  function close() {
    setIntro(null);
    onClose();
  }

  function open(id) {
    close();
    if (user.role === "admin" && id === first?.id) {
      startGuide(id, () => setGuide(previous => (previous ?? 0) + 1));
    } else if (page !== id) navigate(id);
  }
  return <>
    {page === "home" && first && <Welcome user={user} topic={first} onStart={() => hasTour(user.role, first.id) ? setIntro(first.id) : open(first.id)} />}
    {inGuide && guide && <Steps key={guide} topic={first} onDone={() => setGuide(null)} />}
    {(isOpen || intro) && <HelpCenter initialTour={intro} offline={offline}
      contact={user.role !== "admin" && nav.some(([id]) => id === "mailbox")} role={user.role} topics={topics} page={page} primaryId={first?.id}
      onOpenPage={open} onClose={close} />}
  </>;
}
