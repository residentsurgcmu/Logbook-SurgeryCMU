import { resolveLogbookPilot } from "./logbookPilot.js";
import { conferenceDirectory } from "./conferenceDirectory.js";
import { decodeRoundCmeQr, roundCmeAttendeeUrl, roundCmeSpeakerDestination } from "./roundCme.js";
import { supabase } from "./supabase";
import { clearPushBeforeLogout, reconcilePushSession } from "./monthlyWebPush";
import { residentTemplates } from "./generated/residentTemplates";
import { fetchAllRows } from "./supabasePaging";
import { planCriteriaSync } from "./criteriaSync";
import { createAdminAccountsApi } from "./adminAccountsApi.js";
import { createManagedExamsApi } from "./managedExams.js";
export const managedExamsApi = createManagedExamsApi(supabase);
import {
  isJwtIssuedInFutureError,
  normalizeResidentEmail,
  passwordResetRedirect,
} from "./residentAuth";

const fail = (error) => {
  if (error) throw error;
};
export const {
  listAdminAccounts, listAdminAccountEvents, previewAdminAccountAction,
  updateAdminAccount, setAdminAccountActive,
} = createAdminAccountsApi(supabase);
const mapProfile = (row) => ({
  id: row.user_id,
  name: row.full_name,
  email: row.email,
  pgy: row.pgy,
  active: row.active,
  qrToken: row.qr_token || null,
});

export async function signIn({ email, password }) {
  const { data, error } = await supabase.auth.signInWithPassword({
    email: normalizeResidentEmail(email),
    password,
  });
  if (isJwtIssuedInFutureError(error)) throw new Error("ระบบยืนยันตัวตนตรวจเวลาไม่ตรงกันชั่วคราว กรุณารอสักครู่แล้วลองเข้าสู่ระบบอีกครั้ง");
  fail(error);
  return data.user;
}

export async function signOut() {
  await clearPushBeforeLogout().catch(() => {});
  managedExamsApi.setActor(null);
  const { error } = await supabase.auth.signOut({ scope: "local" });
  fail(error);
}
export async function saveMobileShortcuts(role, ids) {
  const { error } = await supabase.auth.updateUser({ data: { [`rc_shortcuts_${role}`]: ids } });
  fail(error);
}

export async function updatePassword(password) {
  const { error } = await supabase.auth.updateUser({ password });
  fail(error);
}
export function onAuthChange(listener) {
  return supabase.auth.onAuthStateChange((event, session) => {
    managedExamsApi.setActor(session?.user?.id || null);
    if (["SIGNED_IN","INITIAL_SESSION","SIGNED_OUT"].includes(event)) void reconcilePushSession(session).catch(() => {});
    listener(event, session);
  });
}

export async function getResidentSession() {
  const { data, error } = await supabase.auth.getSession();
  fail(error);
  return data.session;
}

export async function requestPasswordReset(email) {
  const configuredAppUrl = import.meta.env.VITE_APP_URL?.trim();
  const appUrl = configuredAppUrl || window.location.origin;
  const { error } = await supabase.auth.resetPasswordForEmail(
    normalizeResidentEmail(email),
    {
      redirectTo: passwordResetRedirect(appUrl),
    },
  );
  fail(error);
  // Do not reveal whether this email is a valid Resident, Staff, or Admin account.
  return "หากอีเมลนี้มีบัญชีในระบบ ระบบจะส่งลิงก์ตั้งรหัสผ่านใหม่ให้ กรุณาตรวจ Inbox และ Junk mail";
}

