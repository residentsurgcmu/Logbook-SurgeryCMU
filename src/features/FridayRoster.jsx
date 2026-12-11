import React, {useState} from "react";
import {fridayGroups,fridayScreenUrl} from "../fridayDiscussion";
import {TeachingIcon} from "../components/Icons";

function ModeratorEditor({round,people,user,busy,save}) {
  const [first,setFirst]=useState(round?.moderators[0] || user.id);
  const [second,setSecond]=useState(round?.moderators[1] || "");
  const eligible=people.filter(p=>p.active && ["resident","staff","admin"].includes(p.role));
  const options=except=>eligible.filter(p=>p.user_id!==except).map(p=><option key={p.user_id} value={p.user_id}>{p.full_name}</option>);
  return <fieldset className="friday-controls" disabled={busy}><legend>Moderator ประจำรอบ</legend>
    <div className="friday-speakers">
      <label>Moderator คนที่ 1<select value={first} onChange={e=>setFirst(e.target.value)}>{options(second)}</select></label>
      <label>Moderator คนที่ 2<select value={second} onChange={e=>setSecond(e.target.value)}><option value="">ยังไม่เลือก</option>{options(first)}</select></label>
    </div><button type="button" className="secondary-button" disabled={!first || !eligible.some(p=>p.user_id===first)} onClick={()=>save([first,second].filter(Boolean))}>บันทึก Moderator</button>
  </fieldset>;
}
export function FridayRoomLink({day,id}) {
  return <a className="secondary-button friday-room-link" href={fridayScreenUrl(day,id)} target="_blank" rel="noopener noreferrer">
    <TeachingIcon size={18}/>เปิดจอห้อง</a>;
}
export function FridayRoundSettings({day,info,people,user,busy,send,choose,create}) {
  const round=info?.round;
  const canAssign=!round?.presenting || user.role==="admin" || round.owner===user.id || round.moderators.includes(user.id);
  return <div className="friday-round-settings">
    {info?.rounds?.length>0 && <label>รอบประชุม<select value={round?.id || ""} onChange={e=>choose(e.target.value)} disabled={busy}>
      {info.rounds.map(item=><option key={item.id} value={item.id}>รอบที่ {item.number}</option>)}</select></label>}
    {canAssign ? <ModeratorEditor key={round?.id+":"+round?.moderators?.join(",")} round={round} user={user} people={people} busy={busy}
      save={moderators=>send("assign",{moderators,...(round?{previous:round.moderators}:{})})}/>
      : <p>Moderator · {round.moderators.map(id=>people.find(p=>p.user_id===id)?.full_name || "—").join(" · ")}</p>}
    <div className="friday-actions">{round && <FridayRoomLink day={day} id={round.id}/>}
      {round && <button type="button" className="link-button" disabled={busy} onClick={create}>เพิ่มรอบแยกในวันเดียวกัน</button>}</div>
  </div>;
}
export function FridayParticipants({round,people,rows,busy,send,canControl}) {
  const [pinned,setPinned]=useState("");
  const [pending,setPending]=useState(null);
  async function toggle(caseId,group,person,checked) {
    const edit={caseId,group,person,checked};
    setPending(edit);
    try {await send("member",edit);} finally {setPending(null);}
  }
  const id=rows.some(r=>r.id===pinned)?pinned:round.active || round.selected || rows[0]?.id;
  const members=round.members.filter(m=>m.caseId===id);
  return <section className="friday-participants"><h3>ผู้ร่วมอภิปรายรายเคส</h3>
    <label>ลงรายชื่อในเคส<select value={id || ""} onChange={e=>setPinned(e.target.value)}>
      {rows.map(row=><option key={row.id} value={row.id}>{row.diagnosis}</option>)}</select></label>
    {pinned && round.active && pinned!==round.active && <button className="link-button" type="button" onClick={()=>setPinned("")}>กลับไปลงชื่อเคสปัจจุบัน</button>}
    {fridayGroups.map(group=>{
      const recorded=members.filter(m=>m.group===group.id).map(m=>m.person);
      const names=people.filter(p=>(p.active && p.role===group.role) || recorded.includes(p.user_id));
      return <details key={group.id}><summary>{group.name} <span>{recorded.length}</span></summary><div className="friday-checks">
        {names.map(p=><label key={p.user_id}><input type="checkbox" checked={pending?.caseId===id && pending.group===group.id && pending.person===p.user_id ? pending.checked : recorded.includes(p.user_id)}
          disabled={!canControl || !id || busy}
          onChange={e=>toggle(id,group.id,p.user_id,e.target.checked)}/>{p.full_name}</label>)}
      </div></details>;
    })}
  </section>;
}
