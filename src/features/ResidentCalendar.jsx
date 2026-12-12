import React,{useEffect,useLayoutEffect,useRef,useState} from 'react';
import {ChevronIcon,RefreshIcon} from '../components/Icons';
import './residentCalendar.css';
import {loadCalendar,saveCalendar} from '../residentCalendar';
import {listAdminAccounts,managedExamsApi} from '../residentApi';
import {bangkokInput,bangkokIso,calendarRange,calendarTime,calendarError,calendarMonthDays,calendarEventsForDay,shiftCalendarMonth,calendarDayLabel,calendarMonthLabel,CALENDAR_KINDS,CALENDAR_STATUSES} from '../calendarRules';

function EventCard({event,onEdit,onExams}) {
 return <article tabIndex={-1} data-calendar-event={event.id} className={`calendar-event calendar-${event.status}`}>
  <div className="calendar-event-top"><span>{CALENDAR_KINDS[event.kind]}</span><span>{CALENDAR_STATUSES[event.status]}</span></div>
  <h3>{event.title}</h3><p><time dateTime={event.starts_at}>{calendarTime(event.starts_at)}</time><br/>ถึง {calendarTime(event.ends_at)}</p>
  {event.location&&<p>สถานที่: {event.location}</p>}{event.description&&<p className="calendar-description">{event.description}</p>}
  {event.participant_count!=null&&<p>ผู้เข้าร่วม {event.participant_count} คน</p>}
  {onEdit&&<button className="secondary-button" data-edit-event={event.id} onClick={()=>onEdit(event)}>แก้ไขกำหนดการ</button>}
  {event.exam_id&&onExams&&event.status!=='cancelled'&&<button className="link-button" onClick={onExams}>ไปหน้าผลสอบ</button>}
 </article>;
}
export function UpcomingCalendar({userId,onOpenCalendar,onExams}) {
 const [state,setState]=useState({rows:[],loading:true,error:''});
 useEffect(()=>{ const controller=new AbortController();setState({rows:[],loading:true,error:''});
  const now=new Date();loadCalendar(now.toISOString(),new Date(now.getTime()+90*86400000).toISOString(),false,controller.signal)
   .then(rows=>{if(!controller.signal.aborted)setState({rows:rows.filter(x=>x.status!=='cancelled').slice(0,3),loading:false,error:''});})
   .catch(e=>{if(!controller.signal.aborted)setState({rows:[],loading:false,error:calendarError(e)});});return()=>controller.abort();
 },[userId]);
 return <section className="ms-card"><h2>กำหนดการใกล้ถึง</h2>{state.loading?<p role="status">กำลังโหลดกำหนดการ…</p>:state.error?<p className="form-error" role="alert">{state.error}</p>:state.rows.length?state.rows.map(e=><EventCard key={e.id} event={e} onExams={onExams}/>):<p>ยังไม่มีกิจกรรมที่ประกาศสำหรับคุณใน 90 วันข้างหน้า</p>}
 <button className="ms-link" onClick={onOpenCalendar}>ดูปฏิทินทั้งหมด →</button></section>;
}
function focusCalendarControl(element, block = 'nearest') {
 if (!element) return;
 element.focus({preventScroll:true});
 element.scrollIntoView({block, behavior:'instant'});
}

function CalendarToolbar({month, changeMonth, view, setView}) {
 // Keep native month picking and keyboard entry. Browsers with a text fallback
 // must not send an incomplete year or month to calendarRange while typing.
 const [typedMonth,setTypedMonth]=useState(null);
 function chooseMonth(input) {
  const value=input.value;
  setTypedMonth(value);
  if (/^\d{4}-(0[1-9]|1[0-2])$/.test(value) && value>='2000-01' && value<='2100-12') {
   changeMonth(value);
  }
 }
 return <div className="calendar-toolbar">
  <label className="calendar-jump">
   <span aria-hidden="true">{calendarMonthLabel(month)} <ChevronIcon size={16}/></span>
   <input type="month" aria-label="เดือน" required value={typedMonth??month}
    min="2000-01" max="2100-12" placeholder="YYYY-MM" pattern="[0-9]{4}-(0[1-9]|1[0-2])"
    onChange={e=>chooseMonth(e.currentTarget)} onBlur={()=>setTypedMonth(null)}/>
  </label>
  <div className="calendar-month-nav">
   <button type="button" className="secondary-button" aria-label="เดือนก่อนหน้า" disabled={month<='2000-01'} onClick={()=>changeMonth(shiftCalendarMonth(month,-1))}><ChevronIcon/></button>
   <button type="button" className="secondary-button" aria-label="เดือนถัดไป" disabled={month>='2100-12'} onClick={()=>changeMonth(shiftCalendarMonth(month,1))}><ChevronIcon/></button>
  </div>
  <button type="button" className="secondary-button calendar-today" onClick={()=>changeMonth(bangkokInput(new Date()).slice(0,7))}>วันนี้</button>
  <div className="calendar-view-switch" role="group" aria-label="มุมมองกำหนดการ">
   <button type="button" className="secondary-button" aria-pressed={view==='month'} onClick={()=>setView('month')}>ปฏิทิน</button>
   <button type="button" className="secondary-button" aria-pressed={view==='list'} onClick={()=>setView('list')}>รายการ</button>
  </div>
 </div>;
}

