const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
function allowedEndpoint(value){
  try{
    const u=new URL(value);
    return u.protocol==="https:" && !u.username && !u.password && !u.port && !u.hash && u.pathname.length>1 &&
      (u.hostname==="fcm.googleapis.com" || u.hostname==="updates.push.services.mozilla.com" || /^(?:[a-z0-9-]+\.)*push\.apple\.com$/.test(u.hostname));
  }catch{return false;}
}
const headers={"content-type":"application/json","cache-control":"no-store","access-control-allow-origin":"*","access-control-allow-methods":"POST, OPTIONS","access-control-allow-headers":"content-type"};
const respond=(status,value)=>new Response(JSON.stringify(value),{status,headers});
async function equalSecret(a,b){
  if(!a || !b)return false;
  const digest=async v=>new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(v)));
  const [x,y]=await Promise.all([digest(a),digest(b)]);
  return x.reduce((d,v,i)=>d | (v^y[i]),0)===0;
}
export async function sendClaim(job,api){
  const delivery=await api.rpc("prepare",{p_job:job});
  if(!delivery)return;
  let result="failed";
  if(allowedEndpoint(delivery.subscription?.endpoint)){
    try{
      const response=await api.send(delivery.subscription,{job:delivery.job,binding:delivery.binding,proof:delivery.proof});
      if(response.ok)result="accepted";
      else if([404,410].includes(response.status))result="expired";
      else if(response.status>=500 || response.status===408)result="unknown";
    }catch{result="unknown";}
  }
  await api.rpc("finish",{p_job:job,p_result:result});
}
export async function handlePush(req,api){
  if(req.method==="OPTIONS")return new Response(null,{status:204,headers});
  if(req.method!=="POST" || (Number(req.headers.get("content-length")) || 0)>2048)return respond(400,{});
  let body;try{const raw=await req.text();if(raw.length>2048)return respond(400,{});body=JSON.parse(raw);}catch{return respond(400,{});}
  if(!api.enabled)return respond(503,{});
  try{
    if(body?.action==="verify"){
      if(![body.job,body.proof,body.binding].every(v=>typeof v==="string" && uuid.test(v)))return respond(404,{});
      const value=await api.rpc("verify",{p_job:body.job,p_proof:body.proof,p_install:body.binding});
      return value?.notice?respond(200,{notice:value.notice,...(value.kind?{kind:value.kind}:{})}):respond(404,{});
    }
    if(body?.action!=="dispatch" || !await equalSecret(req.headers.get("x-rc-push-secret"),api.secret))return respond(403,{});
    if(!api.canSign)return respond(503,{});
    const jobs=await api.rpc("claim",{});
    const results=await Promise.allSettled(jobs.map(job=>sendClaim(job,api)));
    return respond(results.some(x=>x.status==="rejected")?503:200,{claimed:jobs.length});
  }catch{return respond(503,{});}
}
