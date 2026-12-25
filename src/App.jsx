import { parseRoundToken } from "./roundSchedule";
import React, { useEffect, useRef, useState } from "react";
import { confirmPasswordLink, getResidentSession, onAuthChange, loadResidentWorkspace, requestPasswordReset, signIn, signOut, updatePassword } from "./residentApi";
import ResidentPlatform from "./features/ResidentPlatform";
import FridayDiscussionSession from "./features/FridayDiscussionSession";
import { clearHomeScreenBadge } from "./features/HomeScreenBadge";
import { StudentLoginCard } from "./features/systemSwitcher/SystemSwitcher";
import LoginAppearance from "./components/LoginAppearance";
import { createAppearancePreference, THEME_PREFERENCE_KEY } from "./loginThemes.mjs";
import { passwordConfirmation, isPasswordSetupRoute, keepWorkspaceOnRefreshError, residentRoleLabels, residentRoles, retryResidentClockSkew, shouldLoadResidentWorkspace } from "./residentAuth";

function Login({ theme, onLogin, onRequestReset, onRetrySession, recoverable, error, initialMessage }) {
  const [role, setRole] = useState("resident"); const [email, setEmail] = useState(""); const [password, setPassword] = useState(""); const [mode, setMode] = useState(() => window.location.pathname === "/forgot-password" ? "reset" : "login"); const [busy, setBusy] = useState(false); const [localError, setLocalError] = useState(""); const [message, setMessage] = useState(initialMessage || "");
  const fromMeeting = mode === "login" && !!parseRoundToken(window.location.pathname);
  const modeHeading = useRef(null);
  useEffect(() => {
    if (mode === "reset") modeHeading.current?.focus();
  }, [mode]);
  async function submit(event) {
    event.preventDefault(); setBusy(true); setLocalError(""); setMessage("");
    try {
      if (mode === "reset") setMessage(await onRequestReset(email));
      else await onLogin({ email, password, role });
    } catch (nextError) { setLocalError(nextError.message === "Invalid login credentials" ? "อีเมลหรือรหัสผ่านไม่ถูกต้อง" : nextError.message); } finally { setBusy(false); }
  }
  function changeMode(next) {
    if (["/", "/forgot-password"].includes(window.location.pathname)) {
      window.history.replaceState({}, document.title, (next === "reset" ? "/forgot-password" : "/") + window.location.search);
    }
    setMode(next); setLocalError(""); setMessage("");
  }
  async function retrySession() {
    setBusy(true); setLocalError("");
    try { await onRetrySession(); } finally { setBusy(false); }
  }
  return <LoginAppearance theme={theme} introRole={mode === "login" ? role : null} playLogo={mode === "login"} label={mode === "reset" ? "ลืมรหัสผ่าน" : "เข้าสู่ระบบ Resident Corner"}><form onSubmit={submit}>
    {fromMeeting&&<div className="cc-login"><strong>เช็คชื่อประชุม · Resident Corner</strong>
      <br/>ใช้บัญชี RC ของภาควิชาศัลยศาสตร์ ซึ่งแยกจาก Logbook นักศึกษาแพทย์
    </div>}
    <h2 tabIndex={-1} ref={modeHeading}>{mode === "reset" ? "ลืมรหัสผ่าน" : `เข้าสู่ระบบ ${residentRoleLabels[role]}`}</h2>{mode === "reset" && <p className="lg-reset-copy">กรอกอีเมลของบัญชี<wbr /> ที่ภาควิชาสร้างหรือเชิญให้ใช้งาน</p>}{mode === "login" && <fieldset className="resident-role-selector"><legend>บทบาทผู้ใช้งาน</legend><div>{residentRoles.map((item) => <button key={item} type="button" className={role === item ? "active" : ""} aria-pressed={role === item} onClick={() => { setRole(item); setLocalError(""); }}>{residentRoleLabels[item]}</button>)}</div></fieldset>}<label>อีเมล<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} required autoComplete="username" /></label>{mode === "login" && <label>รหัสผ่าน<input type="password" value={password} onChange={(event) => setPassword(event.target.value)} required autoComplete="current-password" /></label>}{mode === "login" && <button className="forgot-password-button" type="button" onClick={() => changeMode("reset")}>ลืมรหัสผ่าน?</button>}{localError && <p className="form-error" role="alert">{localError || error}</p>}{!localError && error && <p className="form-error" role="alert">{error}</p>}{message && <p className="form-success" role="status">{message}</p>}{recoverable && mode === "login" && <button className="secondary-button" type="button" disabled={busy} onClick={retrySession}>{busy ? "กำลังตรวจสอบ…" : "ตรวจสอบเซสชันอีกครั้ง"}</button>}<button className="primary-button" disabled={busy}>{busy ? "กำลังดำเนินการ…" : mode === "reset" ? "ส่งลิงก์ตั้งรหัสผ่านใหม่" : fromMeeting && role !== "admin" ? "เข้าสู่ระบบและเช็คชื่อ" : "เข้าสู่ระบบ"}</button>
    {mode === "login" && <StudentLoginCard />}
    {mode === "reset" && <button className="login-mode-button" type="button" onClick={() => changeMode("login")}>กลับไปเข้าสู่ระบบ</button>}</form></LoginAppearance>;
}