export default function ResidentCalendar({user,onNavigate,initialEvent}) {
 const admin=user.role==='admin';const [month,setMonth]=useState(()=>(initialEvent?.day || bangkokInput(new Date())).slice(0,7));
 const [state,setState]=useState({rows:[],loading:true,error:''}),[reload,setReload]=useState(0),[editing,setEditing]=useState(null);
 const [notice,setNotice]=useState(''),[view,setView]=useState('month'),[selectedDay,setSelectedDay]=useState(()=>initialEvent?.day || bangkokInput(new Date()).slice(0,10));
 const pageRef=useRef(null), detailsHeading=useRef(null), addButton=useRef(null);
 const [destination,setDestination]=useState(()=>initialEvent?{kind:"open-event",id:initialEvent.event}:null);
 useLayoutEffect(()=>{
  if(!destination || state.loading || editing) return;
  const page=pageRef.current;
  const dayButton=page.querySelector(`[data-calendar-day="${selectedDay}"]`);
  const targets={details:detailsHeading.current, day:dayButton, add:addButton.current};
  const target=destination.kind==='open-event'
   ? page.querySelector(`[data-calendar-event="${CSS.escape(destination.id)}"]`)
   : destination.kind==='event'
   ? page.querySelector(`[data-edit-event="${CSS.escape(destination.id)}"]`)
   : targets[destination.kind];
  focusCalendarControl(target || dayButton || addButton.current, destination.kind==='details'?'start':'nearest');
  setDestination(null);
 },[destination,editing,selectedDay,state.loading]);
 function openDay(day) {
  setSelectedDay(day);
  setDestination({kind:'details'});
 }
 function finishEditing(savedEvent) {
  setDestination(editing.version || savedEvent ? {kind:'event',id:editing.id} : {kind:'add'});
  setEditing(null);
  if (!savedEvent) return;
  const savedDay=calendarEventsForDay([savedEvent],selectedDay).length
   ? selectedDay : bangkokInput(savedEvent.starts_at).slice(0,10);
  setState({rows:[],loading:true,error:''});
  setMonth(savedDay.slice(0,7));
  setSelectedDay(savedDay);
  setNotice('บันทึกกำหนดการแล้ว');
  setReload(value=>value+1);
 }
 const visibleEvents=view==='month'?calendarEventsForDay(state.rows,selectedDay):state.rows;
 const changeMonth=(next)=>{setMonth(next);setSelectedDay(next===bangkokInput(new Date()).slice(0,7)?bangkokInput(new Date()).slice(0,10):`${next}-01`);};
 useEffect(()=>{const controller=new AbortController();setState({rows:[],loading:true,error:''});
  const range=calendarRange(month);loadCalendar(range.from,range.to,admin,controller.signal).then(rows=>{if(!controller.signal.aborted)setState({rows,loading:false,error:''});}).catch(e=>{if(!controller.signal.aborted)setState({rows:[],loading:false,error:calendarError(e)});});
  return()=>controller.abort();},[month,admin,user.id,reload]);
 return <>
 <div className="page-heading calendar-heading">
  <div>
   <h1>ปฏิทินสอบและกิจกรรม</h1>
   <p>เวลาไทย · แยกจากการประกาศผลสอบ</p>
  </div>
  {!editing&&<div className="calendar-actions">
   {admin&&<button ref={addButton} className="primary-button" onClick={()=>{setNotice('');setEditing({id:crypto.randomUUID(),version:0});}}>เพิ่มกำหนดการ</button>}
   <button type="button" className="secondary-button icon-button" title="โหลดล่าสุด" aria-label="โหลดล่าสุด" onClick={()=>setReload(x=>x+1)}><RefreshIcon/></button>
  </div>}
 </div>
 <section className="resident-panel calendar-page" ref={pageRef}>
 {editing?<CalendarEditor key={editing.id} event={editing} onClose={()=>finishEditing()} onSaved={finishEditing} />:<>
 <CalendarToolbar month={month} changeMonth={changeMonth} view={view} setView={setView}/>
 {notice&&<p className="form-success" role="status">{notice}</p>}{state.error&&<p className="form-error" role="alert">{state.error}</p>}
 {state.loading?<p role="status">กำลังโหลด…</p>:!state.error&&<div className={view==='month'?'calendar-month-layout':undefined}>
 {view==='month'&&<CalendarMonth month={month} events={state.rows} selected={selectedDay} onMove={setSelectedDay} onSelect={openDay}/>}
 <section className="calendar-day-details" id="calendar-day-details" aria-labelledby="calendar-detail-title">
  <h3 id="calendar-detail-title" tabIndex={-1} ref={detailsHeading}>{view==='month'?calendarDayLabel(selectedDay):`รายการเดือน ${calendarMonthLabel(month)}`}</h3>
  {visibleEvents.length===0?<p>{view==='month'?'ไม่มีกำหนดการในวันที่เลือก':'ยังไม่มีกำหนดการในเดือนนี้'}</p>:<div className="calendar-list">{visibleEvents.map(e=><EventCard key={e.id} event={e} onEdit={admin?setEditing:null} onExams={()=>onNavigate('exams')}/>)}</div>}
  {view==='month'&&<button type="button" className="link-button" onClick={()=>setDestination({kind:'day'})}>กลับไปวันที่เลือก</button>}
 </section></div>}
 </>}
 </section>
 </>;
}
function CalendarMonth({month,events,selected,onSelect,onMove}) {
 const days=calendarMonthDays(month),today=bangkokInput(new Date()).slice(0,10);
 function move(event,day){const offsets={ArrowLeft:-1,ArrowRight:1,ArrowUp:-7,ArrowDown:7};if(!(event.key in offsets))return;
  const date=new Date(`${day}T12:00:00Z`);date.setUTCDate(date.getUTCDate()+offsets[event.key]);const next=date.toISOString().slice(0,10);
  if(next.slice(0,7)!==month)return;event.preventDefault();onMove(next);event.currentTarget.closest('table').querySelector(`[data-calendar-day="${next}"]`)?.focus();}
 return <div className="calendar-month"><p className="visually-hidden calendar-grid-note" id="calendar-instructions">เลือกวันที่เพื่อดูรายละเอียด · กิจกรรมหลายวันแสดงในทุกวันที่เกี่ยวข้อง</p>
 <table aria-describedby="calendar-instructions" className="calendar-month-table" aria-label={`ปฏิทิน ${calendarMonthLabel(month)}`}><thead><tr>{['อา.','จ.','อ.','พ.','พฤ.','ศ.','ส.'].map(d=><th key={d} scope="col">{d}</th>)}</tr></thead><tbody>
 {Array.from({length:days.length/7},(_,week)=><tr key={week}>{days.slice(week*7,week*7+7).map((day,i)=>{const items=day?calendarEventsForDay(events,day):[];return <td key={day||`blank-${i}`} className={day?'':'calendar-outside'}>{day&&<button type="button" data-calendar-day={day} tabIndex={selected===day?0:-1} aria-controls="calendar-day-details" className="calendar-day-button" aria-label={`${calendarDayLabel(day)} · ${items.length} กิจกรรม`} aria-pressed={selected===day} aria-current={today===day?'date':undefined} onClick={()=>onSelect(day)} onKeyDown={e=>move(e,day)}>
 <span className="calendar-day-number">{Number(day.slice(-2))}</span>{items.length>0&&<><span className="calendar-day-count">{items.length}<span className="visually-hidden"> กิจกรรม</span></span><span className="calendar-cell-events" aria-hidden="true">{items.slice(0,2).map(e=><span key={e.id} className={`calendar-cell-event calendar-cell-${e.status}`}>{e.status==='cancelled'?'ยกเลิก · ':e.status==='draft'?'ร่าง · ':''}{e.title}</span>)}{items.length>2&&<span>อีก {items.length-2}<span className="calendar-more-unit"> รายการ</span></span>}</span></>}
 </button>}</td>;})}</tr>)}
 </tbody></table></div>;
}