export async function loadResidentWorkspace() {
  // An anonymous browser has no stored session. Treat that as the normal
  // sign-in state rather than surfacing Supabase's "Auth session missing".
  const session = await getResidentSession();
  if (!session) return null;
  const { data: authData, error: authError } = await supabase.auth.getUser(
    session.access_token,
  );
  fail(authError);
  if (!authData.user) return null;
  const [
    { data: role, error: roleError },
    { data: profile, error: profileError },
  ] = await Promise.all([
    supabase
      .from("resident_user_roles")
      .select("role,active")
      .eq("user_id", authData.user.id)
      .maybeSingle(),
    supabase
      .from("resident_profiles")
      .select("user_id,full_name,email,pgy,active,qr_token")
      .eq("user_id", authData.user.id)
      .maybeSingle(),
  ]);
  fail(roleError);
  fail(profileError);
  if (!role?.active || !profile?.active)
    return { unauthorized: true, email: authData.user.email || "" };
  const directoryQuery =
    role.role === "admin"
      ? supabase
          .from("resident_staff_directory")
          .select("email,full_name,unit_name,active,auth_user_id,invited_at")
          .order("unit_name")
          .order("full_name")
      : Promise.resolve({ data: [], error: null });
  // Residents cannot read Staff profile rows (that would expose Staff email),
  // so their Staff names come from a function that returns names only.
  const counterpartQuery =
    role.role === "resident"
      ? supabase.rpc("list_resident_counterpart_staff")
      : Promise.resolve({ data: [], error: null });
  // Supabase/PostgREST returns at most 1,000 rows per request. Page through
  // the tables that grow over time so dashboards and exports stay complete.
  const [
    { data: templates, error: templatesError },
    { data: assessments, error: assessmentsError },
    { data: profiles, error: profilesError },
    { data: assignments, error: assignmentsError },
    { data: staffDirectory, error: staffDirectoryError },
    { data: registeredStaff, error: registeredStaffError },
    { data: requests, error: requestsError },
    { data: notifications, error: notificationsError },
    { data: examRecords, error: examRecordsError },
    { data: counterpartStaff, error: counterpartStaffError },
  ] = await Promise.all([
    supabase
      .from("resident_template_definitions")
      .select("*,resident_template_criteria(*)")
      .eq("active", true)
      .order("template_code"),
    fetchAllRows(() =>
      supabase
        .from("resident_assessments")
        .select(
          "*,resident_template_definitions(template_code,title,template_type),resident_assessment_scores(*,resident_template_criteria(criterion_code,criterion_text,sort_order))",
        )
        .order("assessment_date", { ascending: false })
        .order("id"),
    ),
    fetchAllRows(() =>
      supabase
        .from("resident_profiles")
        .select("user_id,full_name,email,pgy,active")
        .order("full_name")
        .order("user_id"),
    ),
    fetchAllRows(() =>
      supabase
        .from("resident_evaluator_assignments")
        .select("*")
        .eq("active", true)
        .order("evaluator_id")
        .order("resident_id"),
    ),
    directoryQuery,
    supabase.rpc("list_registered_resident_staff"),
    fetchAllRows(() =>
      supabase
        .from("resident_assessment_requests")
        .select(
          "*,resident_template_definitions(template_code,title,template_type),resident_self_assessment_scores(*,resident_template_criteria(criterion_code,criterion_text,sort_order))",
        )
        .order("submitted_at", { ascending: false })
        .order("id"),
    ),
    supabase
      .from("resident_notifications")
      .select("*")
      // Admins may read every notification under RLS but can mark only their
      // own as read; show each user just their own inbox.
      .eq("recipient_id", authData.user.id)
      .order("created_at", { ascending: false }).order("id", { ascending: false })
      .limit(100),
    // The RPC orders its rows deterministically, so offset paging is stable.
    fetchAllRows(() => supabase.rpc("list_resident_exam_records")),
    counterpartQuery,
  ]);
  fail(templatesError);
  fail(assessmentsError);
  fail(profilesError);
  fail(assignmentsError);
  fail(staffDirectoryError);
  fail(registeredStaffError);
  fail(requestsError);
  fail(notificationsError);
  fail(examRecordsError);
  // Retain the recent inbox and include older unread items so each badge can
  // be reconciled with the messages the account can open and mark as read.
  let inbox = notifications || [];
  if (inbox.length === 100) {
    const { data: unread, error } = await fetchAllRows(() => supabase.from("resident_notifications")
      .select("*").eq("recipient_id", authData.user.id).is("read_at", null)
      .order("created_at", { ascending: false }).order("id"));
    fail(error);
    const entries = new Map(inbox.filter(item => item.read_at).map(item => [item.id, item]));
    for (const item of unread) entries.set(item.id, item);
    inbox = [...entries.values()].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  }
  // Names only: if the function is not deployed yet (frontend released before
  // the migration) the RLS policies still allow the read, so do not block the
  // whole workspace on it.
  if (counterpartStaffError) console.warn("Could not load counterpart Staff names", counterpartStaffError);
  // Progress toward the EPA level (the criteria still below L4, attempts used, limit). Added by the attempt-rules
  // migration: if it is not installed yet the form falls back to the older checks.
  let epaProgress = [];
  if (role.role === "resident") {
    const { data: progress, error: progressError } = await supabase.rpc("get_my_epa_progress");
    if (progressError) console.warn("Could not load EPA progress", progressError);
    else epaProgress = progress || [];
  }
  const profileIds = new Set((profiles || []).map((row) => row.user_id));
  const counterpartProfiles = (counterpartStaff || [])
    .filter((row) => !profileIds.has(row.user_id))
    .map((row) => mapProfile({ ...row, email: null, pgy: null, active: false }));
  // The server checks the authenticated session method; this bookkeeping must never block access.
  void supabase.rpc("resident_record_password_activation").then(() => {}, () => {});
  return {
    logbookPilot: await resolveLogbookPilot(import.meta.env.VITE_RCST_LOGBOOK_PILOT, authData.user, role, profile, supabase),
    user: { ...mapProfile(profile), role: role.role, shortcuts: authData.user.user_metadata?.[`rc_shortcuts_${role.role}`] },
    templates: (templates || []).map((template) => {
      const allCriteria = [...(template.resident_template_criteria || [])].sort(
        (a, b) => a.sort_order - b.sort_order,
      );
      // The database scores only active criteria; sending an inactive one made
      // every submission fail the "one score per criterion" check.
      return {
        ...template,
        allCriteria,
        criteria: allCriteria.filter((criterion) => criterion.active !== false),
      };
    }),
    assessments: assessments || [],
    // Pickers offer only active accounts, but names in history, dashboards and
    // exports must still resolve after a Resident or Staff is deactivated.
    profiles: (profiles || []).filter((row) => row.active).map(mapProfile),
    allProfiles: [...(profiles || []).map(mapProfile), ...counterpartProfiles],
    assignments: assignments || [],
    staffDirectory: staffDirectory || [],
    registeredStaff: registeredStaff || [],
    epaProgress,
    requests: requests || [],
    notifications: inbox,
    notificationHistoryMayContinue: notifications?.length === 100,
    examRecords: examRecords || [],
  };
}

