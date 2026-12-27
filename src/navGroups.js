// Preserve every role-authorized tab, including future modules.
export const NAV_GROUPS = [
  ["พื้นที่ทำงาน", ["home", "myspace", "cases", "conference", "calendar", "schedule"]],
  ["การเรียนรู้และกิจกรรม", ["videos", "attendance", "round-admin"]],
  ["การประเมิน", ["request", "pending", "scan", "dashboard", "qr", "history", "exams", "monthly", "rcst", "elective"]],
  ["อื่นๆ", ["accounts", "notifications", "mailbox", "export", "admin", "appearance", "shortcuts"]],
];

const work = ["งานบริการ", ["cases", "schedule"]];
const meetings = ["การประชุม", ["attendance", "conference", "calendar"]];
const settings = ["ตั้งค่าและแจ้งเตือน", ["notifications", "appearance", "shortcuts"]];
const shared = [["ทางลัด", ["home", "myspace"]]];
const menus = {
  staff: [...shared, ["การประเมิน", ["pending", "scan", "monthly", "history", "dashboard", "exams"]], work,
    meetings, settings],
  resident: [...shared, work, ["การประเมิน", ["request", "qr"]],
    meetings, settings],
};

export function groupNav(nav, role = "resident") {
  const plan = menus[role] || NAV_GROUPS;
  const available = new Map(nav);
  const groups = plan.map(([title, ids]) => [title, ids.filter(id => available.has(id)).map(id => [id, available.get(id)])]);
  const known = new Set(plan.flatMap(([, ids]) => ids));
  // Only the sidebar is compact. Keep these routes for My Space, shortcuts and notifications.
  if (role === "resident") {
    for (const id of ["history", "dashboard", "exams"]) known.add(id);
  }
  const rest = nav.filter(([id]) => !known.has(id));
  if (rest.length) groups.push(["อื่นๆ", rest]);
  return groups.filter(([, items]) => items.length);
}

// Phone bottom bar: the few things each role does on the ward, with short labels.
// The fifth slot is always "เมนู", which opens the full menu drawer.
export const BOTTOM_NAV = {
  resident: [["request", "ส่งประเมิน"], ["schedule", "คิว OR"], ["attendance", "เช็กชื่อ"], ["cases", "กรอกเคสรับใหม่"]],
  staff: [["pending", "รอประเมิน"], ["dashboard", "ภาพรวม"], ["scan", "สแกน"], ["schedule", "คิว OR"]],
  admin: [["dashboard", "ภาพรวม"], ["history", "ผลประเมิน"], ["cases", "เคสรับใหม่"], ["admin", "จัดการ"]],
};

const shortLabels = { qr: "QR ของฉัน", videos: "วิดีโอ", cases: "ดูเคสรับใหม่", myspace: "My Space", attendance: "เช็กชื่อ", schedule: "คิว OR", history: "ประวัติ", dashboard: "ภาพรวม", request: "ส่งประเมิน", conference: "ประชุมศุกร์", calendar: "ปฏิทิน", notifications: "แจ้งเตือน", accounts: "บัญชี", appearance: "ธีม", exams: "ผลสอบ" };

export function shortcutOptions(role, nav) {
  const fixed = BOTTOM_NAV[role]?.[2]?.[0];
  const defaults = new Map(BOTTOM_NAV[role]);
  return nav.filter(([id]) => id !== fixed && id !== "shortcuts")
    .map(([id, label]) => [id, defaults.get(id) || shortLabels[id] || label]);
}

export function bottomNav(role, nav, preference) {
  const defaults = BOTTOM_NAV[role] || [];
  const allowed = new Set(nav.map(([id]) => id));
  const choices = new Map(shortcutOptions(role, nav));
  // Retired destinations must not reset unrelated personalized slots.
  if (Array.isArray(preference) && preference.length === 3 && preference.some(id => ["videos", "accounts"].includes(id) && !allowed.has(id))) {
    const occupied = new Set(preference);
    const replacements = [...defaults.map(([id]) => id), ...choices.keys()].filter(id => choices.has(id));
    preference = preference.map(id => {
      if (allowed.has(id) || !["videos", "accounts"].includes(id)) return id;
      const replacement = replacements.find(key => !occupied.has(key));
      occupied.add(replacement);
      return replacement;
    });
  }
  if (["resident", "staff"].includes(role) && Array.isArray(preference) && preference.length === 3 &&
      new Set(preference).size === 3 && preference.every(id => choices.has(id))) {
    const items = preference.map(id => [id, choices.get(id)]);
    items.splice(2, 0, defaults[2]);
    return items.filter(([id]) => allowed.has(id));
  }
  return defaults.filter(([id]) => allowed.has(id));
}
