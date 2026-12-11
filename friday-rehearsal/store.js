import { newRoom, restoreRoom, applyAction } from "./model.js";

export async function openRoom(onChange) {
  // Serial read-write transactions merge both moderators' commands against current state.
  let db;
  try {
    db = await new Promise((resolve, reject) => {
      const open = indexedDB.open("rc-friday-rehearsal-v1", 1);
      open.onupgradeneeded = () => open.result.createObjectStore("rooms");
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
  } catch {
    let room = newRoom();
    return { persistent: false, read: async () => room, act: async (cmd, actor) => { const next = structuredClone(room); applyAction(next, cmd, actor); room = next; return next; } };
  }
  const channel = typeof BroadcastChannel === "function" ? new BroadcastChannel("rc-friday-rehearsal-v1") : null;
  if (channel) channel.onmessage = onChange;
  const changed = e => { if (e.key === "rc-friday-signal") onChange(); };
  window.addEventListener("storage", changed);
  window.addEventListener("focus", onChange);
  function transact(cmd, actor) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction("rooms", cmd ? "readwrite" : "readonly");
      const table = tx.objectStore("rooms");
      const read = table.get("example");
      let updated, problem;
      read.onsuccess = () => {
        updated = restoreRoom(read.result);
        if (cmd) {
          try { applyAction(updated, cmd, actor); table.put(updated, "example"); }
          catch (error) { problem = error; tx.abort(); }
        }
      };
      tx.onabort = () => reject(problem || tx.error || Error("บันทึกไม่สำเร็จ"));
      tx.onerror = () => reject(tx.error || Error("บันทึกไม่สำเร็จ"));
      tx.oncomplete = () => {
        if (cmd) {
          channel?.postMessage("changed");
          if (!channel) { try { localStorage.setItem("rc-friday-signal", String(Math.random())); } catch {} }
        }
        resolve(updated);
      };
    });
  }
  function close() {
    window.removeEventListener("storage", changed);
    window.removeEventListener("focus", onChange);
    channel?.close();
    db.close();
  }
  return { persistent: true, read: () => transact(), act: transact, close };
}