export async function syncSourceTemplates(options = {}) {
  for (const source of residentTemplates) {
    const { data: template, error } = await supabase
      .from("resident_template_definitions")
      .upsert(
        {
          template_code: source.code,
          template_type: source.type,
          title: source.title,
          source_file: source.sourceFile,
          source_hash: source.sourceHash,
          score_options: source.scoreOptions,
          score_legend: source.scoreLegend,
          outcome_options: source.outcomeOptions,
          max_attempts: source.maxAttempts,
          // Only once the database has the column (attempt-rules migration), so an older database keeps working.
          ...(options.includePerYear ? { max_attempts_per_year: source.maxAttemptsPerYear ?? null } : {}),
          requires_self_assessment: source.requiresSelfAssessment,
          recommended_pgy: source.recommendedPgy,
          active: true,
        },
        { onConflict: "template_code" },
      )
      .select()
      .single();
    fail(error);
    const { data: existing, error: existingError } = await supabase
      .from("resident_template_criteria")
      .select("id,criterion_code,criterion_text,section_title,sort_order,active")
      .eq("template_id", template.id);
    fail(existingError);
    // Signed assessments reference criteria by id, so text is never edited in
    // place: a changed or removed criterion is retired (inactive, text and
    // scores kept) and a changed one is re-created as a new active row.
    const plan = planCriteriaSync(existing || [], source.criteria);
    if (plan.retire.length) {
      const { error: retireError } = await supabase
        .from("resident_template_criteria")
        .update({ active: false })
        .in("id", plan.retire);
      fail(retireError);
    }
    for (const change of plan.update) {
      const { error: updateError } = await supabase
        .from("resident_template_criteria")
        .update({ section_title: change.section_title })
        .eq("id", change.id);
      fail(updateError);
    }
    if (plan.insert.length) {
      const { error: insertError } = await supabase
        .from("resident_template_criteria")
        .insert(plan.insert.map((criterion) => ({ ...criterion, template_id: template.id })));
      fail(insertError);
    }
  }
}

export async function requestAssessment(form) {
  const { data: requestId, error } = await supabase.rpc(
    "submit_resident_assessment_request",
    {
      p_template_id: form.templateId,
      p_staff_id: form.staffId,
      p_assessment_date: form.date,
      p_clinical_context: form.context.trim(),
      p_procedure_or_activity: form.activity.trim(),
      p_self_outcome: form.selfOutcome || null,
      p_self_comment: form.selfComment || "",
      p_self_scores: form.selfScores || [],
    },
  );
  fail(error);
  const { data: delivery, error: deliveryError } =
    await supabase.functions.invoke("resident-assessment-notifier", {
      body: { action: "deliver_initial", requestId },
    });
  return {
    requestId,
    emailSent: !deliveryError && delivery?.ok && delivery?.sent,
  };
}

export async function completeAssessmentRequest(form) {
  const { data, error } = await supabase.rpc(
    "complete_current_resident_assessment_request",
    {
      p_request_id: form.requestId,
      p_overall_outcome: form.outcome.trim(),
      p_overall_comment: form.comment.trim(),
      p_scores: form.scores,
      p_expected: form.expectedDetails,
    },
  );
  fail(error);
  return data;
}

