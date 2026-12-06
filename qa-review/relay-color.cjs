'use strict';
const {chromium,webkit}=require('playwright');
const {PNG}=require('pngjs');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const dir=process.env.EVIDENCE_DIR, themes=['horizon','index','aperture','suture','fold'];
const stage=process.argv[2], base='http://127.0.0.1:'+process.argv[3], revised=stage==='after';
const engine=process.argv[4];
const root=path.join(dir,stage+'-'+engine);fs.mkdirSync(root,{recursive:true});
const metrics=[],proof=[],errors=[];
const uid='aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',sid='bbbbbbbb-bbbb-4ccc-8ddd-eeeeeeeeeeee';
const now='2026-12-06T08:00:00Z';
const cases=['Acute appendicitis','Small bowel obstruction','Inguinal hernia'];
function fixture(role){
 const staff=role==='staff',email=role+'@example.invalid';
 const person={user_id:uid,full_name:role==='resident'?'นพ.ตัวอย่าง ทดสอบ':staff?'อาจารย์ ตัวอย่าง':'ผู้ดูแล ทดสอบ',active:true,email,pgy:role==='resident'?2:null,qr_token:'fd1ccef0-4e01-4259-aa12-377fe04a33ff'};
 const user={id:uid,email,role:'authenticated',aud:'authenticated',app_metadata:{provider:'email'},user_metadata:{},created_at:'2026-11-01T00:00:00Z'};
 const b64=v=>Buffer.from(JSON.stringify(v)).toString('base64url');
 const token=b64({alg:'HS256',typ:'JWT'})+'.'+b64({sub:uid,role:'authenticated',exp:2200000000,iat:1796000000})+'.fixture';
 const session={user,access_token:token,expires_in:3600,token_type:'bearer',refresh_token:'sample-refresh'};
 const template={id:sid,template_type:'EPA',template_code:'EPA-1',title:'ประเมินการดูแลผู้ป่วยศัลยกรรม',active:true,resident_template_criteria:[]};
 return async (route)=>{
  const req=route.request(),u=new URL(req.url());if(u.hostname==='127.0.0.1')return route.continue();
  if(u.hostname!=='uxfixture.supabase.co')return route.abort();
  const p=u.pathname,op=p.split('/').pop(),headers={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'GET, POST, PUT, DELETE, OPTIONS, PATCH, HEAD','access-control-expose-headers':'content-range'};
  if(req.method()==='OPTIONS')return route.fulfill({status:204,headers});
  const send=json=>route.fulfill({json,headers});
  if(p.includes('/auth/')){
    if(op==='token'||op==='verify')return send(session);
    if(op==='user')return send(user);
    if(op==='logout')return route.fulfill({status:204,headers});
    return send({});
  }
  const profiles=[person,{user_id:sid,full_name:'อาจารย์ สมมติ',active:true,email:'staff@example.invalid'}];
  let rows=[];
  if(op==='resident_user_roles')rows=[{user_id:uid,role,active:true}];
  if(op==='resident_profiles')rows=u.searchParams.has('user_id')?[person]:profiles;
  if(op==='resident_template_definitions')rows=[template];
  if(op==='resident_assessment_requests')rows=[{id:'c9e4753b-2ab8-4451-944a-074c52988780',resident_id:uid,evaluator_id:sid,staff_id:sid,template_id:sid,resident_template_definitions:template,status:'pending',submitted_at:'2026-12-03T03:18:00Z',procedure_or_activity:'ตัวอย่างสำหรับตรวจหน้าจอ'}];
  if(op==='list_registered_resident_staff'||op==='list_resident_counterpart_staff')rows=[{user_id:sid,full_name:'อาจารย์ สมมติ',accepting:true}];
  if(op==='list_resident_case_people')rows=profiles;
  if(op==='resident_admission_cases')rows=cases.map((d,i)=>({id:'a27bc892-995d-46c2-a552-779cc76d976'+i,case_code:'QA-'+(i+1),admit_date:'2026-12-02',age_years:30+i,sex:'male',diagnosis:d,management:'ตัวอย่างข้อมูลสำหรับตรวจหน้าจอ',operation:'',unit_name:'General',status:'active',treatment_type:'management',owner_id:uid,created_by:uid,created_at:now,deleted_at:null,resident_case_media:[]}));
  if(op==='list_resident_calendar_events')rows=[{id:sid,title:'ประชุมวิชาการตัวอย่าง',kind:'conference',status:'scheduled',starts_at:'2026-12-11T01:00:00Z',ends_at:'2026-12-11T02:00:00Z',location:'ห้องประชุมตัวอย่าง',description:'กำหนดการสำหรับตรวจภาพ',participant_count:2,version:1}];
  if(p.includes('/functions/'))return send({accounts:[],items:[],rows:[],total:0});
  if(/get_my_current_conference/.test(op))return send(null);
  if((req.headers().accept||'').includes('vnd.pgrst.object'))return send(rows[0]||null);
  return send(rows);
 };
}
async function seed(ctx,theme){
 await ctx.addInitScript(({theme,last})=>{if(!localStorage.getItem('rc:login:appearance:v2'))localStorage.setItem('rc:login:appearance:v2',JSON.stringify({v:1,last,remaining:[theme]}));},{theme,last:themes.find(t=>t!==theme)});
}
async function prep(page){
 page.setDefaultTimeout(8500);await page.clock.setFixedTime(new Date(now));
 page.on('pageerror',e=>{errors.push(String(e));console.log('PAGE ERROR',String(e).slice(0,240))});
}
async function settle(page){await page.evaluate(async()=>{await document.fonts.ready;await new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(ok)));});await page.waitForTimeout(75);}
async function login(page,role){
 await page.locator('.lg-screen form').waitFor();await page.getByRole('button',{name:{resident:'Resident',staff:'Staff',admin:'Admin'}[role],exact:true}).click();
 await page.getByLabel('อีเมล',{exact:true}).fill(role+'@example.invalid');await page.getByLabel('รหัสผ่าน',{exact:true}).fill('LocalFixture123!');
 await page.getByRole('button',{name:'เข้าสู่ระบบ',exact:true}).click();
 try {await page.locator('.corner-home').waitFor();}catch(e){console.log('Login UI:',(await page.locator('body').innerText()).slice(-680));throw e}
}

