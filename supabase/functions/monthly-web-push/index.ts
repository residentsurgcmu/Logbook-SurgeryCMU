import {createClient} from "npm:@supabase/supabase-js@2.57.4";
import webPush from "npm:web-push@3.6.7";
import {handlePush} from "./handler.mjs";

const env=(name:string)=>Deno.env.get(name) || "";
const db=createClient(env("SUPABASE_URL"),env("SUPABASE_SERVICE_ROLE_KEY"),{auth:{persistSession:false,autoRefreshToken:false}});
const useVault=env("SUPABASE_URL").replace(/\/$/,"")==="https://dyiiivcyoatgmkmvgcnt.supabase.co" &&
  !env("RC_MONTHLY_PUSH_ENABLED") && !env("RC_PUSH_DISPATCH_SECRET");

// Dispatchers authenticate at the database before the worker can read its
// signing keys. Receipt checks have their own per-delivery proof, no key read.
async function signingKeys(dispatch:string) {
  const read=async (init:ReturnType<typeof webPush.generateVAPIDKeys>|null)=>{
    const {data,error}=await db.rpc("rc_push_signing_config",{p_dispatch:dispatch,p_init:init});
    if(error)throw Error("Signing unavailable");
    return data;
  };
  const existing=await read(null);
  if(!existing?.initialize)return existing;
  return read(webPush.generateVAPIDKeys());
}

Deno.serve(async (req:Request)=>{
  let secret=env("RC_PUSH_DISPATCH_SECRET");
  let vapid={subject:env("RC_PUSH_VAPID_SUBJECT"),publicKey:env("RC_PUSH_VAPID_PUBLIC_KEY"),privateKey:env("RC_PUSH_VAPID_PRIVATE_KEY")};
  const dispatch=req.headers.get("x-rc-push-secret") || "";
  if(useVault && req.method==="POST" && /^[a-f0-9]{64}$/.test(dispatch)){
    try{
      const keys=await signingKeys(dispatch);
      if(keys?.publicKey && keys?.privateKey){
        secret=dispatch;
        vapid={subject:"https://resident-surgery-logbook.vercel.app",publicKey:keys.publicKey,privateKey:keys.privateKey};
      }
    }catch{return new Response(null,{status:503});}
  }
  return handlePush(req,{
    enabled:useVault || env("RC_MONTHLY_PUSH_ENABLED")==="true",secret,
    canSign:Boolean(vapid.subject && vapid.publicKey && vapid.privateKey),
    async rpc(action:string,params:Record<string,unknown>){
      const {data,error}=await db.rpc("rc_monthly_push_worker",{p_action:action,...params});
      if(error)throw Error("Push state unavailable");return data;
    },
    async send(subscription:Parameters<typeof webPush.generateRequestDetails>[0], payload:Record<string,string>){
      const details=webPush.generateRequestDetails(subscription,JSON.stringify(payload),{TTL:86400,urgency:"normal",vapidDetails:vapid});
      return fetch(details.endpoint,{method:"POST",headers:details.headers as Record<string,string>,body:new Uint8Array(details.body),
        redirect:"error",signal:AbortSignal.timeout(7000)});
    }
  });
});
