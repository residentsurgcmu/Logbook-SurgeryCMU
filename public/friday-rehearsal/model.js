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
export function newRoom() {
  return { moderators: ["staff1"], active: null, paused: false, cards: Object.fromEntries(cases.map(c => [c.id, {
    stage: 0, guest: null, image: null, done: false, speakers: [null,null,null,null], members: { presenter: [], discussion: [], faculty: [] },
  }])) };
}
export function applyAction(room, cmd, actor) {
  if (!room.moderators.includes(actor)) throw Error("ให้ Moderator ที่อยู่ในรอบเป็นผู้บันทึก");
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
    if (room.active !== item.id) {
      card.stage = 0;
      card.image = null;
      card.guest = null;
      card.done = false;
    }
    room.active = item.id;
    room.paused = false;
    return;
  }
  if (room.active !== item.id || cmd.stage !== card.stage) throw Error("อีกหน้าต่างเปลี่ยนเคสหรือขั้นแล้ว กรุณาดูจอล่าสุด");
  if (cmd.type === "pause") { room.paused = cmd.value; return; }
  if (room.paused) throw Error("กลับเข้าเคสก่อน");
  switch (cmd.type) {
    case "queue":
      room.active = null;
      break;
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
