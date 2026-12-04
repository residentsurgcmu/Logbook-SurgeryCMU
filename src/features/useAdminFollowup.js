import { useCallback, useEffect, useState } from "react";
import { listAdminAccounts, listAdminInviteStates, listPendingAssessmentFollowups } from "../residentApi";
import { buildAdminFollowup, FOLLOWUP_THRESHOLDS } from "../adminFollowup";

const empty = { ...FOLLOWUP_THRESHOLDS, accounts: null, failed: [], waiting: [], requests: [],
  count: null, updatedAt: null, loading: true, error: "" };

export default function useAdminFollowup(workspace) {
  const actor = workspace?.user.role === "admin" ? workspace.user.id : null;
  const [snapshot, setSnapshot] = useState(null);
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision(n => n + 1), []);
  useEffect(() => {
    if (!actor) return;
    let current = true, inFlight = false;
    async function load() {
      if (inFlight || document.hidden) return;
      inFlight = true;
      let accounts = null;
      setSnapshot(previous => ({ ...(previous?.actor === actor ? previous : empty), actor, loading: true, error: "" }));
      try {
        accounts = await listAdminAccounts();
        if (!current) return;
        setSnapshot(previous => ({ ...previous, actor, accounts }));
        const ids = accounts.filter(row => row.active && !row.is_self && row.user_id !== actor).map(row => row.user_id);
        const [invites, requests] = await Promise.all([listAdminInviteStates(ids), listPendingAssessmentFollowups()]);
        if (!current) return;
        const updatedAt = Date.now();
        const worklist = buildAdminFollowup(accounts, invites, requests, actor, updatedAt);
        setSnapshot({ ...worklist, actor, accounts, updatedAt, loading: false, error: "" });
      } catch {
        if (current) setSnapshot({ ...empty, actor, accounts, loading: false, error: "โหลดงานติดตามไม่สำเร็จ กรุณาลองอีกครั้ง" });
      } finally {
        inFlight = false;
      }
    }
    load();
    const timer = window.setInterval(load, 5 * 60 * 1000);
    document.addEventListener("visibilitychange", load);
    return () => {
      current = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", load);
    };
  }, [actor, workspace, revision]);
  return { worklist: actor && snapshot?.actor === actor ? snapshot : empty, refresh };
}