const colors={"horizon":["#143F34","#FAF0DA","#E1E9C6","#C9AEDD"],"index":["#E8ECD9","#304734","#526944","#79578D"],"aperture":["#17354B","#F1F5E9","#9AD2D0","#CDADE0"],"suture":["#E7EEED","#2D3D42","#50666A","#815B89"],"fold":["#503B5D","#FFF2E5","#EEDCF3","#C9A4D6"]};

async function mark(loc,theme) {
  await loc.waitFor();await loc.evaluate(im=>im.decode());
  const expected=revised&&theme!=='horizon'?'/rc-relay-v1-'+theme+'.svg':'/rc-relay-v1.svg';
  assert.equal(await loc.evaluate(im=>new URL(im.currentSrc).pathname),expected);
  const [bg,...inks]=colors[revised?theme:'horizon'];
  const px=PNG.sync.read(await loc.screenshot({animations:'disabled'}));
  const sample=(x,y)=>[...px.data.slice((y*px.width+x)*4,(y*px.width+x)*4+3)].map(v=>v.toString(16).padStart(2,'0')).join('').toUpperCase();
  const tile=sample(Math.floor(px.width*.5),Math.floor(px.height*.15));
  assert.equal('#'+tile,bg);
  const counts=Object.fromEntries(inks.map(hex=>[hex,0]));
  for(let i=0;i<px.data.length;i+=4){const hex='#'+[...px.data.slice(i,i+3)].map(x=>x.toString(16).padStart(2,'0')).join('').toUpperCase(); if(hex in counts)counts[hex]++;}
  assert.ok(Object.values(counts).every(n=>n>0),'missing brand ink '+JSON.stringify(counts));
  return {path:expected,tile:'#'+tile,inkPixels:counts,size:await loc.evaluate(im=>Math.round(im.getBoundingClientRect().width))};
}
async function snapshot(page,key,clip=null) {
  const opt={path:path.join(root,key+'.png'),animations:'disabled'};if(clip)opt.clip=clip;
  await settle(page);await page.screenshot(opt);
}
async function dateMeasure(page,stress){
 return page.evaluate(({stress,revised})=>{
  const holder=document.querySelector('.corner-welcome-copy > p:first-child');
  const node=holder.querySelector('time')||holder,firstText=node.textContent;
  const box=holder.getBoundingClientRect();
  function lines(){const range=document.createRange();range.selectNodeContents(node);const rects=[...range.getClientRects()].filter(r=>r.width>.2&&r.height>0);return new Set(rects.map(r=>Math.round(r.top))).size;}
  const actual=lines(),over=()=>holder.scrollWidth>holder.clientWidth+1 || node.getBoundingClientRect().right>box.right+1;
  const full=node.getAttribute('aria-label'),day=node.getAttribute('datetime'),overflow=over();
  let days=0,maxLines=0,spills=0,example='';
  if(stress){
   const fmt=new Intl.DateTimeFormat('th-TH',revised?{weekday:'long',day:'numeric',month:'short',year:'numeric',timeZone:'Asia/Bangkok'}:{dateStyle:'full',timeZone:'Asia/Bangkok'});
   for(let i=0;i<365;i++){
    const text=fmt.format(new Date(Date.UTC(2026,0,1+i,5)));node.textContent=(revised?'':'SURGERY WORKSPACE · ')+text;
    const n=lines();if(n>maxLines){maxLines=n;example=node.textContent;}if(over())spills++;days++;
   }node.textContent=firstText;
  }
  return {actual,overflow,day,full,text:firstText,width:Math.round(box.width),fontSize:parseFloat(getComputedStyle(holder).fontSize),days,maxLines,spills,example,bodyOverflow:Math.max(0,document.documentElement.scrollWidth-innerWidth)};
 },{stress,revised});
}
async function inspect() {
 const browser=await (engine==='webkit'?webkit.launch({headless:true}):chromium.launch({headless:true,executablePath:process.env.RC04_CHROME,args:['--no-sandbox','--disable-dev-shm-usage']}));
 try{
  for(const theme of themes)for(const layout of ['phone','desktop']){
   const mobile=layout==='phone', w=mobile?393:1440,h=mobile?852:900;
   const ctx=await browser.newContext({viewport:{width:w,height:h},deviceScaleFactor:mobile?2:1,isMobile:mobile,hasTouch:mobile,locale:'th-TH',timezoneId:'Asia/Bangkok',reducedMotion:'reduce',serviceWorkers:'block'});
   await ctx.route('**/*',fixture('resident'));await seed(ctx,theme);const p=await ctx.newPage();await prep(p);await p.goto(base);
   await p.locator('[data-login-theme="'+theme+'"]').waitFor();const loginMark=await mark(p.locator('.lg-identity-mark'),theme);
   if(mobile && (engine==='chromium'||(theme==='fold'&&revised)))await snapshot(p,theme+'-login-393',{x:0,y:0,width:w,height:305});
   await login(p,'resident');await p.locator('[data-home-theme="'+theme+'"]').waitFor();
   const shellMark=await mark(p.locator(mobile?'.app-topbar .corner-mobile-logo':'.app-sidebar-brand .corner-home-logo img'),theme);
   const hero=await p.locator('.corner-welcome').boundingBox();
   if(engine==='chromium'||(theme==='fold'&&revised)){
    if(mobile){await snapshot(p,theme+'-home-393',{x:0,y:0,width:w,height:Math.min(h,Math.ceil(hero.y+hero.height+12))});}
    else if(theme==='fold'||theme==='index')await snapshot(p,theme+'-home-1440',{x:0,y:0,width:w,height:Math.min(h,Math.ceil(hero.y+hero.height+90))});
   }
   if(mobile){
    await p.getByRole('button',{name:'เปิดเมนู',exact:true}).click();
    const drawer=p.locator('.app-sidebar.open .corner-home-logo');const dr=await mark(drawer.locator('img'),theme);
    if(revised&&engine==='chromium')await drawer.screenshot({path:path.join(root,theme+'-drawer.png'),animations:'disabled'});
    await drawer.click();await p.locator('.app-workspace:not([inert]) .corner-home').waitFor();assert.equal(dr.path,shellMark.path);
   }
   proof.push({theme,layout,loginMark,shellMark});
   for(const size of mobile?[320,375,393,430,768]:[1024,1440]){
     const height=size===320?568:mobile?852:900;
     await p.setViewportSize({width:size,height});await settle(p);
     let d=await dateMeasure(p,size===320);
     assert.equal(d.bodyOverflow,0);if(revised){assert.equal(d.actual,1);assert.equal(d.overflow,false);assert.equal(d.day,'2026-12-06');assert.ok(d.full.includes('ธันวาคม'));if(size===320){assert.equal(d.days,365);assert.equal(d.maxLines,1);assert.equal(d.spills,0);}}
     metrics.push({theme,size,layout,...d});
     if(size===320&&theme==='fold'&&engine==='chromium'){const bounds=await p.locator('.corner-welcome').boundingBox();await snapshot(p,'fold-home-320',{x:0,y:0,width:size,height:Math.ceil(bounds.y+bounds.height+10)});}
   }
   if(mobile){
    await p.setViewportSize({width:w,height:h});await p.goto(base+'/confirm-password#token_hash=invalid&type=invite');await p.getByRole('button',{name:'ขอลิงก์ใหม่',exact:true}).waitFor();
    const rec=await mark(p.locator('.lg-identity-mark'),theme);assert.equal(rec.path,loginMark.path);
   }
   await ctx.close();console.log(stage,engine,theme,layout,'ok');
  }
  assert.equal(errors.length,0,JSON.stringify(errors));
 }finally{await browser.close();fs.writeFileSync(path.join(root,'checks.json'),JSON.stringify({stage,engine,metrics,proof,errors},null,2));}
}
inspect().catch(e=>{console.error(e);process.exitCode=1;});
