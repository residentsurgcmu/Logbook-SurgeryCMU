export const people = [
  { id: "r1", name: "นลิน", title: "R2", role: "resident" },
  { id: "r2", name: "ธันวา", title: "R3", role: "resident" },
  { id: "r3", name: "อิงฟ้า", title: "R4", role: "resident" },
  { id: "chief", name: "กานต์", title: "Chief", role: "resident" },
  { id: "staff1", name: "วาริน", title: "อ.", role: "staff" },
  { id: "staff2", name: "ธารา", title: "อ.", role: "staff" },
  { id: "chair", name: "อรุณ", title: "Chairman", role: "staff" },
];
export const cases = [
  { id: "c1", diagnosis: "Small bowel obstruction", age: 54, sex: "หญิง", kind: "Operation", actual: "Exploratory laparotomy and adhesiolysis", media: ["แบบจำลองฝึกเย็บ · ภาพรวม", "แบบจำลองฝึกเย็บ · ภาพระยะใกล้"] },
  { id: "c2", diagnosis: "Acute cholecystitis", age: 42, sex: "ชาย", kind: "Management", actual: "Antibiotics and interval follow-up", media: [] },
  { id: "c3", diagnosis: "Acute appendicitis", age: 26, sex: "หญิง", kind: "Operation", actual: "Laparoscopic appendectomy", media: ["แบบจำลองฝึกเย็บ · ภาพรวม"] },
  { id: "c4", diagnosis: "Incarcerated inguinal hernia", age: 62, sex: "ชาย", kind: "Operation", actual: "Open inguinal hernia repair", media: [] },
  { id: "c5", diagnosis: "Adhesive small bowel obstruction following previous abdominal surgery", age: 63, sex: "หญิง", kind: "Management", actual: "Observation and follow-up", media: [] },
  { id: "c6", diagnosis: "Large bowel obstruction at the descending colon with a suspected obstructing lesion and proximal bowel dilatation", age: 72, sex: "ชาย", kind: "Operation", actual: "Left hemicolectomy", media: ["แบบจำลองฝึกเย็บ · ภาพรวม"] },
  { id: "c7", diagnosis: "Complicated appendicitis with a localized periappendiceal collection extending along the right paracolic gutter", age: 29, sex: "หญิง", kind: "Operation", actual: "Laparoscopic appendectomy", media: [] },
  { id: "c8", diagnosis: "Acute cholangitis with common bile duct stones and recurrent biliary obstruction after prior biliary intervention", age: 69, sex: "ชาย", kind: "Management", actual: "Biliary drainage", media: [] },
  { id: "c9", diagnosis: "Perforated peptic ulcer with localized free fluid and small-volume pneumoperitoneum in the upper abdomen", age: 55, sex: "ชาย", kind: "Operation", actual: "Laparoscopic repair", media: [] },
  { id: "c10", diagnosis: "Large symptomatic paraesophageal hernia with intermittent gastric volvulus and recurrent obstruction", age: 67, sex: "หญิง", kind: "Operation", actual: "Hiatal hernia repair", media: ["แบบจำลองฝึกเย็บ · ภาพรวม"] },
];
export const groups = [
  { id: "presenter", name: "ผู้นำเสนอเคส", role: "resident" },
  { id: "discussion", name: "ทีมอภิปราย", role: "resident" },
  { id: "faculty", name: "อาจารย์ที่ร่วมอภิปราย", role: "staff" },
];
export const stages = [
  { name: "นำเสนอ", mic: "ทีมเสนอเคส", nextMic: "ทีมอภิปราย", prompt: "เล่าเคสถึงจุดที่ต้องตัดสินใจ", action: "ส่งไมค์ให้ทีมอภิปราย" },
  { name: "อภิปราย", mic: "ทีมอภิปราย", nextMic: "ชีฟ / ทีมเจ้าของเคส", prompt: "จากข้อมูลตอนนี้ ทีมจะทำอะไรต่อ เพราะอะไร?", action: "เปิดแผนที่ทำจริง" },
  { name: "แผนที่ทำจริง", mic: "ชีฟ / ทีมเจ้าของเคส", nextMic: "อาจารย์ผู้สรุป", prompt: "แผนที่ทำจริง", action: "ส่งไมค์ให้อาจารย์สรุป" },
  { name: "สรุป", mic: "อาจารย์ผู้สรุป", nextMic: "Moderator", prompt: "ฝากประเด็นที่ทีมจะนำไปใช้กับเคสถัดไป", action: "จบเคสและกลับตาราง" },
];
export const personName = id => {
  const p = people.find(row => row.id === id);
  return p ? p.title + " " + p.name : "";
};
function newCard() {
  return {stage: 0, guest: null, image: null, done: false, speakers: [null,null,null,null], members: { presenter: [], discussion: [], faculty: [] }};
}
export function newRoom() {
  return { moderators: ["staff1"], active: null, paused: false, presenting: false, table: {selected: cases[0].id, size: 5},
    cards: Object.fromEntries(cases.map(c => [c.id, newCard()])) };
}
// Open an earlier rehearsal at the same case and keep any names already recorded there.
export function restoreRoom(saved) {
  if (!saved) return newRoom();
  saved.presenting ??= Boolean(saved.active);
  saved.table ??= { selected: saved.active || cases[0].id, size: 5 };
  for (const c of cases) saved.cards[c.id] ??= newCard();
  return saved;
}
export function applyAction(room, cmd, actor) {
  if (!room.moderators.includes(actor)) throw Error("ให้ Moderator ที่อยู่ในรอบเป็นผู้บันทึก");
  if (cmd.type === "start") { room.presenting = true; return; }
  if (cmd.type === "exit") { room.presenting = false; room.active = null; room.paused = false; return; }
  if (cmd.type === "table") {
    if (room.active || !room.presenting) return;
    if (cmd.size !== undefined) {
      if (![3,5].includes(cmd.size)) throw Error("เลือก 3 หรือ 5 เคสต่อหน้า");
      room.table.size = cmd.size;
    }
    if (cmd.selected !== undefined) {
      if (!cases.some(c => c.id === cmd.selected)) throw Error("ไม่พบเคสในรอบ");
      room.table.selected = cmd.selected;
    }
    return;
  }
  if (cmd.type === "moderator") {
    if (!people.some(p => p.id === cmd.person)) throw Error("กรุณาเลือกคนจากรายชื่อ");
    const list = room.moderators.filter(id => id !== cmd.person);
    if (cmd.checked) list.push(cmd.person);
    if (list.length < 1 || list.length > 2) throw Error("รอบหนึ่งต้องมี Moderator 1–2 คน");
    room.moderators = list;
    return;
  }
  const item = cases.find(row => row.id === cmd.caseId);
  if (!item) throw Error("เลือกเคสจากตารางก่อน");
  const card = room.cards[item.id];
  if (cmd.type === "member") {
    const group = groups.find(g => g.id === cmd.group);
    if (!group || !people.some(p => p.role === group.role && p.id === cmd.person)) throw Error("รายชื่อไม่ตรงกับบทบาท");
    const ids = card.members[group.id].filter(id => id !== cmd.person);
    if (cmd.checked) ids.push(cmd.person);
    card.members[group.id] = ids;
    return;
  }
  if (cmd.type === "open") {
    if (room.active === item.id) return;
    if (room.active) throw Error("อีกหน้าต่างเปิดเคสแล้ว กรุณาดูจอล่าสุด");
    card.stage = 0;
    card.image = null;
    card.guest = null;
    card.done = false;
    room.presenting = true;
    room.table.selected = item.id;
    room.active = item.id;
    room.paused = false;
    return;
  }
  if (room.active !== item.id || cmd.stage !== card.stage) throw Error("อีกหน้าต่างเปลี่ยนเคสหรือขั้นแล้ว กรุณาดูจอล่าสุด");
  if (cmd.type === "pause") { room.paused = cmd.value; return; }
  if (cmd.type === "queue") { room.active = null; room.paused = false; return; }
  if (room.paused) throw Error("กลับเข้าเคสก่อน");
  switch (cmd.type) {
    case "next":
      if (card.guest) throw Error("คืนไมค์ก่อนเปลี่ยนช่วง");
      if (card.stage === stages.length - 1) { card.done = true; room.active = null; }
      else card.stage += 1;
      break;
    case "speaker": {
      const index = cmd.slot;
      if (!Number.isInteger(index) || (index !== card.stage && index !== card.stage+1) || !stages[index]) throw Error("เลือกผู้พูดในขั้นนี้หรือขั้นถัดไป");
      const role = index === 3 ? "staff" : "resident";
      if (cmd.person && !people.some(p => p.role === role && p.id === cmd.person)) throw Error("ผู้พูดไม่ตรงกับช่วงอภิปราย");
      card.speakers ??= [null,null,null,null];
      card.speakers[index] = cmd.person || null;
      break;
    }
    case "guest":
      if (cmd.person && !people.some(p => p.role === "staff" && p.id === cmd.person)) throw Error("เลือกอาจารย์จากรายชื่อ");
      card.guest = cmd.person || null;
      break;
    case "media":
      if (card.stage < 2 || !item.media.length || (cmd.index !== null && (!Number.isInteger(cmd.index) || !item.media[cmd.index]))) throw Error("ยังเปิดภาพนี้ไม่ได้");
      card.image = cmd.index;
      break;
    default: throw Error("คำสั่งนี้ไม่พร้อมใช้งาน");
  }
}