export async function setMyStaffAvailability(unavailableUntil) {
  const { error } = await supabase.rpc("set_my_resident_staff_availability", {
    p_unavailable_until: unavailableUntil || null,
  });
  fail(error);
}

export async function editPendingAssessmentRequest(original, draft) {
  const { error } = await supabase.rpc("edit_pending_resident_assessment_request", {
    p_request_id: original.id, p_assessment_date: draft.date, p_procedure_or_activity: draft.activity,
    p_clinical_context: draft.context,
    p_expected: [original.assessment_date, original.procedure_or_activity, original.clinical_context],
  });
  fail(error);
}

export async function cancelAssessmentRequest(requestId) {
  const { error } = await supabase.rpc("cancel_resident_assessment_request", {
    p_request_id: requestId,
  });
  fail(error);
}

// RC-NOTIF-V1: own notification settings (the server always uses the logged-in account; no user id is sent).
const NOTIFICATION_PREFERENCE_MESSAGES = {
  RC_NOTIF_VERSION_CONFLICT: "การตั้งค่าถูกเปลี่ยนจากหน้าอื่น ระบบโหลดค่าล่าสุดให้แล้ว กรุณาตรวจและบันทึกอีกครั้ง",
  RC_NOTIF_FORBIDDEN: "บัญชีนี้ใช้งานการตั้งค่าไม่ได้",
};
function notificationPreferenceError(error) {
  const code = String(error?.message || "").split(":")[0];
  const next = new Error(NOTIFICATION_PREFERENCE_MESSAGES[code] || "บันทึกการตั้งค่าไม่สำเร็จ กรุณาลองใหม่");
  next.code = code;
  return next;
}
export async function getMyNotificationPreferences() {
  const { data, error } = await supabase.rpc("rc_notif_get_my_preferences");
  if (error) throw notificationPreferenceError(error);
  return data;
}
export async function saveMyNotificationPreferences(expectedVersion, changes) {
  const { data, error } = await supabase.rpc("rc_notif_save_my_preferences", {
    p_expected_version: expectedVersion,
    p_preferences: changes,
  });
  if (error) throw notificationPreferenceError(error);
  return data;
}

export async function markNotificationRead(notificationIds, recipientId) {
  const ids = [...new Set(Array.isArray(notificationIds) ? notificationIds : [notificationIds])];
  if (!ids.length) return [];
  // A request and its reminder are acknowledged together. Keep the original
  // read time if the recipient has already opened either event in another tab.
  const actor = recipientId || (await getResidentSession())?.user?.id;
  if (!actor) throw new Error("กรุณาเข้าสู่ระบบอีกครั้ง");
  const { data, error } = await supabase.from("resident_notifications")
    .update({ read_at: new Date().toISOString() }).eq("recipient_id", actor)
    .in("id", ids).is("read_at", null).select("id,read_at");
  fail(error);
  if (data.length === ids.length) return data;
  const verified = await supabase.from("resident_notifications")
    .select("id,read_at").eq("recipient_id", actor).in("id", ids);
  fail(verified.error);
  if (verified.data.length !== ids.length || verified.data.some(row => !row.read_at)) {
    throw new Error("ยืนยันสถานะอ่านแล้วไม่สำเร็จ");
  }
  return verified.data;
}

export async function listMyNotificationHistory(recipientId) {
  const { data, error } = await fetchAllRows(() => supabase.from("resident_notifications")
    .select("*")
    .eq("recipient_id", recipientId).order("created_at", { ascending: false }).order("id", { ascending: false }));
  fail(error);
  return data;
}

export async function resolveResidentQr(token) {
  const normalized = String(token || "")
    .trim()
    .toLowerCase();
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(
      normalized,
    )
  )
    throw new Error("QR code ไม่ถูกต้อง");
  const { data, error } = await supabase.rpc("resolve_resident_assessment_qr", {
    p_qr_token: normalized,
  });
  fail(error);
  if (!data?.length) throw new Error("ไม่พบ Resident จาก QR code นี้");
  return data[0];
}

