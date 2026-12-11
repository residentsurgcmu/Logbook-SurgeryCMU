import { cases, groups, stages, people, personName } from "./model.js";
import { openRoom } from "./store.js";

const root = document.getElementById("app");
const alertBox = document.getElementById("error");
const screenOnly = new URLSearchParams(location.search).get("screen") === "room";
const guestFaculty = people.filter(p => p.role === "staff");
const icons = {
  mic: '<rect x="8" y="2" width="8" height="13" rx="4"/><path d="M5 11a7 7 0 0 0 14 0m-7 7v4m-3 0h6"/>',
  screen: '<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M12 17v4m-5 0h10"/>',
  arrow: '<path d="M4 12h16m-6-6 6 6-6 6"/>', pause: '<path d="M8 5v14m8-14v14"/>',
  people: '<circle cx="9" cy="7" r="3"/><path d="M3 20v-3a6 6 0 0 1 12 0v3m1-16a3 3 0 0 1 0 6m2 4q4 0 4 5"/>',
  list: '<path d="M4 6h2m4 0h10M4 12h2m4 0h10M4 18h2m4 0h10"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8" cy="8" r="1.5"/><path d="m4 18 6-6 4 4 3-3 4 4"/>',
};
const icon = key => `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${icons[key]}</svg>`;
const roomUrl = new URL(location.href);
roomUrl.searchParams.set("screen","room");
let store, state, who, chosen = cases[0].id, serial = 0, lastSnapshot = "";
let followLive = true, showModerators = false, openGroups = new Set(["presenter"]), guestMenu = false, speakerMenu = false;
const persistedActor = () => { try { return sessionStorage.getItem("rc-friday-actor") } catch { return null; } };
const rememberActor = id => { try { sessionStorage.setItem("rc-friday-actor",id); } catch {} };

