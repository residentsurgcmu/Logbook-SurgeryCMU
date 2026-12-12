import test from "node:test";
import assert from "node:assert/strict";
import {runInNewContext} from "node:vm";
import {readFile} from "node:fs/promises";
import {randomUUID} from "node:crypto";
const script=await readFile(new URL("../public/rc-monthly-push.js",import.meta.url),"utf8");

function makeWorker() {
  const listeners={}, notices=[],windows=[],job=randomUUID(),proof=randomUUID(),id=randomUUID(),notice=randomUUID();
  const options={current:{ready:true,id,verifyUrl:"https://pilot.example.test/verify"},server:{notice},verified:[],afterVerify:null,afterShow:null};
  const self={location:{origin:"https://pilot.example.test"},addEventListener:(name,fn)=>{listeners[name]=fn;},
    registration:{showNotification:async(title,data)=>{notices.push({title,data});options.afterShow?.();},getNotifications:async()=>notices.map(n=>({close(){n.closed=true;}}))},
    clients:{matchAll:async()=>[],openWindow:async url=>windows.push(url)}};
  runInNewContext(script,{self,URL,importScripts:()=>{},rcPushBinding:{read:async()=>options.current},fetch:async(url,init)=>{
    options.verified.push(JSON.parse(init.body));options.afterVerify?.();return {ok:Boolean(options.server),json:async()=>options.server};}});
  const fire=async(type,data)=>{let done;listeners[type]({...data,waitUntil(p){done=p;}});await done;};
  const payload={binding:id,job,proof};
  return {options,id,notice,notices,windows,payload,push:(msg=payload)=>fire("push",{data:{json:()=>msg}}),
    click:()=>fire("notificationclick",{notification:{data:notices.at(-1)?.data.data || {binding:id,notice},close(){}}})};
}
test("monthly Push checks this device and the server before showing the generic title",async()=>{
  const w=makeWorker();await w.push();assert.deepEqual(w.options.verified[0],{...w.payload,action:"verify"});
  assert.equal(w.notices.length,1);assert.equal(w.notices[0].title,"มีรายการใหม่ใน Resident Corner");assert.equal(w.notices[0].data.body,undefined);
  assert.deepEqual(Object.keys(w.notices[0].data.data).sort(),["binding","notice"]);
  await w.click();assert.deepEqual(w.windows,["https://pilot.example.test/?monthlyNotice="+w.notice]);
});
test("queued Push after logout, switch, revocation or a change during delivery stays closed",async()=>{
  for(const alter of [
    w=>{w.options.current=null;},w=>{w.options.current.id=randomUUID();},w=>{w.options.current.ready=false;},
    w=>{w.options.server=null;},w=>{w.options.afterVerify=()=>{w.options.current=null;};},
  ]){const w=makeWorker();alter(w);await w.push();assert.equal(w.notices.length,0);}
  const w=makeWorker();w.options.afterShow=()=>{w.options.current=null;};await w.push();assert.equal(w.notices[0].closed,true);
  await w.click();assert.equal(w.windows.length,0);
});
test("malformed Push never opens an arbitrary link",async()=>{
  const w=makeWorker();await w.push({...w.payload,job:"ignored"});assert.equal(w.options.verified.length,0);
  w.options.server={notice:"https://example.test/"};await w.push();assert.equal(w.notices.length,0);
});

test("Friday, Grand Round and assessment notifications have fixed titles and open only the signed-in event route",async()=>{
  const labels={friday_qr:"เปิดสแกนเช็กชื่อ Friday Conference แล้ว",grand_7:"Grand Round ในอีก 7 วัน",grand_3:"Grand Round ในอีก 3 วัน",
    epa_request:"มีคำขอประเมิน EPA/PBA ใหม่",epa_reminder:"มีคำขอ EPA/PBA ที่รอประเมินครบ 24 ชั่วโมง",epa_result:"มีผลประเมิน EPA/PBA ใหม่"};
  for(const [kind,title] of Object.entries(labels)){
    const w=makeWorker();w.options.server={notice:w.notice,kind,score:4,title:"ignore server text",url:"https://example.test"};
    await w.push();assert.equal(w.notices[0].title,title);assert.equal(w.notices[0].data.body,undefined);
    await w.click();assert.deepEqual(w.windows,["https://pilot.example.test/?pushEvent="+w.notice]);
  }
  const w=makeWorker();w.options.server={notice:w.notice,kind:"not-a-topic"};await w.push();assert.equal(w.notices.length,0);
});