export async function loadRoundAdminData() {
  const sessions = [];
  const pageSize = 500;
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await supabase.from("resident_round_sessions")
      .select("id,meeting_date,starts_at,ends_at,activity_start_time,activity_end_time,opened_at,closed_at,cancelled_at,conference_name")
      .order("meeting_date", { ascending: false }).order("starts_at", { ascending: false }).order("id", { ascending: true })
      .range(offset, offset + pageSize - 1);
    fail(error);
    sessions.push(...(data || []));
    if (!data || data.length < pageSize) break;
  }
  const attendance = [];
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await supabase.from("resident_round_attendance")
      .select("session_id,user_id,role_at_check_in,checked_in_at,resident_profiles(full_name,email,pgy),resident_round_attendance_adjustments(reason,recorded_at,actor_id)")
      .order("checked_in_at", { ascending: true }).order("session_id", { ascending: true })
      .order("user_id", { ascending: true }).range(offset, offset + pageSize - 1);
    fail(error);
    attendance.push(...(data || []));
    if (!data || data.length < pageSize) break;
  }
  const { data: cmeQr, error: cmeQrError } = await supabase
    .from("resident_round_cme_qr")
    .select("session_id,storage_path,uploaded_by,uploaded_at,updated_at,attendee_url");
  fail(cmeQrError);
  const { data: directory, error: directoryError } = await supabase.rpc("admin_round_test_ids");
  fail(directoryError);
  return { sessions, ...conferenceDirectory(attendance, directory), cmeQr: cmeQr || [] };
}

const CME_QR_BUCKET = "resident-round-cme-qr";
const cmeQrExtensions = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

export async function uploadRoundCmeQr(sessionId, adminId, file, kind = "attendee", { useAttendeeImage = false } = {}) {
  if (!sessionId || !adminId || !file) throw new Error("กรุณาเลือกภาพ QR CME");
  const extension = cmeQrExtensions[file.type];
  if (!extension) throw new Error("QR CME ต้องเป็นภาพ JPEG, PNG หรือ WebP");
  if (file.size > 5 * 1024 * 1024) throw new Error("QR CME ต้องมีขนาดไม่เกิน 5 MB");
  if (!["attendee", "speaker"].includes(kind)) throw new Error("ประเภท QR CME ไม่ถูกต้อง");
  const speaker = kind === "speaker";
  if (useAttendeeImage && !speaker) throw new Error("ปุ่มกรณีพิเศษใช้ได้เฉพาะฝั่งผู้บรรยาย");
  const imageKind = useAttendeeImage ? "attendee" : kind;
  let ccmeUrl;
  try {
    ccmeUrl = await decodeRoundCmeQr(file, imageKind);
  } catch (error) {
    if (error instanceof Error && error.message === "ภาพนี้เป็น QR สำหรับผู้บรรยาย") throw error;
    throw new Error("อ่านภาพ QR CME ไม่สำเร็จ กรุณาลองใช้ภาพต้นฉบับที่เห็น QR ครบ");
  }
  if (!ccmeUrl) throw new Error(`กรุณาเลือกภาพ QR จาก CCME สำหรับ${imageKind === "speaker" ? "ผู้บรรยาย" : "ผู้เข้าร่วม"}`);
  const slotPath = `${adminId}/${sessionId}/${speaker ? "speaker/" : ""}`;
  const path = `${slotPath}${useAttendeeImage ? "attendee/" : ""}${crypto.randomUUID()}.${extension}`;
  const { error: uploadError } = await supabase.storage
    .from(CME_QR_BUCKET)
    .upload(path, file, { contentType: file.type, upsert: false });
  fail(uploadError);
  let previousPath;
  try {
    const { data, error } = await supabase.rpc(
      speaker ? "admin_set_round_cme_speaker_qr" : "set_resident_round_cme_attendee_qr",
      { p_session_id: sessionId, p_storage_path: path, [speaker ? "p_speaker_url" : "p_attendee_url"]: ccmeUrl },
    );
    fail(error);
    previousPath = data;
  } catch (error) {
    await supabase.storage.from(CME_QR_BUCKET).remove([path]);
    throw error;
  }
  // The new QR is saved. Removing the old image is cleanup only: report a
  // failure without deleting the new file or failing the upload.
  if (previousPath && previousPath !== path)
    await removeCmeQrImage(previousPath);
  return path;
}

async function removeCmeQrImage(storagePath) {
  try {
    const { error } = await supabase.storage
      .from(CME_QR_BUCKET)
      .remove([storagePath]);
    if (error) throw error;
  } catch (error) {
    console.warn(`Could not remove old CME QR image ${storagePath}`, error);
  }
}

export async function loadRoundCmeQrUrl(storagePath) {
  if (!storagePath) return "";
  const { data, error } = await supabase.storage
    .from(CME_QR_BUCKET)
    .createSignedUrl(storagePath, 10 * 60);
  fail(error);
  return data?.signedUrl || "";
}

export async function loadRoundCmeSpeakerQr(sessionId) {
  const { data, error } = await supabase.rpc("admin_get_round_cme_speaker_qr", { p_session_id: sessionId });
  fail(error);
  const row = data?.[0];
  return row ? { ...row, speaker_url: roundCmeSpeakerDestination(row.speaker_url) } : null;
}

