import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { letter, readReviewFile, reviewRows } from "../examReview.js";
import "./ExamReview.css";

function Modal({ title, exit, children, small }) {
  const ref = useRef(null);
  useEffect(() => {
    const node = ref.current;
    node.showModal();
    return () => node.close();
  }, []);
  return createPortal(<dialog ref={ref} aria-label={title} className={"er" + (small ? " er-small" : "")}
    onCancel={e => {e.preventDefault(); e.stopPropagation(); exit();}}>
    <div className="er-bar"><strong>{title}</strong><button onClick={exit}>{small ? "ปิด" : "กลับหน้าจัดการ"}</button></div>
    {children}
  </dialog>,document.body);
}
const display = v => v ?? "—";
const nameOf = x => x.r?.reference_name || x.row?.label || "ไม่มีชื่อ";
const pending = x => x.values.some(c=>c.missing);
const mismatch = x => x.values.some(c=>c.difference);
const filters = {
  all: ["ทั้งหมด", () => true],
  diff: ["ค่าต่าง", mismatch],
  identity: ["ตรวจชื่อ", x => x.identity],
  missing: ["ไม่ครบ", pending],
  absent: ["ขาดสอบ", x => x.values.some(c=>c.saved==="ขาด")],
  low: ["ต่ำกว่า MPL", x => x.values.some(c=>c.low)]
};

