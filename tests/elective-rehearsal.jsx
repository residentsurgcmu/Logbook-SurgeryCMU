import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { electiveRehearsal, fixtureIds, samplePlacement } from "./support/elective-rehearsal.mjs";
import { bootstrap, migration, helpers } from "virtual:elective-fixtures";
import ResidentMonthlyResults from "../src/features/ResidentMonthlyResults";
import { ElectiveOffice } from "../src/features/ElectiveOffice";
import { GuestForm } from "../src/features/ElectiveGuest";
import { invitationFromHash } from "../src/electiveFeedback";
import "../src/tokens.css";
import "../src/styles.css";
import "../src/resident.css";
import "../src/mySpace.css";
import "./elective-rehearsal.css";

const root = createRoot(document.getElementById("root"));
function Rehearsal({ env }) {
  const [tab,setTab] = useState("admin"), [link,setLink] = useState(null);
  const [created,seeded] = useState(false), [busy,setBusy] = useState(false), [error,setError] = useState("");
  const [office] = useState(() => env.api(fixtureIds.admin));
  const [resident] = useState(() => env.api(fixtureIds.resident));
  async function example() {
    setBusy(true);
    try { await office.issue("invite",crypto.randomUUID(),samplePlacement); seeded(true); setTab("mail"); }
    catch { setError("สร้างตัวอย่างไม่ได้ กรุณาดูคำเชิญเดิมในหน้า Admin"); }
    finally { setBusy(false); }
  }
  function switchTo(key) { setTab(key); window.scrollTo(0,0); }
  return <div className="ef-lab">
    <header className="ef-lab-head"><img src="/rc-relay-v1.svg" width="44" height="44" alt="Resident Corner"/>
      <div><strong>ทดลองใบประเมิน Elective</strong><small>ข้อมูลสมมติ · อีเมลจำลองอยู่ในหน้านี้</small></div></header>
    <nav className="ef-lab-nav" aria-label="สลับมุมมองทดสอบ">{[["admin","Admin"],["mail","อีเมลจำลอง"],["guest","ผู้ประเมิน"],["resident","My Space"]].map(([key,label]) =>
      <button type="button" aria-pressed={tab===key} key={key} onClick={() => switchTo(key)}>{label}</button>)}</nav>
    {tab === "admin" && <>
      {!created && <div className="ef-lab-example"><span>เริ่มด้วย Resident และอาจารย์ตัวอย่าง หรือกรอกคำเชิญเองด้านล่าง</span>
        <button className="secondary-button" disabled={busy} onClick={example}>ออกคำเชิญตัวอย่าง</button>{error && <p role="alert">{error}</p>}</div>}
      <ElectiveOffice api={office}/></>}
    {tab === "mail" && <section className="ef-panel ef-stack"><h1>กล่องอีเมลจำลอง</h1>
      {!env.inbox.length && <p>เมื่อ Admin ออกคำเชิญ อีเมลจะปรากฏที่นี่</p>}
      {env.inbox.map((m,i) => {
        const url = m.text.match(/https:\/\/[^\s]+/);
        return <article className="ef-item" key={env.inbox.length-i}><h3>{m.subject}</h3>
          <small>ถึง {m.to}</small>{url ? <button className="primary-button" onClick={() => {
            setLink(invitationFromHash(new URL(url[0]).hash)); switchTo("guest");
          }}>เปิดใบจากคำเชิญนี้</button> : <><p className="ef-mail-text">{m.text}</p><button className="secondary-button"
            onClick={() => switchTo("guest")}>กลับไปกรอกรหัส</button></>}</article>;
      })}</section>}
    <div hidden={tab !== "guest"}>{link
      ? <GuestForm key={link.key} invitation={link} api={env.edge}/>
      : tab === "guest" && <p>เปิดลิงก์จากแท็บอีเมลจำลองเพื่อเข้าหน้าของอาจารย์</p>}</div>
    {tab === "resident" && <section className="ef-panel ef-stack"><h1>My Space · ผลรายเดือน</h1><p>นพ. อรุณ ตัวอย่าง</p>
      <ResidentView api={resident}/></section>}
  </div>;
}
function ResidentView({ api }) {
  const [rows,setRows]=useState(null), [error,setError]=useState(""), [busy,setBusy]=useState(false);
  const [version,reload]=useState(0);
  useEffect(() => {
    let active=true;
    api.results().then(data => { if(active) { setRows(data.map(row => ({...row,acknowledged:Boolean(row.acknowledged_at)}))); setError(""); } })
      .catch(() => { if(active) setError("โหลดผลไม่สำเร็จ"); });
    return () => { active=false; };
  },[api,version]);
  async function acknowledge(id) {
    setBusy(true);
    try { await api.acknowledge(id); reload(n=>n+1); }
    catch { setError("รับทราบผลไม่สำเร็จ"); }
    finally { setBusy(false); }
  }
  return <ResidentMonthlyResults rounds={rows} busy={busy} error={error} onRetry={()=>reload(n=>n+1)} onAcknowledge={acknowledge}/>;
}
root.render(<p className="ef-lab" role="status">กำลังเตรียมฐานข้อมูลและกล่องอีเมลจำลองสำหรับรอบนี้…</p>);
import(/* @vite-ignore */ new URL("/db/index.js", window.location.origin).href)
  .then(({PGlite}) => electiveRehearsal(new PGlite(),bootstrap,migration,helpers))
  .then(env => root.render(<Rehearsal env={env}/>))
  .catch(() => root.render(<p className="ef-lab" role="alert">เปิดชุดทดสอบไม่ได้ กรุณาโหลดหน้านี้อีกครั้งใน Safari หรือ Chrome</p>));