export async function clearRoundCmeQr(sessionId, kind = "attendee") {
  const speaker = kind === "speaker";
  const { data: storagePath, error } = await supabase.rpc(
    speaker ? "admin_set_round_cme_speaker_qr" : "clear_resident_round_cme_qr",
    speaker ? { p_session_id: sessionId, p_storage_path: null, p_speaker_url: null } : { p_session_id: sessionId },
  );
  fail(error);
  // The row is already cleared; a failed image delete must not report the
  // clear as failed (a retry would then say the QR was not found).
  if (storagePath) await removeCmeQrImage(storagePath);
}

export async function openRound(meetingDate, startTime, endTime, activityStart = "", activityEnd = "", enableSeats = true) {
  const { data, error } = await supabase.rpc("schedule_resident_round", {
    p_meeting_date: meetingDate,
    p_start_time: startTime,
    p_end_time: endTime,
    p_activity_start: activityStart || null,
    p_activity_end: activityEnd || null,
    p_enable_seats: enableSeats,
  });
  fail(error);
  return data;
}

export async function updateRoundSession(sessionId, meetingDate, startTime, endTime, activityStart = "", activityEnd = "", enableSeats = true) {
  const { error } = await supabase.rpc("reschedule_resident_round", {
    p_session_id: sessionId,
    p_meeting_date: meetingDate,
    p_start_time: startTime,
    p_end_time: endTime,
    p_activity_start: activityStart || null,
    p_activity_end: activityEnd || null,
    p_enable_seats: enableSeats,
  });
  fail(error);
}

export async function saveNamedRoundConference(sessionId, name, roomKey, date, timing) {
  const { data, error } = await supabase.rpc("admin_save_named_round_conference", {
    p_session_id: sessionId || null,
    p_conference_name: name.trim(),
    p_room_key: roomKey,
    p_meeting_date: date,
    p_start_time: timing.start,
    p_end_time: timing.end,
    p_activity_start: timing.activityStart || null,
    p_activity_end: timing.activityEnd || null,
  });
  fail(error);
  return data;
}

export async function cancelRoundSession(sessionId) {
  const { error } = await supabase.rpc("cancel_resident_round_session", { p_session_id: sessionId });
  fail(error);
}

export async function closeRound(sessionId) {
  const { error } = await supabase.rpc("close_resident_round", { p_session_id: sessionId });
  fail(error);
}

export async function currentRoundQrs() {
  const { data, error } = await supabase.rpc("admin_list_current_resident_round_qrs");
  fail(error);
  return data || [];
}

export async function loadMyRoundCmeUrl(sessionId, role) {
  const { data, error } = await supabase.rpc("get_my_resident_round_cme_url", { p_session_id: sessionId });
  fail(error);
  return role === "staff" ? roundCmeSpeakerDestination(data) : roundCmeAttendeeUrl(data);
}

export async function loadMyCurrentConference() {
  const { data, error } = await supabase.rpc("my_current_resident_conference");
  fail(error);
  return data?.[0] || null;
}

export async function checkInRound(token) {
  const { data, error } = await supabase.rpc("check_in_resident_round", { p_token: token });
  fail(error);
  return data?.[0] || null;
}

export async function loadOwnRoundAttendance() {
  const { data, error } = await fetchAllRows(() =>
    supabase.rpc("my_resident_round_history")
      .order("checked_in_at", { ascending: false })
      .order("session_id"),
  );
  fail(error);
  return data || [];
}

export async function recordHistoricalAssessment(form) {
  const { data, error } = await supabase.rpc(
    "admin_record_historical_resident_assessment",
    {
      p_template_id: form.templateId,
      p_resident_id: form.residentId,
      p_evaluator_id: form.evaluatorId,
      p_assessment_date: form.date,
      p_clinical_context: form.context.trim(),
      p_procedure_or_activity: form.activity.trim(),
      p_overall_outcome: form.outcome,
      p_overall_comment: form.comment.trim(),
      p_scores: form.scores,
    },
  );
  fail(error);
  return data;
}

export async function createResidentExam(form) {
  const { data, error } = await supabase.rpc("create_resident_exam_event", {
    p_exam_type: form.type,
    p_exam_date: form.date,
    p_title: form.title.trim(),
    p_max_score: form.type === "mcq" ? Number(form.maxScore) : null,
    p_part_names: form.type === "xray_anatomy" ? form.partNames : [],
    p_participant_ids: form.participantIds,
  });
  fail(error);
  return data;
}

export async function saveResidentExamResults(eventId, results) {
  const { error } = await supabase.rpc("save_resident_exam_results", {
    p_event_id: eventId,
    p_results: results,
  });
  fail(error);
}

