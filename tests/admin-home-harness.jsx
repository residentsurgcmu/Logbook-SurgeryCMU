// Local synthetic UI harness only; this is not an application entry point.
import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import ResidentPlatform from "../src/features/ResidentPlatform";
import "../src/tokens.css";
import "../src/styles.css";
import "../src/resident.css";
import "../src/mobile-assessment.css";
import "../src/residentCorner.css";
import "../src/mySpace.css";
import "../src/seatMap.css";
import "../src/workspaceThemes.css";
import {supabase} from '../src/supabase'
import {bangkokMonth} from '../src/features/adminHome/model'

const units=['Trauma','HPB','Upper GI','Colorectal','Vascular','Breast','Pediatric']
const names=['ปวีณา','นิธิ','ชลธิชา','อรทัย','ดนัย','กัญญา','พิมพ์ชนก','วีรภัทร']
function summary(month){
  const residents=Array.from({length:39},(_,i)=>{
    const stage=i<5?'collect':i<7?'review':i===7?'sign':i<10?'notified':'published'
    const pgy=i>=37?1:i<12?1:i<21?2:i<31?3:4
    return {isTest:i>=37,submitted:i<30?2:0,id:String(i),name:names[i%8]+' '+String.fromCharCode(3585+Math.floor(i/8))+'.',pgy,
      mapped:i<37,found:i<3||i>=37?null:i===3?0:i+1,rounds:i>=37?[]:[{unit:units[i%7],stage}],
      essential:pgy>=3&&i<37?{met:i<25?15:18,total:18,review:0}:null,
      attendance:i<33?3:0,pending:i<6?2:0,exam:i>=37?null:i<2?'pending':'recorded'}
  })
  return {month,sessions:4,logAccess:true,residents:month===bangkokMonth()+'-01'?residents:[]}
}
const params=new URLSearchParams(location.search)
window.calls=[]
window.homeCalls=0
supabase.rpc=(name,args)=>{
  if(name==='rc_admin_home_v2'){
    window.homeCalls++
    return {abortSignal:async()=>params.has('error')?{error:true}:{data:summary(args.p_month)}}
  }
  if(params.has('d1')&&['rc_monthly_opening','rcst_fern_import'].includes(name)){
    window.calls.push([name,args.p_action||args.p_month])
    const mapping=Array.from({length:39},(_,i)=>({id:String(i),name:'Demo '+i,mode:i<37?'exact':'withdrawn',pgy:1}))
    if(name==='rc_monthly_opening')return Promise.resolve({data:{people:[],opened:[]}})
    if(args.p_action==='preview')return Promise.resolve({data:{token:'demo',loss:args.p_data.extra?0:1,changes:args.p_data.reports.map(r=>({id:r.id,month:r.month,next:r.found,old:1}))}})
    return Promise.resolve({data:{mapping,history:[{live:true,kind:'baseline',revision:1,time:'2026-12-01'}]}})
  }
  const response={data:name==='rc_mailbox'?{support:!params.has('limited')}:name==='rcst_fern_import'?{mapping:[]}:name==='rc_monthly_workspace'?{rounds:[],people:[]}:[]}
  return Object.assign(Promise.resolve(response),{range:async()=>response})
}
function Harness(){
  const [role,change]=useState(params.get('role')||'admin')
  window.swap=change
  const user={id:role,name:role==='admin'?'Fern':'ผู้ใช้ตัวอย่าง',role,pgy:role==='resident'?1:null}
  const workspace={user,profiles:[user],allProfiles:[user],staffDirectory:[],registeredStaff:[],assignments:[],templates:[],assessments:[],requests:[],notifications:[],examRecords:[],epaProgress:[]}
  return <ResidentPlatform workspace={workspace} onRefresh={()=>{}} onLogout={()=>{}} onThemeChange={()=>{}}/>
}
createRoot(document.getElementById('root')).render(<Harness/>)
