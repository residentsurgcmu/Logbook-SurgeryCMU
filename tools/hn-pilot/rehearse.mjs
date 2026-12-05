// In-memory fixture only. No network or live Supabase credentials.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {PGlite} from "@electric-sql/pglite";
import {isCaseHn, isCaseHnPilotEnabled, sealPilotHn} from "../../src/caseHnPilotCrypto.js";

const db=new PGlite();
try {
  const publicKey=JSON.parse(readFileSync(process.argv[2],"utf8"));
  const keyId=publicKey.keyId, auth="authenticated";
  const owner="00000000-1111-4000-8000-000000000001";
  const other="00000000-1111-4000-8000-000000000002";
  const future="00000000-1111-4000-8000-000000000004";
  const admin="00000000-1111-4000-8000-000000000003";
  const uuid="00000000-2222-4000-8000-000000000001";
  const uuid2="00000000-2222-4000-8000-000000000002";
  const code="ADM-00001";
  const q=async (s,p=[]) => (await db.query(s,p)).rows[0]?.result;
  const run=(f)=>db.exec(readFileSync(new URL("../../supabase/migrations/"+f,import.meta.url),"utf8"));
  const role=async (who,id=null)=>{
    await db.exec("reset role");
    await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id??""]);
    if(who) await db.exec("set role "+who);
  };
  const status=(id=uuid)=>q("select public.rc_hn_pilot_case($1,'status') as result",[id]);
  const save=(cipher,revision)=>q("select public.rc_hn_pilot_case($1,'save',$2,$3,$4) as result",[uuid,keyId,cipher,revision]);
  const exportBundle=(ids=[uuid])=>q("select rc_hn_prod_private.export_bundle($1::uuid[]) as result",[ids]);
  const history=async (before=null, limit=50)=>(await db.query(
    "select * from rc_hn_prod_private.export_history($1::uuid,$2::integer)",[before,limit])).rows;
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls; create role authenticator;
    create schema auth;
    create function auth.uid() returns uuid language sql stable return nullif(current_setting('request.jwt.claim.sub',true),'')::uuid;
    create table public.resident_user_roles(user_id uuid primary key,role text,active boolean);
    create table public.resident_profiles(user_id uuid primary key,active boolean);
    create sequence public.resident_admission_case_seq start 3;
    create table public.resident_admission_cases(id uuid primary key,owner_id uuid,case_code text unique,deleted_at timestamptz,
      admit_date date,age_years smallint not null check(age_years between 0 and 120),sex text,diagnosis text,
      management text,operation text,unit_name text,status text,treatment_type text,created_by uuid,updated_by uuid);
  `);
  for(const [id,who] of [[owner,"resident"],[other,"resident"],[admin,"admin"]]){
    await db.query("insert into public.resident_user_roles values($1,$2,true)",[id,who]);
    await db.query("insert into public.resident_profiles values($1,true)",[id]);
  }
  await db.query("insert into public.resident_admission_cases(id,owner_id,case_code,age_years) values($1,$3,$4,0),($2,$3,'ADM-00002',40)",[uuid,uuid2,owner,code]);
  await run("20261122100000_hn_production_foundation.sql");
  await run("20261122110000_hn_production_pilot_interfaces.sql");
  await run("20261126160000_hn_pilot_create_case.sql");
  await run("20261126161000_hn_pilot_export_history.sql");
  await run("20261126190000_hn_pilot_active_residents.sql");
  await run("20261126210000_hn_pilot_web_export.sql");
  await run("20261126220000_hn_export_by_admit_date.sql");
  await run("20261205070000_admission_unknown_age.sql");
  assert.equal(await q("select age_years as result from public.resident_admission_cases where id=$1",[uuid]),0);
  const host="https://dyiiivcyoatgmkmvgcnt.supabase.co";
  assert.equal(isCaseHnPilotEnabled("true",host,keyId),true);
  assert.equal(isCaseHnPilotEnabled("false",host,keyId),false);
  assert.equal(isCaseHnPilotEnabled("true",host),false);
  assert.equal(isCaseHnPilotEnabled("true","https://vijxiststybmuchcghux.supabase.co",keyId),false);
  for(const bad of ["123456","00123456","DEMO-0123456",1234567,"0123456\n"]) assert.equal(isCaseHn(bad),false);
  const hn="0123456";
  const sealed=await sealPilotHn({publicKey,configuredKey:keyId,caseUuid:uuid,caseCode:code,hn});
  await assert.rejects(sealPilotHn({publicKey:{...publicKey,format:"rc-hn-demo-v1"},configuredKey:keyId,caseUuid:uuid,caseCode:code,hn}));
  await role(auth,owner);
  assert.equal(await status(),null);
  await assert.rejects(save(sealed.ciphertext,0),{code:"42501"});
  await role(null);
  await db.query("insert into rc_hn_prod_private.public_keys(spki) values(decode($1,'base64'))",[publicKey.spki]);
  await db.query("insert into rc_hn_prod_private.pilot_config(enabled,key_id) values(true,$1)",[keyId]);
  await db.query("insert into rc_hn_prod_private.pilot_cases values($1)",[uuid]);
  await role(auth,owner);
  assert.deepEqual(await status(),{saved:false,revision:0,publicKey});
  assert.equal(await status(uuid2),null);
  await assert.rejects(save(hn,0),{code:"22023"});
  assert.deepEqual(await save(sealed.ciphertext,0),{saved:true,revision:1});
  await assert.rejects(save(sealed.ciphertext,0),{code:"40001"});
  assert.deepEqual(await status(),{saved:true,revision:1,publicKey});
  for(const [who,id] of [[auth,other],[auth,admin],["anon",null],["service_role",null],["authenticator",null]]){
    await role(who,id);
    if(who===auth) assert.equal(await status(),null);
    else await assert.rejects(status(),{code:"42501"});
    await assert.rejects(save(sealed.ciphertext,1),{code:"42501"});
    await assert.rejects(exportBundle(),{code:"42501"});
    await assert.rejects(history(),{code:"42501"});
    await assert.rejects(q("select ciphertext from rc_hn_prod_private.records"),{code:"42501"});
  }
  await role(auth,owner);
  await assert.rejects(exportBundle(),{code:"42501"});
  await assert.rejects(history(),{code:"42501"});
  await assert.rejects(q("select public.rc_hn_pilot_case($1,'download') as result",[uuid]),{code:"42501"});
  await role(null);
  await assert.rejects(exportBundle([uuid,uuid2]),{code:"22023"});
  await assert.rejects(exportBundle([uuid,uuid]),{code:"22023"});
  assert.equal(await q("select count(*)::int as result from rc_hn_prod_private.export_log"),0);
  const bundle=await exportBundle();
  assert.equal(bundle.records[0].ciphertext,sealed.ciphertext);
  assert.equal(bundle.records[0].revision,1);
  assert.equal(await q("select count(*)::int as result from rc_hn_prod_private.export_log where case_ids=array[$1]::uuid[] and revisions=array[1]",[uuid]),1);
  const createId="00000000-2222-4000-8000-000000000003";
  const create=(op,fields,key,cipher,id=createId)=>q("select public.rc_hn_pilot_create_case($1,$2,$3,$4,$5) as result",
    [op,id,fields??null,key??null,cipher??null]);
  const fields={admit_date:"2026-11-20",age_years:null,sex:"unspecified",diagnosis:"fixture",
    management:"",operation:"",unit_name:"Upper GI",status:"admit",treatment_type:"conservative"};
  await role(auth,admin);
  assert.equal(await create("status"),null);
  await assert.rejects(create("reserve"),{code:"42501"});
  await role(auth,owner);
  assert.equal((await create("status")).eligible,true);
  const reserved=await create("reserve");
  assert.equal(reserved.caseCode,"ADM-00003");
  assert.deepEqual(await create("reserve"),reserved);
  const encrypted=await sealPilotHn({publicKey:reserved.publicKey,configuredKey:keyId,
    caseUuid:createId,caseCode:reserved.caseCode,hn});
  await assert.rejects(create("save",fields,keyId,null),{code:"22023"});
  await assert.rejects(create("save",fields,keyId,hn),{code:"22023"});
  await assert.rejects(create("save",{...fields,hn},keyId,encrypted.ciphertext),{code:"22023"});
  const {age_years, ...missingAge} = fields;
  await assert.rejects(create("save",missingAge,keyId,encrypted.ciphertext),{code:"22023"});
  await assert.rejects(create("save",{...fields,age_years:"999"},keyId,encrypted.ciphertext),{code:"23514"});
  await role(null);
  assert.equal(await q("select count(*)::int as result from public.resident_admission_cases where id=$1",[createId]),0);
  assert.equal(await q("select count(*)::int as result from rc_hn_prod_private.records where case_id=$1",[createId]),0);
  await role(auth,other);
  await assert.rejects(create("save",fields,keyId,encrypted.ciphertext),{code:"42501"});
  await role(auth,owner);
  assert.deepEqual(await create("save",fields,keyId,encrypted.ciphertext),{id:createId});
  assert.deepEqual(await create("save",fields,keyId,encrypted.ciphertext),{id:createId});
  await assert.rejects(create("save",{...fields,diagnosis:"different"},keyId,encrypted.ciphertext),{code:"40001"});
  await role(null);
  for (const table of ["public.resident_admission_cases","rc_hn_prod_private.pilot_cases","rc_hn_prod_private.records"]) {
    const column = table.startsWith("public.") ? "id" : "case_id";
    assert.equal(await q(`select count(*)::int as result from ${table} where ${column}=$1`, [createId]), 1);
  }
  const roundTrip=await exportBundle([createId]);
  assert.deepEqual((await db.query("select age_years,sex from public.resident_admission_cases where id=$1",[createId])).rows,
    [{age_years:null,sex:"unspecified"}]);
  assert.equal(roundTrip.records[0].ciphertext,encrypted.ciphertext);
  assert.equal(roundTrip.records[0].caseId,reserved.caseCode);
  // A future invite gets access only once both the Resident role and profile are active.
  const futureCaseId="00000000-2222-4000-8000-000000000004";
  await db.query("insert into public.resident_profiles values($1,false)",[future]);
  await db.query("insert into public.resident_user_roles values($1,'resident',false)",[future]);
  await role(auth,future);
  assert.equal(await create("status"),null);
  await assert.rejects(create("reserve",null,null,null,futureCaseId),{code:"42501"});
  await role(null);
  await db.query("update public.resident_user_roles set active=true where user_id=$1",[future]);
  await role(auth,future);
  assert.equal(await create("status"),null);
  await role(null);
  await db.query("update public.resident_profiles set active=true where user_id=$1",[future]);
  await role(auth,future);
  assert.equal((await create("status")).eligible,true);
  const futureReservation=await create("reserve",null,null,null,futureCaseId);
  const futureEnvelope=await sealPilotHn({publicKey:futureReservation.publicKey,configuredKey:keyId,
    caseUuid:futureCaseId,caseCode:futureReservation.caseCode,hn});
  await role(null);
  await db.query("update public.resident_user_roles set active=false where user_id=$1",[future]);
  await role(auth,future);
  assert.equal(await create("status"),null);
  await assert.rejects(create("save",fields,keyId,futureEnvelope.ciphertext,futureCaseId),{code:"42501"});
  await role(null);
  await db.query("update public.resident_user_roles set active=true where user_id=$1",[future]);
  await role(auth,future);
  assert.deepEqual(await create("save",{...fields,age_years:"40",sex:"male"},keyId,futureEnvelope.ciphertext,futureCaseId),{id:futureCaseId});
  await assert.rejects(exportBundle(),{code:"42501"});
  await assert.rejects(history(),{code:"42501"});
  await role(null);
  assert.equal(await q("select count(*)::int as result from rc_hn_prod_private.pilot_creators"),0);
  console.error("PASS: existing and future active Residents, inactive profile, revocation, and no separate HN allowlist");
  await db.query("update public.resident_profiles set active=false where user_id=$1",[owner]);
  await role(auth,owner);
  assert.equal(await status(),null);
  await assert.rejects(save(sealed.ciphertext,1),{code:"42501"});
  await role(null);
  await db.exec("update rc_hn_prod_private.pilot_config set enabled=false");
  await assert.rejects(exportBundle(),{code:"42501"});
  await role(auth,future);
  assert.equal(await create("status"),null);
  await assert.rejects(create("reserve",null,null,null,futureCaseId),{code:"42501"});
  await assert.rejects(create("save",fields,keyId,futureEnvelope.ciphertext,futureCaseId),{code:"42501"});
  await role(null);
  await db.exec("update rc_hn_prod_private.pilot_config set enabled=true");
  const web=(op, ids=null, prefix="")=>q("select public.rc_hn_pilot_web_export($1,$2::uuid[],$3) as result",[op,ids,prefix]);
  for(const [who,id] of [[auth,future],[auth,other],[auth,null],["anon",null],["service_role",null],["authenticator",null]]) {
    await role(who,id);
    if(who===auth) assert.equal(await web("status"),null);
    else await assert.rejects(web("status"),{code:"42501"});
    await assert.rejects(web("list"),{code:"42501"});
    await assert.rejects(web("list-day",null,"2026-11-26"),{code:"42501"});
    await assert.rejects(web("download",[createId]),{code:"42501"});
  }
  await role(null);
  await db.query("insert into rc_hn_prod_private.web_export_operators values($1)",[other]);
  await role(auth,other);
  assert.deepEqual(await web("status"),{allowed:true});
  const byCode = await web("list",null,reserved.caseCode);
  assert.equal(byCode.length,1);
  assert.equal(byCode[0].id,createId);
  assert.equal(byCode[0].code,reserved.caseCode);
  assert.deepEqual((await web("list-day",null,byCode[0].admitDate)).map(row=>row.id),[futureCaseId,createId]);
  assert.deepEqual(await web("list-day",null,"2020-01-02"),[]);
  await assert.rejects(web("list-day",null,"ADM-00001"),{code:"22023"});
  assert.deepEqual(await web("list",null,"99999"),[]);
  await assert.rejects(web("list",null,"ADM-%"),{code:"22023"});
  await assert.rejects(web("download",[]),{code:"22023"});
  await assert.rejects(web("download",[createId,createId]),{code:"22023"});
  await assert.rejects(web("download",[createId,null]),{code:"22023"});
  await assert.rejects(web("download",[createId,uuid2]),{code:"22023"});
  assert.deepEqual(await web("download",[createId]),roundTrip);
  await assert.rejects(q("select * from rc_hn_prod_private.web_export_log"),{code:"42501"});
  await assert.rejects(q("select * from rc_hn_prod_private.records"),{code:"42501"});
  await role(auth,admin);
  assert.deepEqual(await web("status"),{allowed:true});
  assert.deepEqual(await web("download",[createId]),roundTrip);
  await role(null);
  for(const id of [other,admin]) {
    assert.equal(await q("select count(*)::int as result from rc_hn_prod_private.web_export_log where operator_id=$1 and case_ids=array[$2]::uuid[] and revisions=array[1]",[id,createId]),1);
  }
  assert.equal(await q("select count(*)::int as result from rc_hn_prod_private.web_export_log"),2);
  await db.query("update public.resident_profiles set active=false where user_id=$1",[other]);
  await role(auth,other);
  assert.equal(await web("status"),null);
  await assert.rejects(web("download",[createId]),{code:"42501"});
  await role(null);
  await db.query("update public.resident_user_roles set active=false where user_id=$1",[admin]);
  await role(auth,admin);
  assert.equal(await web("status"),null);
  await role(null);
  await db.query("update public.resident_user_roles set active=true where user_id=$1",[admin]);
  await db.exec("update rc_hn_prod_private.pilot_config set enabled=false");
  await role(auth,admin);
  assert.equal(await web("status"),null);
  await assert.rejects(web("download",[createId]),{code:"42501"});
  await role(null);
  await db.exec("update rc_hn_prod_private.pilot_config set enabled=true");
  console.error("PASS: web export authorization, private receipts, fail-closed bundle, deactivate, and freeze");
  // Separate session logins model named non-owner operators, with only function grants.
  await db.exec(`
    create role fixture_export_a login;
    create role fixture_export_b login;
    grant usage on schema rc_hn_prod_private to fixture_export_a, fixture_export_b;
    grant execute on function rc_hn_prod_private.export_bundle(uuid[]),
      rc_hn_prod_private.export_history(uuid,integer) to fixture_export_a, fixture_export_b;
    set session authorization fixture_export_a;
  `);
  assert.deepEqual(await history(), []);
  await exportBundle([uuid,createId]);
  await exportBundle([createId]);
  const own = await history();
  assert.equal(own.length, 2);
  assert.deepEqual(own[0].case_ids, [createId]);
  assert.deepEqual(own[1].case_ids, [uuid,createId]);
  assert.deepEqual(own[1].revisions, [1,1]);
  for (const receipt of own) {
    assert.deepEqual(Object.keys(receipt).sort(), ["case_ids","export_id","exported_at","operator_login","revisions"]);
    assert.equal(receipt.operator_login, "fixture_export_a");
    assert.ok(Number.isFinite(new Date(receipt.exported_at).getTime()));
  }
  assert.deepEqual(await history(null,1), [own[0]]);
  assert.deepEqual(await history(own[0].export_id,1), [own[1]]);
  assert.deepEqual(await history(own[1].export_id,1), []);
  await assert.rejects(history(null,101), {code:"22023"});
  await assert.rejects(q("select * from rc_hn_prod_private.records"), {code:"42501"});
  await assert.rejects(q("select * from rc_hn_prod_private.export_log"), {code:"42501"});
  await db.exec("reset session authorization");
  await db.exec("set session authorization fixture_export_b");
  assert.deepEqual(await history(own[0].export_id), []);
  assert.deepEqual(await history(), []);
  await exportBundle([uuid]);
  const otherReceipt = (await history())[0];
  assert.equal(otherReceipt.operator_login, "fixture_export_b");
  assert.deepEqual(otherReceipt.case_ids, [uuid]);
  await db.exec("reset session authorization");
  await db.exec("set session authorization fixture_export_a");
  assert.deepEqual(await history(otherReceipt.export_id), []);
  assert.deepEqual(await history(), own);
  console.error("PASS: one case after replay; own export receipts only; no direct table access; freeze still blocks exports");
  console.log(JSON.stringify(roundTrip));
} finally { await db.close(); }