export async function setResidentExamPublication(eventId, publish) {
  const { error } = await supabase.rpc("set_resident_exam_publication", {
    p_event_id: eventId,
    p_publish: publish,
  });
  fail(error);
}

export async function listExamStandards() {
  const { data, error } = await supabase
    .from("resident_exam_standards")
    .select("id,exam_type,part_name,max_score,resident_exam_standard_mpl(pgy,mpl)")
    .order("exam_type", { ascending: true })
    .order("part_name", { ascending: true });
  fail(error);
  return (data || []).map((row) => ({
    id: row.id,
    examType: row.exam_type,
    partName: row.part_name,
    maxScore: String(row.max_score),
    mpl: Object.fromEntries((row.resident_exam_standard_mpl || []).map((item) => [item.pgy, String(item.mpl)])),
  }));
}

export async function saveExamStandards(rows) {
  const { error } = await supabase.rpc("save_resident_exam_standards", { p_standards: rows });
  fail(error);
}

export async function listExamMpl(eventId) {
  const { data, error } = await supabase
    .from("resident_exam_mpl")
    .select("part_id,pgy,mpl")
    .eq("event_id", eventId);
  fail(error);
  return data || [];
}

export async function updateExamMpl(eventId, rows) {
  const { error } = await supabase.rpc("update_resident_exam_mpl", {
    p_event_id: eventId,
    p_mpl: rows,
  });
  fail(error);
}

export async function createResidentExamMpl(form) {
  const { data, error } = await supabase.rpc("create_resident_exam_event_mpl", {
    p_exam_type: form.type,
    p_exam_date: form.date,
    p_title: form.title.trim(),
    p_max_score: form.type === "mcq" ? Number(form.maxScore) : null,
    p_parts: form.parts,
    p_participant_ids: form.participantIds,
  });
  fail(error);
  return data;
}

export async function deleteResidentExamDraft(eventId) {
  const { error } = await supabase.rpc("delete_resident_exam_event", { p_event_id: eventId });
  fail(error);
}

export async function saveResidentExamScores(eventId, results, mplRows = null) {
  const { error } = await supabase.rpc("save_resident_exam_scores", {
    p_event_id: eventId,
    p_results: results,
    p_mpl: mplRows,
  });
  fail(error);
}

export async function saveAssignment(staffId, residentId) {
  const { error } = await supabase
    .from("resident_evaluator_assignments")
    .upsert(
      { evaluator_id: staffId, resident_id: residentId, active: true },
      { onConflict: "evaluator_id,resident_id" },
    );
  fail(error);
}

export async function provisionAccount({ fullName, email, role, pgy, unitName }) {
  const { data, error } = await supabase.functions.invoke("resident-admin", {
    body: {
      action: "provision_account",
      fullName,
      email: normalizeResidentEmail(email),
      role,
      pgy,
      unitName,
    },
  });
  if (error) throw await residentAdminError(error, "ไม่สามารถบันทึกบัญชีได้");
  if (!data?.ok) throw new Error(data?.error || "ไม่สามารถบันทึกบัญชีได้");
  return data;
}

export async function inviteStaff(email) {
  const { data, error } = await supabase.functions.invoke("resident-admin", {
    body: { action: "invite_staff", email: normalizeResidentEmail(email) },
  });
  if (error) throw await residentAdminError(error, "ไม่สามารถบันทึกบัญชีได้");
  if (!data?.ok) throw new Error(data?.error || "ไม่สามารถบันทึกบัญชีได้");
  return data;
}

export async function listAdminInviteStates(accountIds) {
  const rows = [];
  for (let start = 0; start < accountIds.length; start += 200) {
    const { data, error } = await supabase.rpc("admin_list_invite_states", { p_user_ids: accountIds.slice(start, start + 200) });
    fail(error);
    rows.push(...(data || []));
  }
  return rows;
}

export async function listPendingAssessmentFollowups() {
  const { data, error } = await fetchAllRows(() => supabase.from("resident_assessment_requests")
    .select("id,submitted_at,staff_id,resident_id,status,resident_template_definitions(template_code)")
    .eq("status", "pending").order("submitted_at").order("id"));
  fail(error);
  return data;
}

