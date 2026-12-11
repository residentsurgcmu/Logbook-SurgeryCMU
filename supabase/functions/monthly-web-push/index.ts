import {createClient} from "npm:@supabase/supabase-js@2.57.4";
import webPush from "npm:web-push@3.6.7";
import {handlePush} from "./handler.mjs";

const env=(name:string)=>Deno.env.get(name) || "";
const db=createClient(env("SUPABASE_URL"),env("SUPABASE_SERVICE_ROLE_KEY"),{auth:{persistSession:false,autoRefreshToken:false}});
const vapid={subject:env("RC_PUSH_VAPID_SUBJECT"),publicKey:env("RC_PUSH_VAPID_PUBLIC_KEY"),privateKey:env("RC_PUSH_VAPID_PRIVATE_KEY")};
Deno.serve((req:Request)=>handlePush(req,{
  enabled:env("RC_MONTHLY_PUSH_ENABLED")==="true",secret:env("RC_PUSH_DISPATCH_SECRET"),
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
}));