function PasswordSetup({ theme, onSave }) {
  const [password, setPassword] = useState(""); const [confirmPassword, setConfirmPassword] = useState(""); const [busy, setBusy] = useState(false); const [error, setError] = useState("");
  async function submit(event) {
    event.preventDefault(); setError("");
    if (password.length < 8) return setError("รหัสผ่านต้องมีอย่างน้อย 8 ตัวอักษร");
    if (password !== confirmPassword) return setError("รหัสผ่านทั้งสองช่องไม่ตรงกัน");
    setBusy(true); try { await onSave(password); } catch (nextError) { setError(nextError.message || "ไม่สามารถตั้งรหัสผ่านได้"); } finally { setBusy(false); }
  }
  return <LoginAppearance theme={theme} label="ตั้งรหัสผ่านใหม่"><form onSubmit={submit}><h2>ตั้งรหัสผ่านใหม่</h2><label>รหัสผ่านใหม่<input type="password" value={password} onChange={(event) => setPassword(event.target.value)} required minLength={8} autoComplete="new-password" /></label><label>ยืนยันรหัสผ่าน<input type="password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} required minLength={8} autoComplete="new-password" /></label>{error && <p className="form-error">{error}</p>}<button className="primary-button" disabled={busy}>{busy ? "กำลังบันทึก…" : "บันทึกรหัสผ่าน"}</button></form></LoginAppearance>;
}

function PasswordSetupUnavailable({ theme, onRequestNewLink, onReturnToLogin }) {
  return <LoginAppearance theme={theme} label="ลิงก์ตั้งรหัสผ่านใช้ไม่ได้">
    <div className="lg-recovery-actions">
      <h2>ลิงก์ตั้งรหัสผ่านใช้ไม่ได้</h2>
      <p>ลิงก์อาจหมดอายุหรือถูกใช้แล้ว ขอรับลิงก์ใหม่ทางอีเมลของคุณได้</p>
      <button className="primary-button" type="button" onClick={onRequestNewLink}>ขอลิงก์ใหม่</button>
      <button className="secondary-button" type="button" onClick={onReturnToLogin}>กลับไปหน้าเข้าสู่ระบบ</button>
    </div>
  </LoginAppearance>;
}

function PasswordLinkConfirmation({ theme, confirmation, onConfirm, onReturn, onRequestNewLink }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const inFlight = useRef(false);
  async function confirm() {
    if (inFlight.current) return;
    inFlight.current = true; setBusy(true); setError("");
    try { await onConfirm(confirmation); }
    catch { setError("ยืนยันลิงก์ไม่สำเร็จ ลิงก์อาจหมดอายุหรือถูกใช้แล้ว"); }
    finally { inFlight.current = false; setBusy(false); }
  }
  return <LoginAppearance theme={theme} label="ยืนยันการตั้งรหัสผ่าน">
    <div className="lg-recovery-actions">
      <h2>{confirmation.type === "invite" ? "ยินดีต้อนรับสู่ Resident Corner" : "ยืนยันการตั้งรหัสผ่าน"}</h2>
      <p>เปิดหน้านี้อย่างเดียวยังไม่ใช้สิทธิ์ในลิงก์ กรุณากดยืนยันเมื่อพร้อม</p>
      {error && <><p className="form-error" role="alert">{error}</p><button className="primary-button" type="button" disabled={busy} onClick={onRequestNewLink}>ขอลิงก์ใหม่</button></>}
      <button className={error ? "secondary-button" : "primary-button"} type="button" disabled={busy} onClick={confirm}>{busy ? "กำลังยืนยัน…" : error ? "ลองยืนยันอีกครั้ง" : "ยืนยันและตั้งรหัสผ่าน"}</button>
      <button className="secondary-button" type="button" disabled={busy} onClick={onReturn}>กลับไปหน้าเข้าสู่ระบบ</button>
    </div></LoginAppearance>;
}

function browserAppearance() {
  let storage, tabStorage, locks;
  try { storage = window.localStorage; } catch { /* Optional. */ }
  try { tabStorage = window.sessionStorage; } catch { /* Optional. */ }
  try { locks = navigator.locks; } catch { /* Optional. */ }
  return createAppearancePreference({ storage, tabStorage, locks });
}

