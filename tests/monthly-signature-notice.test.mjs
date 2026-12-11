import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";

const sql = path => readFile(new URL(path, import.meta.url), "utf8");
const ink = [[[20,30],[55,60],[210,115]]];
const otherInk = [[[31,61],[99,100],[310,120]]];
const sheet = {scores:Array(20).fill(4),logs:["ครบ","ครบ"],absent_days:0,red_flag:false,evidence:{}};

test("Staff signatures stay on the signed version and unit results open only for their recipient after publication", async () => {
  const db = new PGlite();
  const scalar = async (statement,params=[]) => Object.values((await db.query(statement,params)).rows[0])[0];
  const login = id => scalar("select set_config('request.jwt.claim.sub',$1,false)",[id]);
  const act = (id,action,data={}) => scalar("select public.rc_monthly_record($1,$2,$3)",[id,action,JSON.stringify({revision:1,...data})]);
  const proof = (mode="drawn",drawing=ink,remember=false) => ({method:mode,ink:drawing,remember,attempt:randomUUID()});
  const docs = round => scalar("select public.rc_my_monthly_documents($1)",[round]);
  const template = () => scalar("select public.rc_my_signature_template()");
  const noticeResult = notice => scalar("select public.rc_monthly_notice_result($1)",[notice]);
  const [office,a,b,res,other] = Array.from({length:5},randomUUID);
  try {
    await db.exec(await sql("./support/supabase-grants-bootstrap.sql"));
    await db.exec(`create table public.resident_user_roles(user_id uuid primary key, role text, active boolean default true);
      create table public.resident_profiles(user_id uuid primary key,full_name text);
      create function private.resident_account_active() returns boolean language sql as $$select exists(select from public.resident_user_roles where user_id=auth.uid() and active)$$;
      create function private.resident_role_is(text) returns boolean language sql security definer set search_path = public as $$select exists(select from public.resident_user_roles where user_id=auth.uid() and role=$1 and active)$$;
      create table public.resident_notifications(id uuid primary key default gen_random_uuid(),recipient_id uuid not null,request_id uuid not null,
        notification_type text check(notification_type in ('assessment_requested','assessment_reminder','assessment_completed')),title text,message text,created_at timestamptz default now(),read_at timestamptz);
      alter table public.resident_notifications enable row level security;
      create policy notifications_read on public.resident_notifications for select to authenticated using(recipient_id=auth.uid());
      grant select on public.resident_notifications to authenticated;`);
    for (const filename of ["20261211090000_monthly_assessment","20261211155032_monthly_shared_rubric","20261211171003_staff_signatures_and_monthly_notices"]) {
      await db.exec(await sql("../supabase/migrations/"+filename+".sql"));
    }
    for (const [id,role] of [[office,"admin"],[a,"staff"],[b,"staff"],[res,"resident"],[other,"resident"]]) {
      await db.query("insert into public.resident_user_roles values ($1,$2,true)",[id,role]);
      await db.query("insert into public.resident_profiles values ($1,$2)",[id,role]);
    }
    for (const target of ["private.rc_staff_signature_templates","private.rc_monthly_signed_documents"]) {
      assert.equal(await scalar("select has_table_privilege('authenticated',$1,'select')",[target]),false);
    }
    assert.equal(await scalar("select has_function_privilege('authenticated','private.rc_monthly_record_core(uuid,text,jsonb)','execute')"),false);
    await db.exec("set role authenticated"); await login(office);
    const create = unit => act(null,"create",{resident:res,unit,month:"2026-12-01",roster:[a,b],coordinator:a,education:office});
    const first = await create("Unit A"), second = await create("Unit B");
    await login(a);
    await assert.rejects(act(first,"sign",sheet));
    await assert.rejects(act(first,"sign",{...sheet,signature:proof("drawn",[[[0,0],[1020,1]]])}));
    const signature = proof("drawn",ink,true);
    await act(first,"sign",{...sheet,signature});
    await act(first,"sign",{...sheet,signature});
    assert.equal((await docs(first)).length,1);
    assert.deepEqual(await template(),ink);
    await act(second,"sign",{...sheet,signature:proof("saved")});
    const [signed] = await docs(second);
    await act(second,"sign",{...sheet,signature:{...proof("drawn",otherInk,true),previousSignedAt:signed.context.signedAt}});
    assert.deepEqual(await template(),otherInk);
    assert.deepEqual((await docs(first))[0].context.ink,ink);
    assert.equal((await docs(second)).length,2);
    await assert.rejects(act(second,"sign",{...sheet,signature:proof("saved")}));
    await scalar("select public.rc_my_signature_template(true)"); assert.equal(await template(),null);
    await login(b); assert.deepEqual(await docs(first),[]); assert.equal(await template(),null);
    await login(a); await act(first,"close"); await act(first,"review",{logs:sheet.logs,outcome:"ผ่าน",reason:"ข้อสรุปของหน่วย"});
    await assert.rejects(act(first,"notify"));
    await login(b); await act(first,"accept",{signature:proof()});
    assert.equal((await docs(first))[0].kind,"accept");
    assert.deepEqual((await docs(first))[0].document.item_means.map(Number),Array(20).fill(4));
    await login(a); await act(first,"notify"); await login(res);
    assert.equal(Number(await scalar("select count(*) from public.resident_notifications")),0);
    await login(a); await act(first,"publish"); await login(res);
    const notice = await scalar("select id from public.resident_notifications where notification_type='monthly_published'");
    const target = await noticeResult(notice);
    assert.equal(target.round_id,first);assert.equal(target.source,"unit"); assert.equal(target.revision,1);
    assert.equal(target.acknowledged_at,null);
    await login(other); assert.equal(await noticeResult(notice),null); await assert.rejects(act(first,"ack"));
    await login(res);await act(first,"ack");assert.ok((await noticeResult(notice)).acknowledged_at);
    await assert.rejects(template());
  } finally { await db.close(); }
});