export function ExamReview({ snapshot, exit }) {
  const { exam, parts, roster } = snapshot;
  const [source,setSource] = useState(null), [links,setLinks] = useState({});
  const [year,setYear] = useState(""), [query,setQuery] = useState(""), [filter,setFilter] = useState("all");
  const [paired,setPaired] = useState(false), [focus,setFocus] = useState(null);
  const [busy,setBusy] = useState(false), [error,setError] = useState("");
  const input = useRef(null), scroll = useRef(null);
  const rows = useMemo(()=>reviewRows(snapshot,source,links),[snapshot,source,links]);
  const search = query.trim().toLowerCase();
  const base = rows.filter(x=>(!year || x.year===+year) && (!search ||
    [x.row?.label,x.r?.reference_name].some(s=>s?.toLowerCase().includes(search)) || String(x.row?.n)===search));
  const shown = base.filter(filters[filter][1]);
  const gaps = shown.flatMap((x,i)=>x.values.flatMap((c,j)=>c.difference ? [{i,j}] : []));
  const compared = rows.filter(x=>x.row && x.r).length * parts.length;
  const criteria = source?.criteria.filter(c=>c.excel!==c.saved) || [];
  const confirmed = source?.history.flatMap(h=>Array.isArray(h.rows)?h.rows:[]) || [];
  const pair = paired && source;
  const sides = pair ? ["Excel","เว็บ"] : ["เว็บ"];
  const active = shown[focus?.i];
  const pos = gaps.findIndex(g=>g.i===focus?.i && g.j===focus?.j);
  const next = () => setFocus(gaps[(pos+1)%gaps.length]);
  useEffect(()=>{scroll.current?.scrollTo(0,0);},[year,filter,query,source,paired]);
  function reset() {setQuery(""); setYear(""); setFilter("all"); setFocus(null);}
  function clear() {reset();setSource(null);setLinks({});setError("");setPaired(false);}
  async function choose(e) {
    const file=e.target.files[0]; e.target.value="";
    if(!file) return;
    clear(); setBusy(true);
    try { setSource(await readReviewFile(file,snapshot)); }
    catch(err) { setError(err.message || "ไม่สามารถเปิดไฟล์ได้"); }
    finally { setBusy(false); }
  }
  function link(row,id) {
    setLinks(old=>({...old,[row.n]:id}));
    setFocus(null);
  }
  const titles = x => x.r && x.row && x.manual ? x.row.label+" → "+nameOf(x) : nameOf(x);
  return <Modal title={exam.title+" · ตรวจเทียบคะแนน"} exit={exit}>
    <div className="er-main">
      <div className="er-title"><div><b>{exam.exam_date} · ฉบับ {exam.revision_seq} · v{exam.version}</b>　{exam.state!=="working"?"ประกาศแล้ว":snapshot.reviewed?"ตรวจแล้ว ยังไม่ประกาศ":"ฉบับร่าง"}
        <div>{roster.length} คน · {parts.length} ส่วน · {snapshot.cells.length} ช่อง　<span>อ่านอย่างเดียว</span></div></div>
        <div className="er-actions">
          {source && <button onClick={clear}>เอาไฟล์ออก</button>}
          <input ref={input} type="file" hidden accept=".xlsx" onChange={choose} aria-label="ไฟล์สำหรับเทียบ"/>
          <button className="er-primary" disabled={busy} onClick={()=>input.current.click()}>{busy?"กำลังอ่าน…":source?"เปลี่ยนไฟล์":"เทียบกับ Excel"}</button>
        </div>
      </div>
      {error && <div className="er-error" role="alert">{error}</div>}
      <div className="er-box">
        <div className="er-stats">{Object.entries(filters).map(([id,[label,fn]])=>
          <button key={id} disabled={!source && ["diff","identity"].includes(id)} aria-pressed={filter===id}
            onClick={()=>setFilter(id)}>{label}<b>{!source && ["diff","identity"].includes(id)?"—":base.filter(fn).length}</b></button>)}</div>
        <div className="er-tools">
          <div className="er-actions"><button aria-pressed={!pair} onClick={()=>setPaired(false)}>ตาราง</button>
            <button disabled={!source} aria-pressed={!!pair} onClick={()=>setPaired(true)}>เทียบคู่</button></div>
          <select aria-label="ชั้นปี" value={year} onChange={e=>setYear(e.target.value)}><option value="">ทุกชั้นปี</option>
            {[1,2,3,4].map(y=><option key={y} value={y}>R{y} ({roster.filter(r=>r.pgy_at_exam===y).length})</option>)}</select>
          <input type="search" aria-label="ค้นชื่อหรือเลขแถว" placeholder="ค้นชื่อ / เลขแถว" value={query} onChange={e=>setQuery(e.target.value)}/>
          <button onClick={reset}>ล้าง</button>
          <button className={criteria.length?"er-alert":""} onClick={()=>setFocus("mpl")}>MPL {criteria.length ? "· ต่าง "+criteria.length : ""}</button>
        </div>
        <div className="er-info">{source ? <><strong>{source.sheet}</strong> · เทียบได้ {compared} จาก {roster.length*parts.length} ช่อง
          {rows.some(x=>x.identity) && <button className="er-link" onClick={()=>{reset();setFilter("identity");}}>ยังไม่จับคู่ · ไฟล์ {source.rows.length-compared/parts.length} แถว / เว็บ {roster.length-compared/parts.length} คน</button>}
          <button className="er-link" onClick={()=>setFocus("source")}>ไฟล์และประวัติ</button>
          <span className="er-key">≠ ค่าต่าง</span> · <u>ต่ำกว่า MPL</u></> :
          <>คลิกชื่อเพื่อดูรายคน · เลือกไฟล์ .xlsx ชีต “ผลรวมคะแนน” หรือแม่แบบระบบเพื่อเทียบในเครื่อง</>}</div>
        <div ref={scroll} className="er-scroll">
          {!shown.length ? <div className="er-empty">ไม่มีรายการตามตัวกรองนี้　<button onClick={reset}>แสดงทั้งหมด</button></div> :
          <table style={{minWidth:170+parts.length*(pair?57*2:52)}}>
            <thead>{pair && <tr><th className="er-num"/><th className="er-name">แหล่งข้อมูล</th>
              <th colSpan={parts.length}>Excel ต้นฉบับ</th><th className="er-web" colSpan={parts.length}>ค่าที่บันทึกบนเว็บ</th></tr>}
            <tr><th className="er-num">#</th><th className="er-name">ผู้สอบ</th>
              {sides.map(side=>parts.map((p,j)=><th key={side+j} className={pair && side==="เว็บ" && !j?"er-border":""}>
                {source && <small>{source.summary ? source.rows[0].values[j].ref.replace(/\d/g,"") : letter(4+2*j)}</small>}{p.name}</th>))}</tr></thead>
            <tbody>{shown.map((x,i)=><React.Fragment key={x.row?"x"+x.row.n:"r"+x.r.resident_id}>
              {shown[i-1]?.year!==x.year && <tr className="er-year"><th className="er-num"/><th className="er-name">R{x.year} · MPL</th>
                {sides.map(side=>parts.map((p,j)=>{
                  const e = source?.criteria.find(c=>c.year===x.year && c.part===p);
                  return <th key={side+j} className={e && e.excel!==e.saved?"er-warn":""}>{display(side==="Excel"?e?.excel:p.mpl[x.year])}{e && e.excel!==e.saved?" *":""}</th>;
                }))}</tr>}
              <tr><td className="er-num">{x.row?.n ?? (source?"—":i+1)}</td>
                <td className={"er-name"+(x.identity?" er-warn":"")}><button title={titles(x)} onClick={()=>setFocus({i})}>
                  <small>R{x.year} {x.identity?"· "+(x.row?"Excel":"เว็บ"):x.manual?"· จับคู่แล้ว":""}</small>{nameOf(x)}</button></td>
                {sides.map(side=>x.values.map((c,j)=><td key={side+j} className={[
                  c.difference?"er-bad":c.missing?"er-warn":"",side==="เว็บ"&&c.low?"er-low":"",pair&&side==="เว็บ"&&!j?"er-border":""].join(" ")}>
                  <button onClick={()=>setFocus({i,j})} title={[c.ref,parts[j].name,x.row?"Excel "+c.x:"","เว็บ "+c.saved].filter(Boolean).join(" · ")}>
                    {display(side==="Excel"?c.x:c.saved)}{c.difference?" ≠":""}</button></td>))}
              </tr></React.Fragment>)}</tbody>
          </table>}
        </div>
        <div className="er-foot"><span aria-live="polite">แสดง {shown.length} แถว {source && "· ต่าง "+gaps.length+" ช่องในมุมมองนี้"}</span>
          {gaps.length>0 && <button onClick={next}>จุดต่างถัดไป ›</button>}
          <button onClick={()=>setFocus("check")}>สรุปก่อนตรวจรับ</button></div>
      </div>
    </div>
    {focus!==null && <Modal small title={active?nameOf(active)+" · R"+active.year:focus==="mpl"?"เกณฑ์และคะแนนเต็ม":focus==="source"?"ไฟล์และประวัติ":"สรุปทั้งฉบับ"} exit={()=>setFocus(null)}>
      <div className="er-pad">
      {active && <>
        {active.row && <p>{source.sheet} · แถว {active.row.n} · {active.row.label} {confirmed.includes(active.row.n)?"· มีบันทึกยืนยันชื่อจากการนำเข้า":""}</p>}
        {active.identity && !active.row && <p>ยังไม่มีแถว Excel ที่จับคู่กับบัญชีนี้</p>}
        {source?.summary && active.row && (active.identity || active.manual) && <div className="er-notice">
          <label>จับคู่กับบัญชี R{active.year} เพื่อเทียบครั้งนี้เท่านั้น
            <select aria-label="จับคู่ผู้สอบ" value={links[active.row.n]||""} onChange={e=>link(active.row,e.target.value)}>
              <option value="">ยังไม่จับคู่</option>
              {rows.filter(x=>x.r && x.year===active.year && (!x.row || x===active)).map(x=><option key={x.r.resident_id} value={x.r.resident_id}>{nameOf(x)}</option>)}
            </select></label></div>}
        {active.identity && !source?.summary && <p>ตรวจรหัส ชื่อ ชั้นปี และรายการซ้ำในแม่แบบ</p>}
        {focus.j!=null && <p className="er-notice">{active.values[focus.j].ref} {parts[focus.j].name}　{active.row && "Excel "+active.values[focus.j].x+" → "}เว็บ {active.values[focus.j].saved}</p>}
        <div className="er-over"><table><thead><tr>{["ส่วนสอบ","ช่อง","Excel","เว็บ","เต็ม","MPL","ผลเว็บ"].map(h=><th key={h}>{h}</th>)}</tr></thead>
        <tbody>{active.values.map((c,j)=><tr key={j} className={focus.j===j?"er-selected":""}><td>{parts[j].name}</td>
          <td>{display(c.ref)}{c.formula?" ƒ":""}</td><td>{display(c.x)}</td><td className={c.difference?"er-bad":""}>{c.saved}</td>
          <td>{display(parts[j].max_score)}</td><td>{display(parts[j].mpl[active.year])}</td>
          <td>{c.low?"ไม่ผ่าน":!c.missing&&typeof c.saved==="number"?"ผ่าน":c.saved==="ขาด"?"ขาดสอบ":"—"}</td></tr>)}</tbody></table></div>
        <div className="er-tools"><button disabled={!focus.i} onClick={()=>setFocus({i:focus.i-1})}>‹ คนก่อน</button>
          <button disabled={focus.i===shown.length-1} onClick={()=>setFocus({i:focus.i+1})}>คนถัดไป ›</button>
          {!!gaps.length && <button className="er-primary" onClick={next}>จุดต่างถัดไป ›</button>}</div>
      </>}
      {focus==="mpl" && <><p>เกณฑ์บนเว็บ · ช่องที่ต่างแสดง Excel → เว็บ</p><div className="er-over"><table><thead><tr>{["ส่วนสอบ","เต็ม","R1","R2","R3","R4"].map(h=><th key={h}>{h}</th>)}</tr></thead>
        <tbody>{parts.map(p=><tr key={p.part_id}><td>{p.name}</td>{[0,1,2,3,4].map(y=>{
          const d=criteria.find(c=>c.part===p && c.year===y);
          return <td key={y} className={d?"er-warn":""}>{d && <>{display(d.excel)} → </>}{display(y?p.mpl[y]:p.max_score)}{d && <small>{d.ref}</small>}</td>;
        })}</tr>)}</tbody></table></div>{source?.summary && <p>ชีตผลรวมคะแนนไม่มีคะแนนเต็ม แสดงคะแนนเต็มจากเว็บ</p>}</>}
      {focus==="source" && <><p>{source.name} · {source.sheet} {source.version!=null && "· v"+source.version}</p>
        <p>{source.history.length?"ไฟล์ตรงกับประวัติการนำเข้า":"ยังไม่พบหลักฐานว่าเป็นไฟล์เดิม กรุณาตรวจวันที่สอบและฉบับ"}</p>
        {source.summary && <p>ช่องว่างและขีดในชีตผลรวมคะแนนหมายถึงขาดสอบ · 0 คือคะแนนศูนย์ · ƒ คือสูตรบวกลบที่ตรวจค่าบันทึกได้ สูตรอื่นให้ตรวจเอง</p>}
        <p>ระบบจับคู่ชื่อและชั้นปีโดยไม่ใช้คะแนนตัดสินตัวบุคคล การจับคู่เองจะหายเมื่อออกจากหน้าตรวจเทียบ ไฟล์ที่เลือกไม่ถูกอัปโหลด</p></>}
      {(focus==="source"||focus==="mpl") && source?.history.map(h=><div className="er-notice" key={h.version}>นำเข้า v{h.version}
        {Array.isArray(h.rows) && " · ยืนยันชื่อแถว "+h.rows.join(", ")}
        {Array.isArray(h.ugi) && " · UGI 1 ที่ยืนยัน R1–R4 = "+h.ugi.join(", ")}
        {h.summary===true && " · ยืนยันชีตสรุป R4"}</div>)}
      {focus==="check" && <>
        <p>{roster.length} คน · มีคะแนน {snapshot.validation.counts.scored} · ขาดสอบ {snapshot.validation.counts.absent} ช่อง · ระบบพบข้อขัดข้อง {snapshot.validation.blockers.length} รายการ</p>
        {source?<><p>จับคู่ได้ {compared/parts.length} จาก {roster.length} บัญชี · ไฟล์มี {source.rows.length} แถว</p>
          <p>คะแนนต่าง {rows.flatMap(x=>x.values).filter(c=>c.type==="score").length} ช่อง · สถานะหรือรูปแบบต่าง {rows.flatMap(x=>x.values).filter(c=>c.type==="status").length} ช่อง · เกณฑ์ต่าง {criteria.length} จุด</p>
          <p>ยังไม่จับคู่ในไฟล์ {rows.filter(x=>!x.r).length} แถว · บนเว็บ {rows.filter(x=>!x.row).length} บัญชี · จับคู่เอง {rows.filter(x=>x.manual).length} คู่</p>
          <button onClick={()=>setFocus("source")}>ตรวจที่มาของไฟล์</button></>:<p>ยังไม่ได้เทียบกับไฟล์ Excel</p>}
        <p className="er-notice">การเทียบนี้ไม่เปลี่ยนคะแนนหรือสถานะตรวจรับ หากพบข้อสงสัย ให้ตรวจต้นฉบับก่อนกลับไปหน้าจัดการ</p>
        <button onClick={exit}>กลับหน้าจัดการ</button></>}
      </div>
    </Modal>}
  </Modal>;
}
