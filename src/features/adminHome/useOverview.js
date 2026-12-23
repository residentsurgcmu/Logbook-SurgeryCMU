import {useEffect,useState} from 'react'
import {supabase} from '../../supabase'
import {bangkokMonth,summary,cohort} from './model'

export default function useOverview(actor,atHome){
  const [period,setPeriod]=useState(bangkokMonth)
  const [year,setYear]=useState('')
  const [testActor,setTestActor]=useState(null)
  const tests=Boolean(actor&&actor===testActor)
  const [version,reload]=useState(0)
  const [snapshot,setSnapshot]=useState(null)
  const key=actor+'/'+period+'/'+version
  useEffect(()=>{
    if(!actor||!atHome)return
    let live=true
    const controller=new AbortController()
    async function read(){
      try{
        const {data,error}=await supabase.rpc('rc_admin_home_v2',{p_month:period+'-01'}).abortSignal(controller.signal)
        if(error||data?.month!==period+'-01'||!Array.isArray(data.residents)||data.residents.some(p=>typeof p.isTest!=='boolean'||!Number.isInteger(p.submitted)))throw Error()
        if(live)setSnapshot({key,data})
      }catch{if(live)setSnapshot({key,error:true})}
    }
    read()
    return ()=>{live=false;controller.abort()}
  },[key,atHome,actor,period])
  const state=actor&&snapshot?.key===key?snapshot:null
  const residents=state?.data?.residents||[]
  const rows=cohort(residents,tests,year)
  return {tests,testCount:cohort(residents,true).length,setTests:v=>{setYear('');setTestActor(v?actor:null)},period,setPeriod,year,setYear,retry:()=>reload(n=>n+1),data:state?.data,error:state?.error,rows,...summary(rows)}
}
