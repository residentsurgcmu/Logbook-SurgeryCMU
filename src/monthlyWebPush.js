import { supabase } from "./supabase";

const publicKey=(import.meta.env.VITE_RC_MONTHLY_PUSH_PUBLIC_KEY || "").trim();
const store=()=>globalThis.rcPushBinding;
const script="/rc-monthly-push.js";
const enabledMarker="rc-monthly-push-device";
function mark(value){try{if(value)localStorage.setItem(enabledMarker,"1");else localStorage.removeItem(enabledMarker);}catch{/* private storage may be unavailable */}}
function hadDevice(){try{return Boolean(localStorage.getItem(enabledMarker));}catch{return false;}}
export const monthlyPushConfigured=Boolean(publicKey);
function installed(){return window.matchMedia("(display-mode: standalone)").matches || navigator.standalone===true;}
export function deviceSupport(){
  const apple=/iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform==="MacIntel" && navigator.maxTouchPoints>1);
  if(apple && !installed())return "install";
  return window.isSecureContext && "Notification" in window && "serviceWorker" in navigator && "PushManager" in window && store() ? "supported":"unsupported";
}
async function rpc(action,id,sub=null){
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),5000);
  let response;
  try {response=await supabase.rpc("rc_monthly_push_device",{p_action:action,p_id:id,p_sub:sub}).abortSignal(controller.signal);}
  finally{clearTimeout(timer);}
  const {data,error}=response;
  if(error)throw error;return data;
}
function currentSession(session){
  if(!session?.user?.id || !session.access_token)return null;
  try{
    const part=session.access_token.split(".")[1].replaceAll("-","+").replaceAll("_","/");
    const sid=JSON.parse(atob(part)).session_id;
    return sid?{user:session.user.id,session:sid}:null;
  }catch{return null;}
}
async function identity(){return currentSession((await supabase.auth.getSession()).data.session);}
async function registration(create=false){
  if(!navigator.serviceWorker)return null;
  const existing=await navigator.serviceWorker.getRegistration("/");
  if(existing?.active?.scriptURL===new URL(script,location.origin).href)return existing;
  if(!create)return null;
  await navigator.serviceWorker.register(script,{scope:"/"});
  return navigator.serviceWorker.ready;
}
export async function releasePushDevice(record,server=true){
  if(!record || !store())return;
  const left=await store().remove(record.id);
  if(!left)mark(false);
  const unregister=async()=>{
    if(left)return; // A newer login already owns the browser subscription.
    const reg=await registration(); if(!reg)return;
    for(const n of await reg.getNotifications())if(n.data?.binding===record.id)n.close();
    const sub=await reg.pushManager.getSubscription();
    if(sub && record.endpoint===sub.endpoint)await sub.unsubscribe();
  };
  const results=await Promise.allSettled([unregister(),server?rpc("remove",record.id):Promise.resolve()]);
  if(server && results[1].status==="rejected")throw results[1].reason;
}
export async function clearPushBeforeLogout(){
  if(!store() || (!publicKey && !hadDevice()))return;
  const record=await store().read();
  if(record)await releasePushDevice(record).catch(()=>{ /* local binding is removed first; server also checks the auth session */ });
}
export async function reconcilePushSession(session){
  if(!store() || (!publicKey && !hadDevice()))return;
  const record=await store().read(),who=currentSession(session);
  if(record && (record.user!==who?.user || record.session!==who?.session))await releasePushDevice(record,false);
}
export async function inspectPushDevice(user){
  if(deviceSupport()!=="supported")return false;
  const record=await store().read();if(!record || record.user!==user.id)return false;
  if(!record.ready)return false; // Another tab may be completing its opt-in.
  if(Notification.permission!=="granted" || !(await rpc("status",record.id))){
    await releasePushDevice(record);return false;
  }
  const reg=await registration(), sub=await reg?.pushManager.getSubscription();
  if(!sub || sub.endpoint!==record.endpoint){await releasePushDevice(record);return false;}
  return true;
}
export function requestMonthlyPermission(){return Notification.permission==="granted"?Promise.resolve("granted"):Notification.requestPermission();}
function applicationKey(){
  const data=atob(publicKey.replaceAll("-","+").replaceAll("_","/"));
  return Uint8Array.from(data,c=>c.charCodeAt(0));
}
export async function enablePushDevice(user,topics){
  if(navigator.locks)return navigator.locks.request("rc-monthly-push-enrol",()=>enrol(user,topics));
  return enrol(user,topics);
}
async function enrol(user,topics){
  const who=await identity();if(!who || who.user!==user.id)throw Error("SESSION");
  const reg=await registration(true);
  let record=await store().read();
  if(record && record.user===who.user && record.session===who.session && record.ready && await inspectPushDevice(user)){await deviceTopics(user,topics);return;}
  if(record)await releasePushDevice(record);
  const leftovers=await reg.pushManager.getSubscription();if(leftovers)await leftovers.unsubscribe();
  const sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:applicationKey()});
  const id=crypto.randomUUID();
  record={id,...who,endpoint:sub.endpoint,ready:false,verifyUrl:supabase.supabaseUrl+"/functions/v1/monthly-web-push"};
  try{
    const reserved=await store().reserve(record);
    if(reserved.id!==id)throw Error("CONFLICT");
    mark(true);
    if((await identity())?.session!==who.session)throw Error("SESSION");
    await rpc("add",id,{...sub.toJSON(),topics});
    if((await identity())?.session!==who.session || (await store().activate(id))?.id!==id)throw Error("SESSION");
  }catch(e){await releasePushDevice(record).catch(()=>{});throw e;}
}
export async function disablePushDevice(user){
  const record=await store().read();if(record?.user===user.id)await releasePushDevice(record);
}

export async function deviceTopics(user,topics=null) {
  const record=await store().read();
  if(!record?.ready || record.user!==user.id)throw Error("SESSION");
  const {data,error}=await supabase.rpc("rc_push_topics",{p_id:record.id,p_topics:topics});
  if(error || !Array.isArray(data))throw error || Error("PUSH_TOPICS");
  return data;
}
export async function openPushTarget(job) {
  const {data,error}=await supabase.rpc("rc_push_open",{p_job:job});
  if(error)throw error;
  return data;
}
