export const groups = [
  ['education','งานการศึกษา',['dashboard','history','monthly','elective','rcst','exams']],
  ['activities','กิจกรรมและงานบริการ',['cases','conference','round-admin','calendar']],
  ['office','บริหารจัดการ',['admin','export','mailbox']],
  ['other','อื่น ๆ และการตั้งค่า',['videos','schedule','accounts','appearance']]
]
export function menuGroups(nav) {
  const allowed = new Map(nav)
  const take = keys => keys.filter(key=>allowed.has(key)).map(key=>[key,allowed.get(key)])
  const known = new Set(['home','notifications',...groups.flatMap(g=>g[2])])
  const extra = nav.filter(([k])=>!known.has(k))
  return groups.map(([id,label,keys])=>[id,label,[...take(keys),...(id==='other'?extra:[])]])
    .filter(g=>g[2].length)
}
export function preferences(key) {
  try {
    const stored = JSON.parse(localStorage.getItem(key))
    if (stored && Array.isArray(stored.open)) return {slim:stored.slim===true,open:groups.map(g=>g[0]).filter(id=>stored.open.includes(id))}
  } catch { /* Storage can be disabled. */ }
  return {slim:false,open:['education']}
}
export const stageNames = {published:'ประกาศแล้ว',collect:'เปิดรับใบคะแนน',review:'รอสรุปหน่วย',sign:'รอลงนาม',notified:'รอประกาศผล'}
export const filters = {
  all:['ทั้งหมด',()=>true],
  monthly:['ประเมินค้าง',p=>p.rounds.some(r=>r.stage!=='published')],
  cases:['มีเคส',p=>p.mapped && p.found>0],
  log:['ไม่มีรายงาน',p=>p.mapped && p.found==null],
  essential:['Essential',p=>p.essential && (p.essential.review>0 || p.essential.met<p.essential.total)],
  submitted:['ส่งแล้ว',p=>p.submitted>0],
  unsent:['ยังไม่ส่ง',p=>p.submitted===0],
  pending:['รอประเมิน',p=>p.pending>0],
  exam:['รอผลสอบ',p=>p.exam==='pending'],
  zero:['0 เคส',p=>p.mapped && p.found===0],
  attendance:['มีเช็กชื่อ',p=>p.attendance>0],
  unmapped:['ไม่อยู่ใน Mapping',p=>p.mapped===false]
}
for(const [stage,label] of Object.entries(stageNames))filters[stage]=[label,p=>p.rounds.some(r=>r.stage===stage)]
export function cohort(residents,tests=false,year=''){
  return residents.filter(p=>p.isTest===tests&&(!year||p.pgy===Number(year)))
}
export function summary(rows) {
  const counts = Object.fromEntries(Object.entries(filters).map(([k,[,test]])=>[k,rows.filter(test).length]))
  const rounds = rows.flatMap(p=>p.rounds)
  const stages = Object.keys(stageNames).map(k=>({id:k,n:rounds.filter(r=>r.stage===k).length}))
  const mapped = rows.filter(p=>p.mapped).length
  const pendingForms=rows.reduce((n,p)=>n+p.pending,0)
  return {pendingForms,counts,stages,rounds,mapped,reports:mapped-counts.log,exams:rows.filter(p=>p.exam).length,
    badges:{monthly:rounds.length-stages[0].n,rcst:counts.log,dashboard:counts.pending,exams:counts.exam}}
}
export function bangkokMonth(now=new Date()) {
  return new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Bangkok',year:'numeric',month:'2-digit'}).format(now)
}