export default function App() {
  const [confirmation, setConfirmation] = useState(() => passwordConfirmation(window.location));
  const confirmRoute = useRef(window.location.pathname === "/confirm-password");
  const [workspace, setWorkspace] = useState(undefined); const [error, setError] = useState(""); const [recoverable, setRecoverable] = useState(false); const [authMessage, setAuthMessage] = useState(""); const [needsPassword, setNeedsPassword] = useState(() => isPasswordSetupRoute(window.location)); const [passwordSession, setPasswordSession] = useState(() => isPasswordSetupRoute(window.location) ? undefined : null);
  const [appearance] = useState(browserAppearance);
  const [theme, setTheme] = useState(appearance.current);
  useEffect(() => {
    let mounted = true;
    function syncTheme(event) {
      if (event.key === THEME_PREFERENCE_KEY) {
        setTheme(appearance.sync());
      }
    }
    window.addEventListener("storage", syncTheme);
    appearance.resolve().then(() => { if (mounted) setTheme(appearance.current()); });
    return () => { mounted = false; window.removeEventListener("storage", syncTheme); };
  }, [appearance]);
  const refreshInFlight = useRef(null);
  const refreshQueued = useRef(null);
  const loginRole = useRef(null);
  const [playWelcome, setPlayWelcome] = useState(false);
  const roleMismatch = useRef("");
  const [staleRefresh, setStaleRefresh] = useState(false);
  const workspaceRef = useRef(undefined);
  useEffect(() => { workspaceRef.current = workspace; }, [workspace]);
  useEffect(() => { if (workspace === null || workspace?.unauthorized) clearHomeScreenBadge(); }, [workspace]);
  function refresh() {
    if (refreshInFlight.current) {
      // A caller that just saved needs data read after its write, but the
      // running reload may have queried before it. Chain one follow-up reload.
      if (!refreshQueued.current) refreshQueued.current = refreshInFlight.current.then(() => { refreshQueued.current = null; return refresh(); });
      return refreshQueued.current;
    }
    const pending = (async () => {
      setError(""); setRecoverable(false);
      try {
        const next = await retryResidentClockSkew(loadResidentWorkspace);
        const chosenRole = loginRole.current; if (next?.user) loginRole.current = null;
        // The role buttons on Login must mean something: refuse a sign-in whose
        // account role differs instead of silently opening another role's UI.
        if (chosenRole && next?.user && next.user.role !== chosenRole) {
          roleMismatch.current = `บัญชีนี้เป็นบทบาท ${residentRoleLabels[next.user.role] || next.user.role} กรุณาเลือกบทบาทให้ตรงกับบัญชี`;
          await signOut();
          setError(roleMismatch.current); setWorkspace(null); return;
        }
        // A reload queued behind the refused sign-in finds no session; keep
        // the mismatch message instead of clearing it.
        if (next?.user) roleMismatch.current = ""; else if (roleMismatch.current) setError(roleMismatch.current);
        // Only explicit sign-in plays the welcome, never a restored session.
        if (!workspaceRef.current?.user || !next?.user) setPlayWelcome(Boolean(chosenRole && next?.user));
        setWorkspace(next); setStaleRefresh(false);
      }
      catch (nextError) {
        // A background reload (token refresh, tab wake-up) that fails on a flaky
        // network must not throw a signed-in user back to Login and lose their
        // unsaved form. Keep the current workspace; the next refresh retries.
        // A real sign-out still arrives as SIGNED_OUT and clears the workspace.
        if (keepWorkspaceOnRefreshError(workspaceRef.current, nextError)) { console.warn("Resident workspace refresh failed; keeping current workspace", nextError); setStaleRefresh(true); return; }
        setError(nextError.message || "ไม่สามารถเชื่อมต่อระบบได้"); setRecoverable(nextError.code === "RESIDENT_SESSION_CLOCK_SKEW"); setWorkspace(null);
      }
    })();
    refreshInFlight.current = pending;
    void pending.finally(() => { if (refreshInFlight.current === pending) refreshInFlight.current = null; });
    return pending;
  }
  useEffect(() => {
    let active = true;
    const startPasswordSetup = (session) => { if (!active) return; setNeedsPassword(true); setPasswordSession(session || null); };
    const setupRoute = isPasswordSetupRoute(window.location);
    const loadOnMount = !confirmRoute.current && shouldLoadResidentWorkspace(window.location);
    if (confirmRoute.current) {
      // Drop the secret from browser history before rendering; no network exchange.
      window.history.replaceState({}, document.title, "/confirm-password");
    }
    else if (setupRoute) getResidentSession().then(startPasswordSetup).catch(() => startPasswordSetup(null));
    else if (window.location.pathname === "/forgot-password") setWorkspace(null);
    else refresh();
    const { data: listener } = onAuthChange((event, session) => {
      if (confirmRoute.current) return;
      if (event === "PASSWORD_RECOVERY") { startPasswordSetup(session); return; }
      if (isPasswordSetupRoute(window.location)) { if (session) startPasswordSetup(session); return; }
      // The explicit mount refresh already reads the current session. Replaying
      // INITIAL_SESSION would queue a second full workspace behind that load.
      // Later auth events and post-save refreshes still get a fresh read.
      if (loadOnMount && event === "INITIAL_SESSION") return;
      if (session && shouldLoadResidentWorkspace(window.location)) refresh();
      else setWorkspace(null);
    });
    return () => { active = false; listener.subscription.unsubscribe(); };
  }, []);
  function leavePasswordSetup(path) {
    window.history.replaceState({}, document.title, path);
    confirmRoute.current = false; setConfirmation(null); setNeedsPassword(false); setPasswordSession(null);
    setWorkspace(null); setError(""); setAuthMessage("");
  }
  const returnToLogin = () => leavePasswordSetup("/");
  const requestNewLink = () => leavePasswordSetup("/forgot-password");
  if (!theme) return <div className="resident-loading" role="status">กำลังเปิด Resident Corner…</div>;
  if (confirmRoute.current) {
    if (!confirmation) return <PasswordSetupUnavailable theme={theme} onRequestNewLink={requestNewLink} onReturnToLogin={returnToLogin} />;
    return <PasswordLinkConfirmation theme={theme} confirmation={confirmation} onReturn={returnToLogin} onRequestNewLink={requestNewLink} onConfirm={async (value) => {
      const session = await confirmPasswordLink(value);
      window.history.replaceState({}, document.title, "/reset-password");
      confirmRoute.current = false; setConfirmation(null); setNeedsPassword(true); setPasswordSession(session);
    }} />;
  }
  if (needsPassword) {
    if (passwordSession === undefined) return <div className="resident-loading" data-workspace-theme={theme} role="status">กำลังตรวจสอบลิงก์ตั้งรหัสผ่าน…</div>;
    if (!passwordSession) return <PasswordSetupUnavailable theme={theme} onRequestNewLink={requestNewLink} onReturnToLogin={returnToLogin} />;
    return <PasswordSetup theme={theme} onSave={async (password) => { await updatePassword(password); await signOut(); window.history.replaceState({}, document.title, "/"); setNeedsPassword(false); setPasswordSession(null); setAuthMessage("ตั้งรหัสผ่านใหม่สำเร็จ กรุณาเข้าสู่ระบบอีกครั้ง"); setWorkspace(null); }} />;
  }
  if (workspace === undefined) return <div className="resident-loading" data-workspace-theme={theme} role="status">กำลังเชื่อมต่อ Resident Surgery Assessment…</div>;
  if (!workspace || workspace.unauthorized) return <Login theme={theme} initialMessage={authMessage} error={workspace?.unauthorized ? "บัญชีนี้ยังไม่ได้รับสิทธิ์ในระบบ Resident Surgery Assessment" : error} recoverable={recoverable} onRetrySession={refresh} onLogin={async (credentials) => { setAuthMessage(""); loginRole.current = credentials.role; roleMismatch.current = ""; try { await signIn(credentials); } catch (signInError) { loginRole.current = null; throw signInError; } await refresh(); }} onRequestReset={requestPasswordReset} />;
  const fridayRoom = new URLSearchParams(location.search);
  if (fridayRoom.has("fridayRoom")) {
    const id=fridayRoom.get("fridayRoom"), day=fridayRoom.get("fridayDate");
    if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id) || !/^\d{4}-\d{2}-\d{2}$/.test(day)) {
      return <main className="friday-wait" role="alert">ไม่พบรอบประชุมที่เลือก</main>;
    }
    return <FridayDiscussionSession key={workspace.user.id+id} day={day} start={{kind:"audience",id}} user={workspace.user}/>;
  }
  return <>
    {staleRefresh && <div className="resident-stale-banner" role="status">โหลดข้อมูลล่าสุดไม่สำเร็จ ข้อมูลบนจออาจยังไม่อัปเดต <button type="button" className="link-button" onClick={refresh}>ลองโหลดใหม่</button></div>}
    <ResidentPlatform playWelcome={playWelcome} theme={theme} onThemeChange={id => setTheme(appearance.select(id))} key={workspace.user.id + ":" + workspace.user.role} workspace={workspace} onRefresh={refresh} onLogout={async () => { await signOut(); setStaleRefresh(false); setWorkspace(null); }} />
  </>;
}
