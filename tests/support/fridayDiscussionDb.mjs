import {PGlite} from "@electric-sql/pglite";
import {readFile} from "node:fs/promises";
import {randomUUID} from "node:crypto";
const source=path=>readFile(new URL(path,import.meta.url),"utf8");

// Models the existing agenda, member ACL and image relations. All records are synthetic.
export async function fridayFixture(day="2026-12-11") {
  const db=new PGlite();
  await db.exec(await source("./supabase-grants-bootstrap.sql"));
  await db.exec(`grant usage on schema private to authenticated;
    create table public.resident_profiles(user_id uuid primary key,full_name text,active boolean);
    create table public.resident_user_roles(user_id uuid primary key references public.resident_profiles,role text,active boolean);
    create table public.resident_admission_cases(id uuid primary key,admit_date date,deleted_at timestamptz);
    create table public.resident_case_media(id uuid primary key,case_id uuid references public.resident_admission_cases,created_at timestamptz default now(),deleted_at timestamptz);
    create table public.resident_conference_sessions(meeting_date date primary key,range_from date,range_to date,excluded_case_ids uuid[],added_case_ids uuid[]);
    create function private.resident_case_member() returns boolean language sql stable security definer set search_path='' as $$
      select exists(select from public.resident_user_roles r join public.resident_profiles p using(user_id) where r.user_id=auth.uid() and r.active and p.active) $$;
    create function private.resident_can_manage_conference() returns boolean language sql stable as $$select private.resident_case_member()$$;`);
  await db.exec(await source("../../supabase/migrations/20261211180433_friday_case_discussion.sql"));
  const people=[];
  for(const [role,name] of [["staff","อ. วาริน ตัวอย่าง"],["resident","นพ. ธันวา ตัวอย่าง"],["staff","อ. อรุณ ตัวอย่าง"],["resident","พญ. นลิน ตัวอย่าง"],["admin","ผู้จัดรอบ ตัวอย่าง"]]) {
    const id=randomUUID();
    people.push({user_id:id,role,active:true,full_name:name});
    await db.query("insert into public.resident_profiles values ($1,$2,true)",[id,name]);
    await db.query("insert into public.resident_user_roles values ($1,$2,true)",[id,role]);
  }
  const cases=[];
  for(let i=0;i<10;i++) {
    const id=randomUUID();
    const dayBefore=(await db.query("select ($1::date-1)::text date",[day])).rows[0].date;
    await db.query("insert into public.resident_admission_cases values ($1,$2,null)",[id,dayBefore]);
    const extended=i>=5?" with a longer synthetic description to exercise the second page and its scrollable rows":"";
    cases.push({id,admit_date:dayBefore,case_code:"SIM-"+String(i+1).padStart(2,"0"),diagnosis:"Synthetic Friday case "+(i+1)+extended,
      age_years:40,sex:"female",treatment_type:"operative",operation:"Simulated actual plan "+(i+1),management:"",
      unit_name:"Upper GI",resident_case_media:[]});
  }
  const media=randomUUID();
  await db.query("insert into public.resident_case_media(id,case_id) values ($1,$2)",[media,cases[6].id]);
  cases[6].resident_case_media.push({id:media,deleted_at:null});
  const command=(actor,action="read",id=null,data={},date=day)=>db.transaction(async tx=>{
    await tx.exec("set local role authenticated");
    await tx.query("select set_config('request.jwt.claim.sub',$1,true)",[actor]);
    const result=await tx.query("select public.rc_friday_discussion($1,$2,$3,$4) data",[date,id,action,JSON.stringify(data)]);
    return result.rows[0].data;
  });
  return {db,people,cases,media,day,command};
}