function CalendarEditor({event,onClose,onSaved}) {
 const old=event.admin_payload;const [form,setForm]=useState(()=>old?{...old,starts_at:bangkokInput(old.starts_at),ends_at:bangkokInput(old.ends_at)}:{title:'',kind:'exam',starts_at:'',ends_at:'',location:'',description:'',status:'draft',audience_mode:'all',pgys:[],user_ids:[],exam_id:null});
 const [exams,setExams]=useState([]),[ready,setReady]=useState(false);
 const [people,setPeople]=useState([]),[error,setError]=useState(''),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false);const flight=useRef(false),live=useRef(true);
 useEffect(()=>{live.current=true;Promise.all([listAdminAccounts(),managedExamsApi.list()]).then(([rows,list])=>{if(live.current){setPeople(rows.filter(x=>x.active&&x.role==='resident'));setExams(list);setReady(true);setLoading(false);}}).catch(()=>{if(live.current){setError('โหลดรายชื่อไม่สำเร็จ กรุณาปิดแล้วเปิดใหม่');setLoading(false);}});return()=>{live.current=false;};},[]);
 const heading=useRef(null), titleInput=useRef(null);
 useLayoutEffect(()=>{ focusCalendarControl(heading.current,'start'); },[]);
 useLayoutEffect(()=>{
  if(ready && document.activeElement===heading.current) titleInput.current?.focus({preventScroll:true});
 },[ready]);
 const previewPeople=people.filter(p=>form.audience_mode==='all'||(form.audience_mode==='pgy'&&form.pgys.includes(p.pgy))||(form.audience_mode==='selected'&&form.user_ids.includes(p.user_id)));
 const audienceChanged=!old||JSON.stringify([form.audience_mode,form.pgys,form.user_ids])!==JSON.stringify([old.audience_mode,old.pgys,old.user_ids]);
 const set=(key,value)=>setForm(x=>({...x,[key]:value}));
 const toggle=(key,value)=>set(key,form[key].includes(value)?form[key].filter(x=>x!==value):[...form[key],value]);
 async function submit(e){e.preventDefault();if(flight.current)return;setError('');
  let payload;try{payload={...form,title:form.title.trim(),starts_at:bangkokIso(form.starts_at),ends_at:bangkokIso(form.ends_at)};
   if(payload.ends_at<=payload.starts_at)throw new Error('เวลาสิ้นสุดต้องอยู่หลังเวลาเริ่ม');
   if(form.status==='published'&&!window.confirm(form.kind==='grand_round'?'ประกาศหัวข้อ Grand Round ตามเวลาและกลุ่มผู้เข้าร่วมที่เลือกไว้หรือไม่':'ประกาศกำหนดการให้ผู้เข้าร่วมเห็น? ขั้นตอนนี้ไม่ประกาศคะแนนสอบ'))return;
  }catch(e){setError(e.message);return;}
  flight.current=true;setBusy(true);
  try{await saveCalendar(event.id,event.version,payload);if(live.current)onSaved(payload);}catch(e){if(live.current)setError(calendarError(e));}finally{flight.current=false;if(live.current)setBusy(false);}
 }
 return <form className="calendar-editor" onSubmit={submit}><h3 ref={heading} tabIndex={-1}>{event.version?'แก้ไขกำหนดการ':'กำหนดการใหม่'}</h3><p>รายชื่อบันทึกเป็นชุด ณ เวลาจัดกิจกรรม ไม่เปลี่ยนตามการเลื่อนชั้นปี · หลังแก้กลุ่มเป้าหมาย ระบบจะจัดรายชื่อใหม่</p><fieldset disabled={busy||loading||!ready}>
 <label>{form.kind==='grand_round'?'หัวข้อ Grand Round':'ชื่อการสอบ / กิจกรรม'}<input ref={titleInput} required minLength={2} maxLength={160} value={form.title} onChange={e=>set('title',e.target.value)}/></label>
 <div className="calendar-fields"><label>ประเภท<select value={form.kind} onChange={e=>setForm(x=>({...x,kind:e.target.value,exam_id:e.target.value==='exam'?x.exam_id:null}))}>{Object.entries(CALENDAR_KINDS).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label><label>สถานะ<select aria-label="สถานะ" value={form.status} onChange={e=>set('status',e.target.value)}>{Object.entries(CALENDAR_STATUSES).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
 <label>เริ่ม (เวลาไทย)<input required type="datetime-local" value={form.starts_at} onChange={e=>set('starts_at',e.target.value)}/></label><label>สิ้นสุด (เวลาไทย)<input required type="datetime-local" value={form.ends_at} onChange={e=>set('ends_at',e.target.value)}/></label></div>
 {form.kind==='exam'&&<label>เชื่อมรายการสอบ (ไม่บังคับ)<select value={form.exam_id||''} onChange={e=>set('exam_id',e.target.value||null)}><option value="">ยังไม่เชื่อมรายการสอบ</option>{exams.map(e=><option key={e.exam_id} value={e.exam_id}>{(e.working||e.published)?.academic_year} · {(e.working||e.published)?.title}</option>)}</select><small>ผู้เข้าร่วมเห็นทางไปผลสอบเมื่อประกาศคะแนนแล้วเท่านั้น</small></label>}
 <label>สถานที่<input maxLength={200} value={form.location} onChange={e=>set('location',e.target.value)}/></label><label>รายละเอียด<textarea maxLength={2000} rows={3} value={form.description} onChange={e=>set('description',e.target.value)}/></label>
 <label>ผู้เข้าร่วม<select aria-label="ผู้เข้าร่วม" value={form.audience_mode} onChange={e=>setForm(x=>({...x,audience_mode:e.target.value,pgys:[],user_ids:[]}))}><option value="all">Resident ทุกคนที่ใช้งานอยู่</option><option value="pgy">เลือกชั้นปี</option><option value="selected">เลือกเป็นรายบุคคล</option></select></label>
 {form.kind==='grand_round' && <p className="calendar-push-note">
   <strong>เตือนล่วงหน้า 7 วัน หรือ 3 วัน</strong><br/>
   เมื่อประกาศแล้ว ระบบจะเตือนตามช่วงเวลาที่ผู้รับเลือกไว้ใน Push
   {form.audience_mode==='all' ? ' ทั้ง Resident ในรายชื่อและ Staff กับ Admin' : ' เฉพาะ Resident ในรายชื่อ'}
 </p>}
 {form.audience_mode==='pgy'&&<div className="calendar-choices">{[1,2,3,4,5].map(p=><label key={p}><input type="checkbox" checked={form.pgys.includes(p)} onChange={()=>toggle('pgys',p)}/>PGY {p}</label>)}</div>}
 {form.audience_mode==='selected'&&<div className="calendar-choices">{people.map(p=><label key={p.user_id}><input type="checkbox" checked={form.user_ids.includes(p.user_id)} onChange={()=>toggle('user_ids',p.user_id)}/>{p.full_name} · PGY {p.pgy||'—'}</label>)}</div>}
 <details><summary>{audienceChanged?`ตรวจรายชื่อเป้าหมายปัจจุบัน (${previewPeople.length} คน)`:`รายชื่อที่บันทึกไว้ (${event.participant_count} คน)`}</summary><ul>{audienceChanged?previewPeople.map(p=><li key={p.user_id}>{p.full_name} · PGY {p.pgy||'—'}</li>):(event.participants||[]).map(p=><li key={p.user_id}>{people.find(x=>x.user_id===p.user_id)?.full_name||'บัญชีที่ไม่อยู่ในรายชื่อใช้งานปัจจุบัน'} · PGY ณ จัดกิจกรรม {p.pgy_at_schedule||'—'}</li>)}</ul></details>
 {old&&<p>รายชื่อชุดปัจจุบัน {event.participant_count} คน · เปลี่ยนเวลา/สถานที่อย่างเดียวจะคงรายชื่อเดิม</p>}
 <p>หากปิดหน้าหรือขาดการเชื่อมต่อขณะบันทึก ให้โหลดล่าสุดและตรวจรายการก่อนเพิ่มใหม่</p>
 </fieldset>{error&&<p className="form-error" role="alert">{error}</p>}
 <div className="button-row"><button className="primary-button" type="submit" disabled={busy||loading||!ready}>{busy?'กำลังบันทึก…':'บันทึกกำหนดการ'}</button><button className="secondary-button" type="button" disabled={busy} onClick={onClose}>ปิด</button></div></form>;
}
