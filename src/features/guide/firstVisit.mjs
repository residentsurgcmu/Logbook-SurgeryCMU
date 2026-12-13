// This is a preference, never an access check. Store only an opaque key and a
// single marker, separately for each role and account on the same device.
const shown = new Set();
export async function claimWelcome(role, id, env = globalThis) {
  if (!id || !["resident", "staff", "admin"].includes(role)) return false;
  const scope = JSON.stringify([role, id]);
  if (shown.has(scope)) return false;
  shown.add(scope);
  try {
    const bytes = await env.crypto.subtle.digest("SHA-256", new TextEncoder().encode(scope));
    const hash = Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, "0")).join("");
    const key = "rc:welcome:1:" + hash;
    if (env.localStorage.getItem(key) === "1") return false;
    env.localStorage.setItem(key, "1");
  } catch { /* Private browsers still get only one invitation during this session. */ }
  return true;
}