export async function cancelPendingResidentInvite(account) {
  const { error } = await supabase.rpc("admin_cancel_pending_resident_invite", {
    p_user_id: account.user_id,
    p_expected_updated_at: account.updated_at,
  });
  if (!error) return;
  if (error.message?.includes("INVITE_NOT_PENDING")) throw new Error("ยกเลิกไม่ได้: ระบบไม่พบคำเชิญที่ยังไม่ถูกใช้ กรุณาโหลดรายชื่อใหม่");
  if (error.message?.includes("INVITE_SENDING")) throw new Error("กำลังส่งคำเชิญซ้ำ กรุณารอแล้วลองใหม่");
  if (error.message?.includes("ACCOUNTS_PAUSED")) throw new Error(ACCOUNTS_PAUSED_MESSAGE);
  if (/ACCOUNT_CONFLICT|PREVIEW_CHANGED/.test(error.message || "")) throw new Error("ข้อมูลบัญชีเปลี่ยนหรือมีรายการผูกอยู่ กรุณาโหลดรายชื่อใหม่ก่อนทำรายการ");
  throw new Error("ยังยืนยันผลการยกเลิกไม่ได้ กรุณาโหลดรายชื่อใหม่เพื่อตรวจสอบ");
}

export async function resendAccountInvite(userId) {
  const { data, error } = await supabase.functions.invoke("resident-admin", {
    body: { action: "resend_invite", userId },
  });
  if (error) throw await residentAdminError(error, "ยังยืนยันผลการส่งอีเมลไม่ได้");
  if (!data?.ok) throw new Error("ยังยืนยันผลการส่งอีเมลไม่ได้");
}

export const ACCOUNTS_PAUSED_MESSAGE =
  "ระบบบัญชีพักชั่วคราวระหว่างปรับปรุง กรุณาลองใหม่ภายหลัง";

export const ACCOUNT_EXISTS_MESSAGE =
  "อีเมลนี้มีบัญชีในระบบอยู่แล้ว ระบบจึงไม่ได้เปลี่ยนแปลงบัญชีเดิม";

async function residentAdminError(error, fallback) {
  const context = error?.context;
  const payload =
    context && typeof context.json === "function"
      ? await context.json().catch(() => ({}))
      : {};
  // RC-02a-1 / D-011: adding an email that already has an account never overwrites it.
  if (payload.code === "ACCOUNT_EXISTS") return new Error(ACCOUNT_EXISTS_MESSAGE);
  // Release safety: account writes paused by the owner during an update.
  if (payload.code === "ACCOUNTS_PAUSED") return new Error(ACCOUNTS_PAUSED_MESSAGE);
  return new Error(payload.error || error?.message || fallback);
}

export async function deleteResidentAssessment(
  profile,
  assessmentId,
  residentId,
  password,
) {
  if (profile?.role !== "admin")
    throw new Error("เฉพาะ Admin เท่านั้นที่ลบหัตถการได้");
  if (!password) throw new Error("กรุณากรอกรหัสผ่าน Admin");
  const { data, error } = await supabase.functions.invoke("resident-admin", {
    body: { action: "delete_assessment", assessmentId, residentId, password },
  });
  if (error) throw await residentAdminError(error, "ไม่สามารถลบหัตถการได้");
  if (!data?.ok) throw new Error(data?.error || "ไม่สามารถลบหัตถการได้");
  return data;
}

export async function listEpaPbaProgress() {
  const { data, error } = await supabase.rpc("admin_list_epa_pba_progress");
  fail(error);
  return data || [];
}

export async function listAttemptGrants(residentId = null) {
  const { data, error } = await supabase.rpc("admin_list_attempt_grants", { p_resident_id: residentId });
  fail(error);
  return data || [];
}

export async function grantExtraAttempt({ residentId, templateId, reason }) {
  const { data, error } = await supabase.rpc("admin_grant_resident_extra_attempt", {
    p_resident_id: residentId, p_template_id: templateId, p_reason: reason,
  });
  fail(error);
  return data;
}

export async function confirmPasswordLink(confirmation) {
  if (!["invite", "recovery"].includes(confirmation?.type) || !/^[A-Za-z0-9_-]{20,256}$/.test(confirmation?.token_hash || "")) throw new Error("ลิงก์ยืนยันไม่ถูกต้อง");
  const { data, error } = await supabase.auth.verifyOtp(confirmation);
  fail(error);
  if (!data.session) throw new Error("ไม่พบข้อมูลยืนยัน กรุณาขอลิงก์ใหม่");
  return data.session;
}

export async function recordMissingRoundAttendance(sessionId, userId, checkedInAt, reason) {
 const { error } = await supabase.rpc("admin_record_missing_round_attendance", {p_session_id:sessionId,p_user_id:userId,p_checked_in_at:checkedInAt,p_reason:reason});
 fail(error);
}
export async function loadRoundAttendanceAdjustments(sessionId) {
 const { data,error } = await supabase.from("resident_round_attendance_adjustments").select("user_id,actor_id,recorded_at,checked_in_at,reason").eq("session_id",sessionId).order("recorded_at",{ascending:false}).limit(500);
 fail(error);return data || [];
}
