import React, { useEffect, useState } from "react";
import { caseAgeLabel, caseSexLabel, conferenceTreatmentField } from "../residentCases";
import { fridayError, fridayImage, fridayPlan, fridaySteps } from "../fridayDiscussion";
import { ChevronIcon, MicIcon } from "../components/Icons";

function useCaseResource(key, load) {
  const [result,setResult]=useState(null);
  const [retry,setRetry]=useState(0);
  useEffect(()=>{
    if (!key) return;
    let alive=true;
    load().then(value=>{if(alive)setResult({key,value});})
      .catch(error=>{if(alive)setResult({key,error:fridayError(error)});});
    return ()=>{alive=false;};
  },[key,retry]);
  return [result?.key===key?result:null,()=>setRetry(n=>n+1)];
}
function LoadStatus({result,retry}) {
  return result?.error ? <p role="alert">{result.error} <button type="button" className="secondary-button" onClick={retry}>ลองใหม่</button></p>
    : <span role="status">กำลังโหลด…</span>;
}
function FridayPhoto({photo,onRetry}) {
  const [failed,setFailed]=useState(false);
  return <figure className="friday-image">
    {!failed && <img src={photo.url} style={{transform:`rotate(${photo.rotation_deg || 0}deg)`}} alt={photo.caption || "ภาพประกอบเคส"} onError={()=>setFailed(true)}/>}
    {photo.caption && <figcaption>{photo.caption}</figcaption>}
    {failed && <p role="alert">โหลดภาพไม่สำเร็จ <button type="button" className="friday-reload" onClick={()=>{setFailed(false);onRetry();}}>โหลดภาพใหม่</button></p>}
  </figure>;
}
function PersonSelect({label,people,role,value,empty,onChange}) {
  return <label>{label}<select value={value || ""} onChange={e=>onChange(e.target.value || null)}>
    <option value="">{empty}</option>
    {people.filter(p=>p.active && p.role===role).map(p=><option value={p.user_id} key={p.user_id}>{p.full_name}</option>)}
  </select></label>;
}
export default function FridayDiscussionBoard({round,row,number,total,people,canControl,send,busy}) {
  const [showSpeakers,setShowSpeakers]=useState(false);
  const [chooseGuest,setChooseGuest]=useState(false);
  const revealed=round.stage>=2 && !round.paused;
  const [plan,reloadPlan]=useCaseResource(revealed?row.id:null,()=>fridayPlan(row.id));
  const imageId=revealed && round.image;
  const [image,reloadImage]=useCaseResource(imageId?row.id+"/"+imageId:null,()=>fridayImage(row.id,imageId));
  const step=fridaySteps[round.stage];
  const name=id=>people.find(p=>p.user_id===id)?.full_name;
  const mic=slot=>name(round.speakers[slot]) || fridaySteps[slot]?.mic || "Moderator";
  const sendCase=(action,details={})=>send(action,{caseId:row.id,...details});
  const field=plan?.value && conferenceTreatmentField(plan.value);
  const actual=field==="operation"?"Operation":"Management";
  if(round.paused) return <div className="friday-board friday-paused">
    <small>เคส {number} / {total}{row.case_code && <> · <span className="conf-adm">{row.case_code}</span></>}</small><h2>พักดู X-ray / CT</h2><p>{row.diagnosis}</p>
    <p>กลับมาที่ช่วง{step.name} · {name(round.guest) || mic(round.stage)}</p>
    {canControl && <button type="button" className="secondary-button" disabled={busy} onClick={()=>sendCase("pause",{value:false})}>กลับเข้าเคสเดิม</button>}
  </div>;
  return <>
    <section className="friday-board">
      <div className="friday-board-top"><span>New Case Admission</span><span>เคส {number} / {total}{row.case_code && <> · <span className="conf-adm">{row.case_code}</span></>}</span></div>
      <ol className="friday-steps" aria-label="ขั้นการอภิปราย">{fridaySteps.map((s,i)=><li key={s.name} aria-current={i===round.stage?"step":undefined} data-past={i<round.stage || undefined}>{s.name}</li>)}</ol>
      <div className="friday-diagnosis"><span>Diagnosis</span><h2>{row.diagnosis || "—"}</h2><p>{caseAgeLabel(row.age_years)} · {caseSexLabel(row.sex)}</p></div>
      <div className="friday-cue">{round.stage===2 ? (plan?.value
        ? <><span>{actual}</span><strong>{plan.value[field] || "ยังไม่ระบุ"}</strong></> : <LoadStatus result={plan} retry={reloadPlan}/>)
        : <><span>ประเด็นในช่วงนี้</span><strong>{step.prompt}</strong></>}</div>
      {imageId && (image?.value ? <FridayPhoto key={image.value.url} photo={image.value} onRetry={reloadImage}/> : <LoadStatus result={image} retry={reloadImage}/>)}
      <div className="friday-microphones"><div><MicIcon size={21}/><span>กำลังพูด<strong>{name(round.guest) || mic(round.stage)}</strong></span></div>
        <div><span>{round.guest?"คืนไมค์ให้":"ถัดไป"}<strong>{mic(round.guest?round.stage:round.stage+1)}</strong></span></div></div>
    </section>
    {canControl && <fieldset className="friday-controls" disabled={busy}>
      <button type="button" className="primary-button" onClick={()=>round.guest?sendCase("guest",{person:null}):sendCase("next")}>
        {round.guest?"คืนไมค์ให้"+mic(round.stage):step.next} <ChevronIcon size={18}/></button>
      <div className="friday-actions"><button type="button" className="secondary-button" onClick={()=>sendCase("pause",{value:true})}>พักดู X-ray / CT</button>
        {!round.guest && <button type="button" className="secondary-button" aria-expanded={chooseGuest} onClick={()=>setChooseGuest(v=>!v)}>เชิญอาจารย์</button>}
        <button type="button" className="link-button" aria-expanded={showSpeakers} onClick={()=>setShowSpeakers(v=>!v)}>ระบุผู้ถือไมค์</button></div>
      {chooseGuest && !round.guest && <PersonSelect label="อาจารย์ที่เชิญ" role="staff" people={people} empty="เลือกอาจารย์" onChange={person=>{if(person){setChooseGuest(false);sendCase("guest",{person});}}}/>}
      {showSpeakers && <div className="friday-speakers">{[round.stage,round.stage+1].filter(i=>fridaySteps[i]).map(i=>
        <PersonSelect key={i} label={i===round.stage?"ผู้พูดในช่วงนี้":"ผู้พูดถัดไป"} role={i===3?"staff":"resident"} people={people}
          value={round.speakers[i]} empty={fridaySteps[i].mic} onChange={person=>sendCase("speaker",{slot:i,person})}/>)}</div>}
      {revealed && plan?.value?.mediaCount>0 && <div className="friday-actions friday-media-tools">{!round.image
        ? <button type="button" className="secondary-button" onClick={()=>sendCase("image",{index:0})}>เปิดภาพ intraoperative findings</button>
        : <>{plan.value.resident_case_media.filter(m=>!m.deleted_at).map((_,i)=><button type="button" key={i} className="secondary-button" onClick={()=>sendCase("image",{index:i})}>ภาพ {i+1}</button>)}
          <button type="button" className="link-button" onClick={()=>sendCase("image",{index:null})}>ปิดภาพ</button></>}</div>}
    </fieldset>}
  </>;
}
