'use strict';
const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const dir=process.env.EVIDENCE_DIR, themes=['horizon','index','aperture','suture','fold'];
const stage=process.argv[2], base='http://127.0.0.1:'+process.argv[3], revised=stage==='after';
const root=path.join(dir,stage);fs.mkdirSync(root,{recursive:true});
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
const flags={headless:true,executablePath:process.env.RC04_CHROME||'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']};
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
async function shot(page,name){
 await settle(page);const file=path.join(root,name+'.png');fs.mkdirSync(path.dirname(file),{recursive:true});await page.screenshot({path:file,animations:'disabled',timeout:10000});
}
async function measure(page){return page.evaluate(()=>{
 const main=document.querySelector('.app-workspace main'),heading=main.querySelector(':scope > .page-heading'),source=heading?.querySelector('p')||heading?.querySelector('h1');
 const panel=heading?.nextElementSibling;
 let gap=source&&panel?Math.round(panel.getBoundingClientRect().top-source.getBoundingClientRect().bottom):null;
 let variant=source?'shared':'custom';
 if(!source){const h=main.querySelector('.ms-page-heading,.admission-title'),next=h?.nextElementSibling;if(h&&next)gap=Math.round(next.getBoundingClientRect().top-h.getBoundingClientRect().bottom);}
 return {gap,variant,overflow:Math.max(0,document.documentElement.scrollWidth-innerWidth),first:(main.innerText||'').trim().slice(0,46)};
});}

async function go(page,pattern){
 if(await page.locator('.app-menu-button').isVisible())await page.getByRole('button',{name:'เปิดเมนู',exact:true}).click();
 await page.locator('.app-nav button').filter({hasText:pattern}).first().click();
 await page.locator('.app-workspace:not([inert]) main').waitFor();await settle(page);
}
async function captureSix(){
 const browser=await chromium.launch(flags);
 try{
 for(const [role,w,h] of [['resident',393,852],['resident',320,568],['admin',1440,900],['staff',1440,900]]){
  const ctx=await browser.newContext({viewport:{width:w,height:h},locale:'th-TH',timezoneId:'Asia/Bangkok',reducedMotion:'reduce',hasTouch:w<600,isMobile:w<600,acceptDownloads:true,serviceWorkers:'block'});
  await ctx.route('**/*',fixture(role));await seed(ctx,'fold');const p=await ctx.newPage();await prep(p);await p.goto(base);await login(p,role);
  if(role==='resident'){
   await go(p,/QR ของฉัน/);await p.locator('.qr-code-panel svg').waitFor();await shot(p,'qr-'+w);
   const img=require('pngjs').PNG.sync.read(fs.readFileSync(path.join(root,'qr-'+w+'.png'))),decoded=require('jsqr')(new Uint8ClampedArray(img.data),img.width,img.height);
   if(stage==='current')assert.ok(decoded,'QR from viewport '+w);
   proof.push({screen:'qr-'+w,decoded:!!decoded});
   if(w===393){
    await go(p,/My space/i);await p.getByRole('button',{name:/ดูคำขอที่ส่งและแก้ไข/}).click();await shot(p,'myspace');
    const edit=p.getByRole('button',{name:/แก้ไข/}).first();let y=null;if(await edit.count())y=Math.round((await edit.boundingBox()).y);
    await go(p,/ผลการสอบ/);await shot(p,'exams');const controls=(await p.locator('main').innerText()).split('\n').filter(t=>/X-ray|นำเข้า Excel/.test(t)).slice(0,4);proof.push({screen:'myspace',editY:y},{screen:'exams',controls});
    await p.goto(base+'/confirm-password#token_hash=invalid&type=invite');await p.getByRole('button',{name:/ขอลิงก์ใหม่|กลับไปหน้าเข้าสู่ระบบ|กลับหน้าเข้าสู่ระบบ/}).first().waitFor();await shot(p,'badlink');
   }
  }else if(role==='admin'){
   await go(p,/ปฏิทินกิจกรรม/);await p.locator('[data-calendar-day="2026-12-11"]').click();await shot(p,'calday');
   const y=Math.round((await p.locator('.calendar-day-details > h3').boundingBox()).y);proof.push({screen:'calendar',detailY:y});
   await go(p,/Export ข้อมูล/);const b=p.getByRole('button',{name:'ดาวน์โหลด PDF',exact:true});await b.waitFor();await b.screenshot({path:path.join(root,'pdf-button.png')});proof.push({screen:'export',contrast:await contrast(b)});
   await go(p,/ผลการประเมิน/);await shot(p,'history');proof.push({screen:'history',heading:await p.locator('main h1').innerText()});
  }else {
   await go(p,/สแกน QR/);const b=p.getByRole('button',{name:'เปิดกล้องสแกน QR',exact:true});await b.waitFor();await b.screenshot({path:path.join(root,'scan-button.png')});proof.push({screen:'scan',contrast:await contrast(b)});
  }
  await ctx.close();
 }
 }finally{await browser.close();fs.writeFileSync(path.join(root,'checks.json'),JSON.stringify(proof,null,2));console.log('SIX',JSON.stringify(proof));}
}
async function contrast(loc){return loc.evaluate(el=>{const style=getComputedStyle(el);function lum(c){let [r,g,b]=c.match(/\d+(\.\d+)?/g).map(Number).slice(0,3).map(v=>{let s=v/255;return s<=0.04045?s/12.92:((s+.055)/1.055)**2.4;});return .2126*r+.7152*g+.0722*b;}const a=lum(style.color),b=lum(style.backgroundColor);return Math.round((Math.max(a,b)+.05)/(Math.min(a,b)+.05)*100)/100;});}
captureSix().catch(e=>{console.error(e);process.exitCode=1});
