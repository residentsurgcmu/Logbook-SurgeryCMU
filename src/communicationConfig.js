import { isAllowedSupabaseUrl } from "./projectGuard";

// Public application-server key only. Restrict the live defaults to the
// official deployment and project. Preview builds require explicit opt-in.
const origin = import.meta.env.VITE_APP_URL?.trim().replace(/\/+$/, "");
const live = Boolean(import.meta.env.PROD && origin && globalThis.location?.origin === origin &&
  isAllowedSupabaseUrl(import.meta.env.VITE_SUPABASE_URL, ["dyiiivcyoatgmkmvgcnt"]));
const livePublicKey = "BCuc11auzJgp4ssNd4fYodSGGX83B_tHkpvjA8B9lSsv6b4skpYGSr-kw3YpFZjX_CUw6VXdbR8xXxwvW_AEclU";
export const mailboxEnabled = (import.meta.env.VITE_RC_SUPPORT_MAILBOX ?? String(live)) === "true";
export const pushPublicKey = (import.meta.env.VITE_RC_MONTHLY_PUSH_PUBLIC_KEY ?? (live ? livePublicKey : "")).trim();
