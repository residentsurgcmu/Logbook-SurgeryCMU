import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { passwordConfirmation, hasPasswordRecoveryLink, isJwtIssuedInFutureError, isPasswordSetupRoute, normalizeResidentEmail, passwordResetRedirect, residentRoles, residentSessionClockErrorMessage, retryResidentClockSkew, shouldLoadResidentWorkspace } from "../src/residentAuth.js";

test("Resident authentication exposes exactly Resident, Staff, and Admin roles", () => {
  assert.deepEqual(residentRoles, ["resident", "staff", "admin"]);
});

test("password reset targets the dedicated SPA route and recognizes invite/recovery links", () => {
  assert.equal(passwordResetRedirect("https://resident-surgery-logbook.vercel.app"), "https://resident-surgery-logbook.vercel.app/reset-password");
  assert.equal(hasPasswordRecoveryLink({ search: "?type=invite", hash: "" }), true);
  assert.equal(hasPasswordRecoveryLink({ search: "", hash: "#access_token=token&type=recovery" }), true);
  assert.equal(hasPasswordRecoveryLink({ search: "", hash: "" }), false);
  assert.equal(isPasswordSetupRoute({ pathname: "/reset-password", search: "", hash: "" }), true);
  assert.equal(shouldLoadResidentWorkspace({ pathname: "/reset-password", search: "", hash: "" }), false);
  assert.equal(shouldLoadResidentWorkspace({ pathname: "/forgot-password", search: "", hash: "" }), false);
  assert.equal(shouldLoadResidentWorkspace({ pathname: "/", search: "", hash: "" }), true);
});

