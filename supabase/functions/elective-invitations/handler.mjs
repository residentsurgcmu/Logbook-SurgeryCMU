const hex = bytes => Array.from(bytes, value => value.toString(16).padStart(2, "0")).join("");
const secret = () => hex(crypto.getRandomValues(new Uint8Array(32)));
const digest = async text => hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))));
const validSecret = value => typeof value === "string" && /^[0-9a-f]{64}$/.test(value);
const validId = value => typeof value === "string" && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);
const fail = code => { throw new Error(code); };
function oneTimeCode() {
  let n;
  do { n = crypto.getRandomValues(new Uint32Array(1))[0]; } while (n >= 4294000000);
  return (n % 1000000).toString().padStart(6, "0");
}

// Transport and Auth are injected so the same handler can run against a mail sink.
export async function handleElective(input, { rpc, actor, send, appOrigin }) {
  const { action, id } = input ?? {};
  if (!validId(id)) fail("INVALID");
  if (["invite", "resend", "return"].includes(action)) {
    const admin = await actor();
    if (!admin) fail("ADMIN_ONLY");
    const key = secret();
    const hash = await digest(key);
    const { email } = await rpc("rc_elective_issue", { p_actor: admin, p_id: id, p_action: action,
      p_data: input.data ?? {}, p_hash: hash });
    const link = new URL("/elective-feedback", appOrigin);
    link.hash = new URLSearchParams({ id, key }).toString();
    const subject = action === "return" ? "กรุณาทบทวนใบประเมิน Elective · Resident Corner" : "คำเชิญประเมิน Elective · Resident Corner";
    let sent = false;
    try {
      await send(email, subject, "กรุณาเปิดลิงก์เพื่อยืนยันอีเมลและกรอกใบประเมินที่ได้รับมอบหมาย ลิงก์มีอายุ 7 วัน\n\n" + link.href);
      sent = true;
    } catch { /* Delivery can be ambiguous. Admin can issue a fresh link. */ }
    await rpc("rc_elective_delivery", { p_id: id, p_hash: hash, p_sent: sent });
    return { delivery: sent ? "sent" : "unconfirmed" };
  }
  if (!["code", "verify", "submit"].includes(action) || !validSecret(input.key)) fail("LINK");
  const args = { p_id: id, p_link: await digest(input.key), p_action: action,
    p_code: null, p_session: null, p_data: {} };
  async function guest() {
    const result = await rpc("rc_elective_guest", args);
    if (result?.error) fail(result.error);
    return result;
  }
  if (action === "code") {
    const code = oneTimeCode();
    args.p_code = await digest(input.key + ":" + code);
    const { email } = await guest();
    try {
      await send(email, "รหัสยืนยันใบประเมิน Elective · Resident Corner",
        "รหัสยืนยันของคุณคือ " + code + "\n\nใช้ได้ 10 นาที กรุณากรอกรหัสในหน้าใบประเมินที่เปิดไว้");
    } catch { fail("CODE_MAIL"); }
    return { requested: true };
  }
  if (action === "verify") {
    if (typeof input.code !== "string" || !/^[0-9]{6}$/.test(input.code)) fail("CODE");
    const session = secret();
    args.p_code = await digest(input.key + ":" + input.code);
    args.p_session = await digest(session);
    const form = await guest();
    return { session, form };
  }
  if (!validSecret(input.session)) fail("SESSION");
  args.p_session = await digest(input.session);
  args.p_data = { feedback: input.feedback, next_steps: input.next_steps, confirmed: input.confirmed };
  return await guest();
}
