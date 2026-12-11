/* global rcPushBinding */
importScripts("/rc-push-store.js");
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const titles={friday_qr:"เปิดสแกนเช็กชื่อ Friday Conference แล้ว",grand_7:"Grand Round ในอีก 7 วัน",grand_3:"Grand Round ในอีก 3 วัน",
  epa_request:"มีคำขอประเมิน EPA/PBA ใหม่",epa_reminder:"มีคำขอ EPA/PBA ที่รอประเมินครบ 24 ชั่วโมง",epa_result:"มีผลประเมิน EPA/PBA ใหม่"};
self.addEventListener("install",event=>event.waitUntil(self.skipWaiting()));
self.addEventListener("activate",event=>event.waitUntil(self.clients.claim()));
self.addEventListener("push",event=>{
  event.waitUntil((async()=>{
    let payload;try {payload=event.data?.json();}catch{return;}
    if(!payload || ![payload.job,payload.proof,payload.binding].every(v=>typeof v==="string" && uuid.test(v)))return;
    const local=await rcPushBinding.read();
    if(!local?.ready || local.id!==payload.binding)return;
    let result;
    try {
      const response=await fetch(local.verifyUrl,{method:"POST",credentials:"omit",cache:"no-store",redirect:"error",
        headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"verify",job:payload.job,proof:payload.proof,binding:local.id})});
      if(!response.ok)return;
      result=await response.json();
    }catch{return;}
    if(!uuid.test(result?.notice || "") || (await rcPushBinding.read())?.id!==local.id)return;
    if(result.kind && !Object.hasOwn(titles,result.kind))return;
    const tag="rc-notice-"+result.notice;
    await self.registration.showNotification(titles[result.kind] || "มีรายการใหม่ใน Resident Corner",{
      tag,icon:"/rc-relay-v1-192.png",data:{notice:result.notice,binding:local.id,...(result.kind?{kind:result.kind}:{})}
    });
    if((await rcPushBinding.read())?.id!==local.id){
      for(const notification of await self.registration.getNotifications({tag}))notification.close();
    }
  })());
});
self.addEventListener("notificationclick",event=>{
  const {notice,binding,kind}=event.notification.data || {}; event.notification.close();
  event.waitUntil((async()=>{
    if(!uuid.test(notice || "") || (await rcPushBinding.read())?.id!==binding)return;
    const url=new URL("/",self.location.origin);url.searchParams.set(kind?"pushEvent":"monthlyNotice",notice);
    const clients=await self.clients.matchAll({type:"window",includeUncontrolled:true});
    const same=clients.find(client=>client.url===url.href);
    if(same)await same.focus();else await self.clients.openWindow(url.href);
  })());
});