function button(text, action, style = "", more = "", key = "") {
  return `<button type="button" class="${style}" data-action="${action}" ${more}>${key ? icon(key) : ""}${text}</button>`;
}
function activeRecord() { return cases.find(c => c.id === state.active); }
function queue(asProjector) {
  return `<div class="queue-list">${cases.map((r,i) => {
    const meta = state.cards[r.id];
    const status = meta.done ? "จบเคสแล้ว" : meta.stage ? stages[meta.stage].name : "รอนำเสนอ";
    const body = `<span class="case-num">${String(i+1).padStart(2,"0")}</span><span><strong>${r.diagnosis}</strong><small>${r.age} ปี · ${r.sex}</small></span><span class="queue-status">${status}</span>`;
    return asProjector ? `<div class="queue-row">${body}</div>` : `<button type="button" class="queue-row" data-action="open" data-case="${r.id}" aria-label="เปิดเคส ${i+1} ${r.diagnosis}">${body}${icon("arrow")}</button>`;
  }).join("")}</div>`;
}
function graphic(i) {
  // A schematic of a training pad makes the reveal visible without using a clinical photograph.
  const zoom = i % 2 ? 'transform="translate(-25,-28) scale(1.3)"' : "";
  return `<svg class="training" viewBox="0 0 320 116" aria-hidden="true"><rect width="320" height="116" fill="#253f40"/><g ${zoom}><rect x="58" y="15" width="205" height="86" rx="18" fill="#b98572"/><rect x="64" y="21" width="193" height="74" rx="14" fill="#d7a48e"/><path d="M80 59Q140 67 235 56" fill="none" stroke="#955f54" stroke-width="4"/>${[96,119,142,165,188,211].map(x => `<path d="M${x} 47q-5 12 3 24m-5-1q8 4 12-2" fill="none" stroke="#345957" stroke-width="2.5" stroke-linecap="round"/>`).join("")}</g></svg>`;
}
function speaker(card, slot) {
  const id = card.speakers?.[slot];
  return id ? personName(id) : stages[slot]?.mic || "Moderator";
}
function board(projector) {
  const item = activeRecord();
  if (!item) return `<section class="queue-board"><div class="queue-head"><span class="eyebrow">New Case Admission</span><h2>ตารางเคส</h2><span>${cases.length} เคส</span></div>${queue(projector)}</section>`;
  const card = state.cards[item.id], step = stages[card.stage], caseNo = cases.indexOf(item)+1;
  if (state.paused) return `<section class="stage pause-board"><span class="eyebrow">เคส ${caseNo} / ${cases.length} · พักการนำเสนอ</span><div class="pause-icon">${icon("pause")}</div><h2>พักดู X-ray / CT</h2><p>${item.diagnosis}</p><div class="cue"><strong>กลับมาที่ช่วง${step.name}</strong><span>${card.guest ? personName(card.guest) : speaker(card,card.stage)}</span></div></section>`;
  return `<section class="stage"><div class="stage-top"><span class="eyebrow">New Case Admission</span><span>เคส ${caseNo} / ${cases.length}</span></div>
    <ol class="step-strip" aria-label="ขั้นการอภิปราย">${stages.map((s,i) => `<li class="${i===card.stage?"now":i<card.stage?"past":""}" ${i===card.stage?'aria-current="step"':""}><i></i>${s.name}</li>`).join("")}</ol>
    <div class="diagnosis"><span>Diagnosis</span><h2>${item.diagnosis}</h2><p>${item.age} ปี · ${item.sex}</p></div>
    <div class="cue"><span>${card.stage===2 ? item.kind : "ประเด็นในช่วงนี้"}</span><strong>${card.stage===2 ? item.actual : step.prompt}</strong></div>
    ${card.image!==null && card.stage>=2 ? `<figure class="photo">${graphic(card.image)}<figcaption>ภาพสาธิต ${card.image+1}/${item.media.length} · ${item.media[card.image]}</figcaption></figure>` : ""}
    <div class="microphones"><div>${icon("mic")}<span>กำลังพูด<strong>${card.guest ? personName(card.guest) : speaker(card,card.stage)}</strong></span></div><div><span>${card.guest ? "คืนไมค์ให้" : "ถัดไป"}<strong>${card.guest ? speaker(card,card.stage) : speaker(card,card.stage+1)}</strong></span></div></div></section>`;
}
function controls() {
  const item = activeRecord();
  if (!item) return "";
  const c = state.cards[item.id], s = stages[c.stage];
  if (state.paused) return `<div class="controls">${button("กลับเข้าเคสเดิม","resume","primary","","arrow")}</div>`;
  return `<div class="controls">
    ${c.guest ? button("คืนไมค์ให้"+speaker(c,c.stage),"return","primary","","mic") : button(s.action,"next","primary","","arrow")}
    <div class="actions">${button("พักดู X-ray / CT","pause","secondary","","pause")}
    ${!c.guest ? button("เชิญอาจารย์","guests","secondary",`aria-expanded="${guestMenu}"`,"mic") : ""}
    ${button("ระบุผู้ถือไมค์","speakers","link",`aria-expanded="${speakerMenu}"`)}
    ${button("ตารางเคส","queue","link","","list")}</div>
    ${speakerMenu ? `<div class="speaker-settings">${[c.stage,c.stage+1].filter(i => stages[i]).map(i => `<label class="select-label">${i===c.stage?"ผู้พูดในช่วงนี้":"ผู้พูดถัดไป"}<select data-slot="${i}"><option value="">${stages[i].mic}</option>${people.filter(p=>p.role===(i===3?"staff":"resident")).map(p=>`<option value="${p.id}" ${p.id===c.speakers?.[i]?"selected":""}>${personName(p.id)}</option>`).join("")}</select></label>`).join("")}</div>` : ""}
    ${guestMenu && !c.guest ? `<div class="options" aria-label="เชิญอาจารย์ชั่วคราว">${guestFaculty.map(p=>button(personName(p.id),"invite","secondary",`data-person="${p.id}"`)).join("")}</div>` : ""}
    ${c.stage>=2 && item.media.length ? `<div class="media-actions">${c.image===null ? button("เปิดภาพ intraoperative findings","image","secondary",'data-index="0"',"image") : `${item.media.map((_,i)=>button("ภาพ "+(i+1),"image","secondary",`data-index="${i}" aria-pressed="${i===c.image}"`)).join("")}${button("ปิดภาพ","hide-image","link")}`}</div>` : ""}
  </div>`;
}
function modPanel() {
  return `<section class="panel"><div class="panel-head"><h2>Moderator ประจำรอบ</h2>${button(showModerators?"เสร็จ":"จัดรายชื่อ","moderators","link",`aria-expanded="${showModerators}"`)}</div>
    <div class="person-strip">${state.moderators.map(id=>`<span class="person-pill">${personName(id)}</span>`).join("")}</div>
    ${showModerators ? `<p class="hint">เลือก 1–2 คนสำหรับรอบนี้</p><div class="checks">${people.map(p=>`<label><input type="checkbox" data-moderator="${p.id}" ${state.moderators.includes(p.id)?"checked":""} ${!state.moderators.includes(p.id) && state.moderators.length===2 || state.moderators.includes(p.id) && state.moderators.length===1?"disabled":""}>${personName(p.id)}</label>`).join("")}</div>` : ""}
    ${state.moderators.length===2 ? `<label class="select-label">ทดลองคุมจอในชื่อ<select data-actor>${state.moderators.map(id=>`<option value="${id}" ${id===who?"selected":""}>${personName(id)}</option>`).join("")}</select></label>` : ""}
  </section>`;
}
function participation() {
  const id = followLive && state.active || chosen, item = cases.find(c=>c.id===id), c = state.cards[id];
  const total = groups.reduce((n,g)=>n+c.members[g.id].length,0);
  return `<section class="panel participants"><div class="panel-head"><h2>ผู้ร่วมอภิปรายรายเคส</h2><span class="count">${total} รายการ</span></div>
    <label class="select-label">ลงรายชื่อในเคส<select data-roster-case>${cases.map((it,i)=>`<option value="${it.id}" ${it===item?"selected":""}>${i+1}. ${it.diagnosis}</option>`).join("")}</select></label>
    ${state.active && id!==state.active ? button("กลับไปลงชื่อเคสปัจจุบัน","follow-case","link") : ""}
    ${groups.map(g=>{
      const open=openGroups.has(g.id);
      return `<div class="group">${button(`<span>${g.name}</span><span>${c.members[g.id].length} &nbsp; ${open?"−":"+"}</span>`,"group","group-head",`data-group="${g.id}" aria-expanded="${open}"`)}
        ${open ? `<div class="checks">${people.filter(p=>p.role===g.role).map(p=>`<label><input data-case="${id}" data-group="${g.id}" data-member="${p.id}" type="checkbox" ${c.members[g.id].includes(p.id)?"checked":""}>${personName(p.id)}</label>`).join("")}</div>` : ""}
      </div>`;
    }).join("")}</section>`;
}
function render() {
  root.removeAttribute("aria-busy");
  if (screenOnly) {
    document.body.classList.add("projector");
    root.innerHTML=board(true);
    return;
  }
  const focusKey = document.activeElement?.dataset || {};
  const actor = who;
  who = state.moderators.includes(actor) ? actor : state.moderators[0];
  const target = state.active ? cases.find(c=>c.id===state.active) : null;
  if (target && followLive) chosen = target.id;
  root.innerHTML=`<div class="title-row"><div><span class="eyebrow">ประชุมวันศุกร์</span><h1>Friday Conference</h1></div>
    <a class="secondary open-room" href="${roomUrl.href.replaceAll('"','&quot;')}" target="_blank" rel="noopener">${icon("screen")}เปิดจอห้อง</a></div>
    <div class="layout"><div class="lead">${board(false)}${controls()}</div><aside>${modPanel()}${participation()}</aside></div>
    <p class="foot">รอบสาธิต · ${store.persistent ? "บันทึกในเบราว์เซอร์นี้ เปิดสองแท็บเพื่อทดลองคุมจอร่วมกัน" : "อุปกรณ์นี้เก็บรอบได้เฉพาะตอนเปิดหน้านี้"}</p>`;
  if (Object.keys(focusKey).length) {
    const same = [...root.querySelectorAll("button,input,select")].find(el=>Object.entries(focusKey).every(([k,v])=>el.dataset[k]===v));
    same?.focus({preventScroll:true});
  }
}
async function reload() {
  if (!store) return;
  const token = ++serial;
  const next = await store.read();
  if (token!==serial) return;
  const snapshot=JSON.stringify(next);
  if (snapshot===lastSnapshot) return;
  lastSnapshot=snapshot; state=next; render();
}
function errorMessage(e) { alertBox.textContent=e.message || "เปิดรอบไม่สำเร็จ"; alertBox.hidden=false; }
async function send(action) {
  alertBox.hidden=true;
  try { await store.act(action,who); guestMenu=false; await reload(); }
  catch(e) { errorMessage(e); await reload(); }
}
root.addEventListener("change", e=>{
  const el=e.target;
  if (el.hasAttribute("data-actor")) { who=el.value;rememberActor(who);render(); }
  else if (el.hasAttribute("data-slot")) send({type:"speaker",caseId:state.active,stage:state.cards[state.active].stage,slot:Number(el.dataset.slot),person:el.value});
  else if (el.dataset.moderator) send({type:"moderator",person:el.dataset.moderator,checked:el.checked});
  else if (el.dataset.member) send({type:"member",caseId:el.dataset.case,group:el.dataset.group,person:el.dataset.member,checked:el.checked});
  else if (el.hasAttribute("data-roster-case")) { chosen=el.value;followLive=!state.active || chosen===state.active;render(); }
});
root.addEventListener("click",e=>{
  const b=e.target.closest("[data-action]");
  if (!b) return;
  const a=b.dataset.action;
  if (a==="follow-case") {followLive=true;render();return;}
  if (a==="moderators") {showModerators=!showModerators;render();return;}
  if (a==="group") {const g=b.dataset.group;if(openGroups.has(g))openGroups.delete(g);else openGroups.add(g);render();return;}
  if (a==="speakers") {speakerMenu=!speakerMenu;render();return;}
  if (a==="guests") {guestMenu=!guestMenu;render();return;}
  if (a==="open") {send({type:"open",caseId:b.dataset.case});return;}
  const card=state.cards[state.active];
  if (!card) return;
  const cmd={caseId:state.active,stage:card.stage};
  if (a==="next" || a==="queue") speakerMenu=false;
  if (a==="pause"||a==="resume") send({...cmd,type:"pause",value:a==="pause"});
  else if (a==="invite"||a==="return") send({...cmd,type:"guest",person:b.dataset.person || null});
  else if (a==="image"||a==="hide-image") send({...cmd,type:"media",index:a==="image"?Number(b.dataset.index):null});
  else if (a==="next"||a==="queue") send({...cmd,type:a});
});
async function start() {
  who=persistedActor();
  store=await openRoom(()=>{ reload().catch(errorMessage); });
  await reload();
}
start().catch(errorMessage);