test("RLS helpers are executable only while evaluating authenticated policies", async () => {
  const sql = await readFile(new URL("../supabase/migrations/20260909093203_fix_resident_rls_helper_permissions.sql", import.meta.url), "utf8");
  assert.match(sql, /grant execute on function private\.resident_role_is\(public\.resident_system_role\) to authenticated/);
  assert.match(sql, /grant execute on function private\.resident_can_evaluate\(uuid\) to authenticated/);
  assert.match(sql, /revoke all on function private\.resident_role_is\(public\.resident_system_role\) from public, anon/);
  assert.match(sql, /revoke all on function private\.resident_can_evaluate\(uuid\) from public, anon/);
  assert.match(sql, /has_function_privilege\('authenticated'/);
  assert.match(sql, /has_function_privilege\('anon'/);
  assert.match(sql, /has_function_privilege\('public'/);
});

test("recovery UI obtains only an Auth session before rendering password setup", async () => {
  const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  assert.match(app, /if \(setupRoute\) getResidentSession\(\)\.then\(startPasswordSetup\)/);
  assert.match(app, /event === "PASSWORD_RECOVERY"[\s\S]*?startPasswordSetup\(session\); return;/);
  assert.doesNotMatch(app, /if \(setupRoute\) refresh\(\)/);
  assert.match(app, /PasswordSetupUnavailable/);
});

test("email normalization is stable before login, invite, and recovery calls", () => {
  assert.equal(normalizeResidentEmail("  Faculty@CMU.AC.TH "), "faculty@cmu.ac.th");
});

test("fresh JWT timing errors retry reads without discarding the session", async () => {
  assert.equal(isJwtIssuedInFutureError(new Error("JWT issued at future")), true);
  assert.equal(isJwtIssuedInFutureError({ code: "PGRST303", message: "JWT issued at future" }), true);
  assert.equal(isJwtIssuedInFutureError(new Error("Invalid login credentials")), false);
  assert.match(residentSessionClockErrorMessage, /ตรวจสอบเซสชันอีกครั้ง/);
  assert.doesNotMatch(residentSessionClockErrorMessage, /JWT issued at future/i);
  let attempts = 0;
  const result = await retryResidentClockSkew(async () => {
    attempts += 1;
    if (attempts < 3) throw { code: "PGRST303", message: "JWT issued at future" };
    return "workspace";
  }, { delays: [0, 0], wait: async () => {} });
  assert.equal(result, "workspace");
  assert.equal(attempts, 3);
  await assert.rejects(() => retryResidentClockSkew(async () => { throw new Error("Invalid login credentials"); }, { delays: [0], wait: async () => {} }), /Invalid login credentials/);
  await assert.rejects(() => retryResidentClockSkew(async () => { throw new Error("JWT issued at future"); }, { delays: [0], wait: async () => {} }), (error) => error.code === "RESIDENT_SESSION_CLOCK_SKEW" && error.message === residentSessionClockErrorMessage);
  const api = await readFile(new URL("../src/residentApi.js", import.meta.url), "utf8");
  const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  assert.doesNotMatch(api.slice(api.indexOf("export async function loadResidentWorkspace"), api.indexOf("export async function syncSourceTemplates")), /refreshSession\(\)|signOut\(/);
  assert.match(app, /retryResidentClockSkew\(loadResidentWorkspace\)/);
  assert.match(app, /onRetrySession=\{refresh\}/);
});

test("migration keeps legacy evaluator accounts as Staff and imports the workbook directory", async () => {
  const sql = await readFile(new URL("../supabase/migrations/20260908090000_add_resident_staff_directory_and_password_reset.sql", import.meta.url), "utf8");
  assert.match(sql, /rename value 'evaluator' to 'staff'/);
  assert.match(sql, /create table if not exists public\.resident_staff_directory/);
  assert.equal((sql.match(/^  \('/gm) || []).length, 35);
  assert.match(sql, /resident_staff_directory_admin_select/);
  assert.match(sql, /revoke all on table public\.resident_staff_directory from anon, authenticated/);
});

test("Admin can provision Staff with a unit without overwriting existing Resident or Admin roles", async () => {
  const functionSource = await readFile(new URL("../supabase/functions/resident-admin/index.ts", import.meta.url), "utf8");
  const platformSource = await readFile(new URL("../src/features/ResidentPlatform.jsx", import.meta.url), "utf8");
  const apiSource = await readFile(new URL("../src/residentApi.js", import.meta.url), "utf8");
  assert.match(functionSource, /callerRole\.role !== "admin"/);
  assert.match(functionSource, /action === "invite_staff"/);
  assert.match(functionSource, /resident_staff_directory/);
  assert.match(functionSource, /redirectTo: resetPasswordUrl\(\)/);
  assert.match(functionSource, /\["resident", "staff", "admin"\]\.includes\(role\)/);
  assert.match(functionSource, /role === "staff" && !hasLength\(unitName, 2, 80\)/);
  // RC-02a-1 / D-011: the account is created by one database function that never overwrites
  // (it also creates and links the Staff list entry); an existing email is refused with ACCOUNT_EXISTS.
  const accountsSql = await readFile(new URL("../supabase/migrations/20261018090000_accounts_piece1_edit_deactivate.sql", import.meta.url), "utf8");
  assert.match(functionSource, /rpc\("admin_provision_account_internal"/);
  assert.match(functionSource, /if \(profileId\) return accountExists\(profileId\);/);
  assert.doesNotMatch(functionSource, /\.upsert\(/);
  assert.match(accountsSql, /insert into public\.resident_staff_directory \(email, full_name, unit_name, active\)/);
  assert.match(accountsSql, /set auth_user_id = p_user_id, invited_at = now\(\)/);
  assert.match(platformSource, /เพิ่มบัญชี Resident \/ Staff \/ Admin/);
  assert.match(platformSource, /<option value="staff">Staff<\/option>/);
  assert.match(platformSource, /account\.role === "staff"[\s\S]*?minLength="2"[\s\S]*?maxLength="80"[\s\S]*?required/);
  assert.match(apiSource, /\{ fullName, email, role, pgy, unitName \}/);
  assert.match(apiSource, /email: normalizeResidentEmail\(email\)/);
});

test("confirmation links only accept invitation or recovery hashes, never auto-login data", () => {
  for (const type of ["invite", "recovery"]) {
    const location = { pathname: "/confirm-password", hash: `#token_hash=${"a".repeat(64)}&type=${type}`, search: "" };
    assert.deepEqual(passwordConfirmation(location), { token_hash: "a".repeat(64), type });
    assert.equal(shouldLoadResidentWorkspace(location), false);
  }
  for (const hash of ["", "#token_hash=x&type=invite", `#token_hash=${"a".repeat(64)}&type=signup`, `#token_hash=${"a".repeat(64)}&type=invite&type=recovery`, `#token_hash=${"a".repeat(64)}&token_hash=${"b".repeat(64)}&type=invite`]) {
    assert.equal(passwordConfirmation({ pathname: "/confirm-password", hash }), null);
  }
  assert.equal(passwordConfirmation({ pathname: "/reset-password", hash: `#token_hash=${"a".repeat(64)}&type=invite` }), null);
});
