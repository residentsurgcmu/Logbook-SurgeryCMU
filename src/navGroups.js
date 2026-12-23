// Preserve every role-authorized tab, including future modules.
export const NAV_GROUPS = [
  ["พื้นที่ทำงาน", ["home", "myspace", "cases", "conference", "calendar", "schedule"]],
  ["การเรียนรู้และกิจกรรม", ["videos", "attendance", "round-admin"]],
  ["การประเมิน", ["request", "pending", "scan", "dashboard", "qr", "history", "exams", "monthly", "rcst", "elective"]],
  ["อื่นๆ", ["accounts", "notifications", "mailbox", "export", "admin", "appearance", "shortcuts"]],
];

export function groupNav(nav, role = "resident") {
  const known = new Set(NAV_GROUPS.flatMap(([, ids]) => ids));
  const groups = NAV_GROUPS.map(([title, ids]) => [title, nav.filter(([id]) => ids.includes(id))]);
  groups[groups.length - 1][1].push(...nav.filter(([id]) => !known.has(id)));
  // Staff reach their assessment queue before service and teaching links.
  if (role === "staff") groups.splice(1, 0, ...groups.splice(2, 1));
  return groups.filter(([, items]) => items.length);
}

// Phone bottom bar: the few things each role does on the ward, with short labels.
// The fifth slot is always "เพิ่มเติม", which opens the full menu drawer.
export const BOTTOM_NAV = {
  resident: [["request", "ส่งประเมิน"], ["schedule", "คิว OR"], ["attendance", "เช็กชื่อ"], ["cases", "เคสรับใหม่"]],
  staff: [["pending", "รอประเมิน"], ["dashboard", "ภาพรวม"], ["scan", "สแกน"], ["schedule", "คิว OR"]],
  admin: [["dashboard", "ภาพรวม"], ["history", "ผลประเมิน"], ["cases", "เคส"], ["admin", "จัดการ"]],
};

const shortLabels = { qr: "QR ของฉัน", videos: "วิดีโอ", cases: "เคสรับใหม่", myspace: "My Space", attendance: "เช็กชื่อ", schedule: "คิว OR", history: "ประวัติ", dashboard: "ภาพรวม", request: "ส่งประเมิน", conference: "ประชุมศุกร์", calendar: "ปฏิทิน", notifications: "แจ้งเตือน", accounts: "บัญชี", appearance: "ธีม", exams: "ผลสอบ" };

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
  if (["resident", "staff"].includes(role) && Array.isArray(preference) && preference.length === 3 &&
      new Set(preference).size === 3 && preference.every(id => choices.has(id))) {
    const items = preference.map(id => [id, choices.get(id)]);
    items.splice(2, 0, defaults[2]);
    return items.filter(([id]) => allowed.has(id));
  }
  return defaults.filter(([id]) => allowed.has(id));
}
