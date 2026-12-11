import { supabase } from "./supabase";

async function rpc(name, args) {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw new Error(error.message);
  return data;
}
export const electiveApi = {
  office: (bucket, offset) => rpc("rc_elective_office", { p_bucket: bucket, p_offset: offset }),
  history: id => rpc("rc_elective_history", { p_id: id }),
  results: () => rpc("rc_elective_results"),
  review: (id, version, action) => rpc("rc_elective_review", { p_id: id, p_version: version, p_action: action }),
  async issue(action, id, data) {
    const result = await supabase.functions.invoke("elective-invitations", { body: { action, id, data } });
    if (result.error) {
      const payload = await result.error.context?.json?.().catch(() => null);
      throw new Error(payload?.error || "UNAVAILABLE");
    }
    return result.data;
  },
};
