import { isAllowedSupabaseUrl } from "./projectGuard";

// An external evaluator never initializes the main app's Auth client or uses
// an internal user's persisted session, even when opening this on a shared device.
export async function callElectiveGuest(body) {
  const url = import.meta.env.VITE_SUPABASE_URL?.trim();
  const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();
  const allowed = ["dyiiivcyoatgmkmvgcnt", import.meta.env.VITE_ALLOWED_STAGING_PROJECT_REF?.trim()].filter(Boolean);
  if (!url || !key || !isAllowedSupabaseUrl(url, allowed)) throw new Error("UNAVAILABLE");
  const response = await fetch(new URL("/functions/v1/elective-invitations", url), {
    method: "POST", credentials: "omit", cache: "no-store", referrerPolicy: "no-referrer",
    headers: { "Content-Type": "application/json", apikey: key }, body: JSON.stringify(body),
  });
  const data = await response.json();
  if (!response.ok || data.error) throw new Error(data.error || "UNAVAILABLE");
  return data;
}
