import { handleElective } from "../../supabase/functions/elective-invitations/handler.mjs";

export const fixtureIds = Object.fromEntries(["admin","resident","other","staff","inactive"].map((role, i) =>
  [role, "00000000-0000-4000-8000-00000000000" + i]));
export const rehearsalMigrations = [
  "supabase/migrations/20261211090000_monthly_assessment.sql",
  "supabase/migrations/20261211155032_monthly_shared_rubric.sql",
  "supabase/migrations/20261211155738_elective_monthly_invitations.sql",
];
const rowFunctions = new Set(["rc_resident_monthly_results", "rc_monthly_results"]);
const params = {
  rc_elective_issue: ["p_actor","p_id","p_action","p_data","p_hash"], rc_elective_delivery: ["p_id","p_hash","p_sent"],
  rc_elective_guest: ["p_id","p_link","p_action","p_code","p_session","p_data"], rc_elective_history: ["p_id"],
  rc_elective_review: ["p_id","p_version","p_action","p_review"], rc_elective_office: ["p_bucket","p_offset"],
  rc_resident_monthly_results: [], rc_elective_ack: ["p_id"], rc_monthly_results: [], rc_monthly_record: ["p_round","p_action","p_data"],
};

export async function electiveRehearsal(db, bootstrap, migration, helpers) {
  await db.exec(bootstrap);
  await db.exec("create type resident_system_role as enum ('resident','staff','admin');" +
    "create table resident_user_roles(user_id uuid primary key,role resident_system_role,active boolean);" +
    "create table resident_profiles(user_id uuid primary key,full_name text,active boolean);");
  await db.exec(helpers);
  const names = ["Admin ตัวอย่าง","นพ. อรุณ ตัวอย่าง","พญ. มาลี ตัวอย่าง","Staff ตัวอย่าง","Admin ปิดใช้งาน"];
  for (const [i,[key,id]] of Object.entries(fixtureIds).entries()) {
    const role = key === "other" ? "resident" : key === "inactive" ? "admin" : key;
    await db.query("insert into auth.users(id) values ($1)",[id]);
    await db.query("insert into resident_user_roles values ($1,$2,true)",[id,role]);
    await db.query("insert into resident_profiles values ($1,$2,$3)",[id,names[i],key !== "inactive"]);
  }
  await db.exec(migration);
  const inbox = [];
  let mailAvailable = true;
  async function call(role, user, name, values = {}) {
    if (!params[name] || !["authenticated","anon","service_role"].includes(role)) throw Error("unknown fixture call");
    return db.transaction(async tx => {
      await tx.exec("set local role " + role);
      await tx.query("select set_config('request.jwt.claim.sub',$1,true)", [user || ""]);
      const binds = params[name].map(key => typeof values[key] === "object" && values[key] !== null ? JSON.stringify(values[key]) : values[key]);
      const select = rowFunctions.has(name) ? "select * from " : "select ";
      const query = select + "public." + name + "(" + binds.map((_,i) => "$" + (i+1)).join(",") + ")";
      const {rows} = await tx.query(query, binds);
      return rowFunctions.has(name) ? rows : rows[0][name];
    });
  }
  function edge(body, user = null) {
    return handleElective(body, {
      appOrigin: "https://assessment.example.invalid", actor: async () => user,
      rpc: (name,args) => call("service_role",null,name,args),
      send: async (to,subject,text) => {
        if (!mailAvailable) throw Error("mail sink offline");
        inbox.unshift({to,subject,text});
      },
    });
  }
  function api(user) {
    const invoke = (name,args) => call("authenticated",user,name,args);
    return {
      office: (bucket="open",offset=0) => invoke("rc_elective_office",{p_bucket:bucket,p_offset:offset}),
      issue: (action,id,data) => edge({action,id,data},user),
      history: id => invoke("rc_elective_history",{p_id:id}),
      review: (id,version,action,review={}) => invoke("rc_elective_review",{p_id:id,p_version:version,p_action:action,p_review:review}),
      acknowledge: id => invoke("rc_elective_ack",{p_id:id}),
      results: () => invoke("rc_resident_monthly_results"),
    };
  }
  return { db, inbox, api, edge, call, setMailAvailable: available => { mailAvailable = available; } };
}

export function accountHelpers(sql) {
  const roleStart = sql.indexOf("CREATE OR REPLACE FUNCTION private.resident_role_is(");
  const roleEnd = sql.indexOf("$function$;", sql.indexOf("AS $function$", roleStart) + 13);
  if (roleStart < 0 || roleEnd < 0) throw Error("Role helper missing");
  return sql.slice(roleStart,roleEnd + 11) + "\n" + ["resident_account_active","resident_account_is_active_admin"].map(name => {
    const start = sql.indexOf("create or replace function private." + name + "(");
    const end = sql.indexOf("\n$$;", start);
    if (start < 0 || end < 0) throw Error("Account helper missing");
    return sql.slice(start,end+4);
  }).join("\n");
}
export const samplePlacement = {
  resident: fixtureIds.resident, institution: "สถาบันศัลยกรรมตัวอย่าง", start: "2026-11-01", end: "2026-11-30", month: "2026-11",
  evaluator: "อ. วิภา ตัวอย่าง", email: "elective.faculty@example.invalid",
};
