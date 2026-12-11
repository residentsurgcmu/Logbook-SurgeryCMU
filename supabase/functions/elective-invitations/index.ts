import { createClient } from "npm:@supabase/supabase-js@2.57.4";
import nodemailer from "npm:nodemailer@10.6.6";
import { handleElective } from "./handler.mjs";

const env = (key: string) => Deno.env.get(key) || "";
const origin = new URL(env("APP_URL") || "https://resident-surgery-logbook.vercel.app").origin;
const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), {
  auth: { persistSession: false, autoRefreshToken: false },
});
const headers = {
  "Content-Type": "application/json", "Cache-Control": "no-store", "Vary": "Origin",
  "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
};
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers });
const statuses: Record<string, number> = { ADMIN_ONLY: 403, LINK: 410, CODE: 400, SESSION: 401, WAIT: 429,
  LIMIT: 429, CODE_MAIL: 503, STALE: 409, STAGE: 409, DUPLICATE: 409, INVALID: 400, INVALID_RESIDENT: 400 };

async function send(to: string, subject: string, text: string) {
  const smtpUser = env("SMTP_USER");
  const sender = env("SMTP_FROM") || smtpUser || env("GOOGLE_GMAIL_FROM_EMAIL") || "resident.surgcmu@gmail.com";
  const escaped = text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  const html = "<p>" + escaped.replace(/https:\/\/[^\s<]+/g, url => '<a href="' + url + '">เปิดใบประเมิน Elective</a>').replaceAll("\n", "<br>") + "</p>";
  const message = { from: { name: "Resident Corner · Surgery CMU", address: sender }, to: { name: "", address: to }, subject, text, html };
  if (env("SMTP_HOST") && smtpUser && env("SMTP_PASS")) {
    const transport = nodemailer.createTransport({ host: env("SMTP_HOST"), port: Number(env("SMTP_PORT") || 465),
      secure: true, auth: { user: smtpUser, pass: env("SMTP_PASS") } });
    const receipt = await transport.sendMail(message);
    if (!receipt.accepted?.length) throw new Error("MAIL");
    return;
  }
  const tokenResponse = await fetch("https://oauth2.googleapis.com/token", { method: "POST", body: new URLSearchParams({
    client_id: env("GOOGLE_GMAIL_CLIENT_ID"), client_secret: env("GOOGLE_GMAIL_CLIENT_SECRET"),
    refresh_token: env("GOOGLE_GMAIL_REFRESH_TOKEN"), grant_type: "refresh_token",
  }) });
  if (!tokenResponse.ok) throw new Error("MAIL");
  const token = (await tokenResponse.json()).access_token;
  if (!token) throw new Error("MAIL");
  const mime = await nodemailer.createTransport({ streamTransport: true, buffer: true }).sendMail(message);
  const result = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", { method: "POST",
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: JSON.stringify({ raw: mime.message.toString("base64url") }) });
  if (!result.ok || !(await result.json()).id) throw new Error("MAIL");
}

Deno.serve(async request => {
  if (request.headers.get("Origin") && request.headers.get("Origin") !== origin) return reply({ error: "ORIGIN" }, 403);
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (request.method !== "POST") return reply({ error: "METHOD" }, 405);
  try {
    // Bound input before parsing the body (including requests without Content-Length).
    const reader = request.body?.getReader();
    if (!reader) return reply({ error: "INVALID" }, 400);
    const decoder = new TextDecoder();
    let size = 0, raw = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 256 * 1024) { await reader.cancel(); return reply({ error: "TOO_LARGE" }, 413); }
      raw += decoder.decode(value, { stream: true });
    }
    const body = JSON.parse(raw + decoder.decode());
    return reply(await handleElective(body, {
      appOrigin: origin, send,
      actor: async () => {
        const match = /^Bearer\s+(\S+)$/i.exec(request.headers.get("Authorization") || "");
        if (!match) return null;
        const { data, error } = await db.auth.getUser(match[1]);
        return error ? null : data.user?.id;
      },
      rpc: async (name: string, args: Record<string, unknown>) => {
        const { data, error } = await db.rpc(name, args);
        if (error) {
          if (error.code === "23505") throw new Error("DUPLICATE");
          if (/^(22|23)/.test(error.code)) throw new Error("INVALID");
          throw new Error(error.message);
        }
        return data;
      },
    }));
  } catch (e) {
    const code = e instanceof SyntaxError ? "INVALID" : (e instanceof Error ? e.message : "");
    if (Object.hasOwn(statuses, code)) return reply({ error: code }, statuses[code]);
    return reply({ error: "UNAVAILABLE" }, 503);
  }
});
