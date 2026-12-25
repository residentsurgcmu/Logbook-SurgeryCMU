// Navigation entitlement only. Never derive this from user_metadata, browser storage or a query string.
// The separate Pilot file remains local and is never served by RC.
export function hasLogbookPilot(flag, identity, role, profile) {
  return flag === '1' && role?.active === true && role.role === 'resident' &&
    profile?.active === true && !!identity?.id && profile.user_id === identity.id &&
    identity.app_metadata?.rcst_logbook_pilot === true;
}

// Only invited candidates call the self-only RPC. A missing migration must not break My Space.
export async function resolveLogbookPilot(flag, identity, role, profile, client) {
  if (!hasLogbookPilot(flag, identity, role, profile)) return false;
  try {
    const { data, error } = await client.rpc("rc_my_logbook_pilot").abortSignal(AbortSignal.timeout(3000));
    return !error && data === true;
  } catch {
    return false;
  }
}
