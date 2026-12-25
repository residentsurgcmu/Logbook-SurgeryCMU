import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { createHash } from "node:crypto";
import { conferenceDirectory } from "../src/conferenceDirectory.js";
const read = (f) => readFile(new URL(f, import.meta.url), "utf8");
const uid = (i) => "00000000-0000-4000-8000-" + String(i).padStart(12, "0");
const hash = (i) => createHash("md5").update(uid(i)).digest("hex");
// Only substitute the two registry identifiers. Keep original function definitions intact.
const fixture = (s) =>
  s.replace("3d5735ffd3aca62d303db86816575792", hash(38)).replace("949ccf95fc5c2416d15f9afae8367cdc", hash(39));
test("reports fail closed and preserve raw data", () => {
  const rows = [{ user_id: "test" }, { user_id: "former" }, { user_id: "staff" }];
  const d = conferenceDirectory(rows, { testIds: ["test"] });
  assert.deepEqual(d.attendance, rows.slice(1));
  assert.equal(d.rawAttendance.length, 3);
  for (const invalid of [null, {}, [], { testIds: [] }, { testIds: [null] }])
    assert.throws(() => conferenceDirectory(rows, invalid));
});
test("V3.2 37+2, restricted raw reports, rollback and reinstall", async () => {
  const db = new PGlite();
  const login = (i) => db.query("select set_config('request.jwt.claim.sub',$1,false)", [uid(i)]);
  const val = async (sql) => (await db.query("select " + sql + " as result")).rows[0].result;
  const id = "'" + uid(90) + "'";
  const snapshot = () =>
    val(`jsonb_build_array((select jsonb_agg(to_jsonb(a) order by user_id) from resident_round_attendance a),
 (select jsonb_agg(to_jsonb(a) order by user_id) from resident_seat_assignments a),
 (select jsonb_agg(to_jsonb(a) order by user_id) from resident_seat_requests a))`);
  try {
    await db.exec(await read("./support/supabase-grants-bootstrap.sql"));
    await db.exec(`
 create schema rcst;
 create function private.resident_account_active() returns boolean language sql as $$select true$$;
 create function rcst.manager() returns boolean language sql as $$select false$$;
 create table public.rc_monthly_rounds(resident_id uuid,unit text,month date,stage text);
 create table public.resident_assessment_requests(resident_id uuid,status text,submitted_at timestamptz);
       create function public.list_resident_exam_records() returns table(participant_id uuid, score numeric,outcome text,exam_date date)
        language sql as $$select null::uuid,null::numeric,null::text,null::date where false$$;
      create table public.resident_exam_events(published_revision_id int,managed_by_rc04 bool,exam_date date);
      create table public.rc04_revision_participants(revision_id int,resident_id uuid);
      create table public.rc04_revision_parts(revision_id int,part_id int);
      create table public.rc04_revision_results(revision_id int,part_id int,resident_id uuid,value_state text);
      create table rcst.identity_map(resident_id uuid);
      create table rcst.current_report(resident_id uuid,month date,report_id int);
      create table rcst.report(id int,found int);
      create table rcst.current_essential(batch_id int);
      create table rcst.essential(batch_id int,resident_id uuid,needs_review boolean,reported int,required int);

 create type public.resident_system_role as enum ('admin','resident','staff');
 create table resident_profiles (user_id uuid primary key,full_name text,pgy int,active bool default true);
 create table resident_user_roles (user_id uuid primary key,role resident_system_role,active bool default true);
 create function private.resident_role_is(text) returns bool language sql security definer as $$select exists(select from public.resident_user_roles where active and user_id=auth.uid() and role::text=$1)$$;
 create table resident_round_sessions(id uuid primary key,meeting_date date,starts_at timestamptz,ends_at timestamptz,closed_at timestamptz,cancelled_at timestamptz,opened_at timestamptz,activity_start_time time,activity_end_time time);
 create table resident_round_attendance(session_id uuid,user_id uuid,role_at_check_in resident_system_role,checked_in_at timestamptz,primary key(session_id,user_id));
 insert into resident_profiles(user_id,full_name,pgy) select ('00000000-0000-4000-8000-'||lpad(i::text,12,'0'))::uuid,case when i=1 then 'Real (Test)' else 'Fixture '||i end,1 from generate_series(1,41) i;
 insert into resident_user_roles(user_id,role) select user_id,case user_id when '${uid(40)}' then 'staff' when '${uid(41)}' then 'admin' else 'resident' end::resident_system_role from resident_profiles;
 `);
    for (const file of [
      "20261014090000_resident_seat_map",
      "20261015090000_resident_seat_map_second_moderator",
      "20261028052905_round_workflow_defaults",
      "20261028063843_real_room_64_staff_seating",
      "20261203154138_reserve_chairman_and_staff_seats",
    ])
      await db.exec(await read("../supabase/migrations/" + file + ".sql"));
    await db.exec(await read("../supabase/manual/admin_home_v2.sql"));
    await db.exec(`
 insert into resident_round_sessions(id,meeting_date,starts_at,ends_at,opened_at) values(${id},current_date,now()-interval '1 hour',now()+interval '1 hour',now());
 insert into resident_round_seat_config(session_id,layout_id,on_time_at,created_by) select ${id},id,now(),'${uid(41)}' from resident_room_layouts where active;
 insert into resident_round_attendance select ${id},user_id,role,now()-interval '5 minutes' from resident_user_roles where user_id<='${uid(19)}' or user_id in ('${uid(38)}','${uid(40)}');
 insert into resident_seat_assignments(session_id,user_id,seat_code,seated_at,assigned_by) values (${id},'${uid(38)}','L1',now(),'${uid(38)}'),(${id},'${uid(1)}','L2',now(),'${uid(1)}');
 insert into resident_seat_requests(session_id,user_id,kind,note) values(${id},'${uid(38)}','correction','test'),(${id},'${uid(1)}','correction','real');
 `);
    const before = await snapshot();
    const install = fixture(await read("../supabase/manual/conference_v32.sql"));
    const rollback = fixture(await read("../supabase/manual/conference_v32_rollback.sql"));
    const catalog = async () =>
      (
        await db.query(
          "select oid::regprocedure::text signature,pg_get_functiondef(oid) ddl,proacl::text acl,proowner from pg_proc where pronamespace in ('public'::regnamespace,'private'::regnamespace) and prokind='f' order by 1",
        )
      ).rows;
    const base = await catalog();
    await db.exec(install);
    assert.deepEqual(await snapshot(), before);
    await db.exec("set role authenticated");
    await login(40);
    const map = await val("get_resident_seat_map(" + id + ")");
    assert.equal(map.counts.residents_total, 37);
    assert.equal(map.counts.residents_in_room, 19);
    assert.equal(map.people.filter((p) => p.role === "resident").length, 37);
    assert.ok(map.people.some((p) => p.name === "Real (Test)"));
    assert.equal(map.seats.length, 64);
    assert.equal(map.seats.find((s) => s.seat_code === "L1").occupant, null);
    assert.equal(map.seats.find((s) => s.seat_code === "L1").held, true);
    assert.equal(map.counts.seats_taken, 1);
    assert.equal(await val("(select count(*)::int from list_seat_requests(" + id + "))"), 1);
    await assert.rejects(val("admin_round_test_ids()"), /Admin/);
    await assert.rejects(val("admin_original_seat_report(" + id + ")"), /Admin/);
    await assert.rejects(val(`staff_set_resident_seat(${id},'${uid(38)}','L4')`), /Resident not found/);
    await login(38);
    assert.equal((await val("get_resident_seat_map(" + id + ")")).me.is_test, true);
    await assert.rejects(val(`hold_resident_seat(${id},'L4')`), /read-only/);
    await login(1);
    const mine = await val("get_resident_seat_map(" + id + ")");
    assert.ok(mine.people.every((p) => p.user_id === uid(1) || !p.checked_in_at));
    await assert.rejects(val("admin_round_test_ids()"), /Admin/);
    await login(41);
    const home = await val("rc_admin_home_v2(date_trunc('month',current_date)::date)");
    assert.equal(home.residents.filter((p) => !p.isTest).length, 37);
    assert.equal(home.residents.filter((p) => p.attendance > 0).length, 19);
    assert.deepEqual((await val("admin_round_test_ids()")).testIds, [uid(38), uid(39)]);
    const report = await val("admin_seat_report(" + id + ")");
    assert.equal(report.counts.residents_attended, 19);
    assert.equal(report.counts.before_on_time, 19);
    assert.equal(report.counts.staff_attended, 1);
    assert.equal(report.counts.seated, 1);
    assert.equal(report.requests.length, 1);
    assert.equal(report.people.length, 38);
    assert.equal(await val("(select seated from admin_list_seat_configs())"), 1);
    assert.equal(await val("(select pending_requests from admin_list_seat_configs())"), 1);
    const raw = await val("admin_original_seat_report(" + id + ")");
    assert.equal(raw.counts.residents_attended, 20);
    assert.equal(raw.counts.seated, 2);
    await assert.rejects(
      val(`admin_record_missing_round_attendance(${id},'${uid(39)}',now(),'fixture')`),
      /Active Resident/,
    );
    await db.exec("reset role");
    assert.deepEqual(await snapshot(), before);
    const installed = await catalog();
    const sql = installed.find((row) => row.signature.endsWith("get_resident_seat_map(uuid)")).ddl;
    await db.exec(sql.replace("declare", "declare\n  -- later release"));
    await assert.rejects(db.exec(rollback), /Unexpected function definition/);
    await db.exec("rollback");
    await db.exec(sql);
    await db.exec("insert into private.rc_test_accounts values ('" + uid(37) + "')");
    await assert.rejects(db.exec(rollback), /Test registry changed/);
    await db.exec("rollback");
    await db.exec("delete from private.rc_test_accounts where user_id='" + uid(37) + "'");
    await db.exec(`insert into resident_round_attendance values (${id},'${uid(21)}','resident',now())`);
    const after = await snapshot();
    await db.exec(rollback);
    assert.deepEqual(await catalog(), base);
    assert.deepEqual(await snapshot(), after);
    assert.equal((await val("admin_seat_report(" + id + ")")).counts.residents_attended, 21);
    assert.equal((await val("get_resident_seat_map(" + id + ")")).counts.residents_total, 39);
    await db.exec(install);
    assert.deepEqual(await snapshot(), after);
    assert.deepEqual(await catalog(), installed);
    await db.exec(`update resident_round_sessions set closed_at=now()-interval '1 minute';
 update resident_profiles set active=false where user_id='${uid(3)}'`);
    assert.equal((await val("admin_seat_report(" + id + ")")).counts.residents_attended, 20);
    assert.equal((await val("get_resident_seat_map(" + id + ")")).counts.residents_total, 36);
    await db.exec("set role anon");
    await assert.rejects(val("admin_round_test_ids()"), /permission denied/);
  } finally {
    await db.close();
  }
});
