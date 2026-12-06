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
async function capture(){
 const browser=await chromium.launch(flags);
 try{
 for(const [kind,w,h] of [['desktop',1440,900],['mobile',393,852]]){
  for(const theme of themes){
   const role='resident',context=await browser.newContext({viewport:{width:w,height:h},reducedMotion:'reduce',locale:'th-TH',timezoneId:'Asia/Bangkok',isMobile:kind==='mobile',hasTouch:kind==='mobile',deviceScaleFactor:1,serviceWorkers:'block'});
   await context.route('**/*',fixture(role));await seed(context,theme);
   const page=await context.newPage();await prep(page);
   await page.goto(base);await page.locator('[data-login-theme="'+theme+'"]').waitFor();
   const snap=(tag,p=page)=>shot(p,kind+'-'+theme+'-'+tag);
   await snap('login'); await page.getByRole('button',{name:'ลืมรหัสผ่าน?',exact:true}).click();
   await snap('email');if(revised)assert.equal(await page.locator('.lg-screen').getAttribute('data-login-theme'),theme);
   await page.getByRole('button',{name:'กลับไปเข้าสู่ระบบ',exact:true}).click();
   await login(page,role);await snap('home');
   if(revised)assert.equal(await page.locator('[data-home-theme]').getAttribute('data-home-theme'),theme);
   if(theme==='fold'){await page.reload();await page.locator('.corner-home').waitFor();if(revised)assert.equal(await page.locator('.corner-home').getAttribute('data-home-theme'),theme);}
   const link=await context.newPage();await prep(link);
   await link.goto(base+'/confirm-password#token_hash=invalid&type=invite');await link.getByRole('button',{name:'ขอลิงก์ใหม่',exact:true}).waitFor();await snap('invalid',link);
   if(revised)assert.equal(await link.locator('.lg-screen').getAttribute('data-login-theme'),theme);
   await link.getByRole('button',{name:'ขอลิงก์ใหม่',exact:true}).click();await link.getByRole('button',{name:'ส่งลิงก์ตั้งรหัสผ่านใหม่',exact:true}).waitFor();
   if(revised)assert.equal(await link.locator('.lg-screen').getAttribute('data-login-theme'),theme);
   const type=themes.indexOf(theme)%2?'invite':'recovery';
   await link.goto(base+'/confirm-password#token_hash='+'a'.repeat(64)+'&type='+type);
   await link.getByRole('button',{name:'ยืนยันและตั้งรหัสผ่าน',exact:true}).waitFor();await snap('confirm',link);
   await link.getByRole('button',{name:'ยืนยันและตั้งรหัสผ่าน',exact:true}).click();
   await link.getByLabel('ยืนยันรหัสผ่าน',{exact:true}).waitFor();await snap('password',link);
   if(revised)assert.equal(await link.locator('.lg-screen').getAttribute('data-login-theme'),theme);
   proof.push({kind,theme,type,login:true,home:true,password:true});await context.close();
   console.log(stage,kind,theme,'captured');
  }
 }
 for(const [label,w,h,roles] of [['desktop',1440,900,['resident','staff','admin']],['mobile',393,852,['resident','staff','admin']],['laptop',1366,768,['resident']],['narrow',320,568,['resident']]]){
  for(const role of roles){
   const mo=w<=900,ctx=await browser.newContext({viewport:{width:w,height:h},locale:'th-TH',timezoneId:'Asia/Bangkok',reducedMotion:'reduce',isMobile:mo,hasTouch:mo,serviceWorkers:'block'});
   await ctx.route('**/*',fixture(role));await seed(ctx,'fold');
   const page=await ctx.newPage();await prep(page);await page.goto(base);await page.locator('.lg-screen').waitFor();await login(page,role);
   const nav=page.locator('.app-nav button'),items=await nav.locator('.app-nav-label').allTextContents();
   for(let i=0;i<items.length;i++){
    const title=items[i],slug=String(i+1).padStart(2,'0'),key=label+'-'+role+'-'+slug;
    if(mo)await page.getByRole('button',{name:'เปิดเมนู',exact:true}).click();
    await nav.nth(i).click();await page.locator('.app-workspace:not([inert]) main').waitFor();await settle(page);
    await page.evaluate(()=>window.scrollTo(0,0));
    const m=await measure(page);metrics.push({label,role,slug,key,title,...m});
    if(label==='desktop'||label==='mobile')await shot(page,'pages/'+key);
    if(role==='admin'&&title.includes('ปฏิทิน')&&(label==='desktop'||label==='mobile')){
      const add=page.getByRole('button',{name:'เพิ่มกำหนดการ',exact:true});
      if(await add.count()){await add.click();await page.locator('.calendar-editor').waitFor();await page.evaluate(()=>window.scrollTo(0,0));await shot(page,label+'-editor');
        const inset=await page.locator('.calendar-editor h3').evaluate(el=>Math.round(el.getBoundingClientRect().left-el.closest('.calendar-page').getBoundingClientRect().left));metrics.push({label,role,title:'Calendar editor',inset});}
    }
   }
   console.log(stage,label,role,'pages:',items.length);await ctx.close();
  }
 }
 } finally {await browser.close();fs.writeFileSync(path.join(root,'metrics.json'),JSON.stringify({metrics,proof,errors},null,2));}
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
async function shot(page,name){
 await settle(page);const file=path.join(root,name+'.png');fs.mkdirSync(path.dirname(file),{recursive:true});await page.screenshot({path:file,animations:'disabled',timeout:10000});
}
async function measure(page){return page.evaluate(()=>{
 const main=document.querySelector('.app-workspace main');
 function visible(el){
   if(!el)return false;
   const rect=el.getBoundingClientRect(),css=getComputedStyle(el);
   return rect.width>1 && rect.height>1 && css.visibility!=='hidden' && css.display!=='none' && css.clipPath!=='inset(50%)';
 }
 function nextVisible(el){let next=el?.nextElementSibling;while(next&&!visible(next))next=next.nextElementSibling;return next;}
 const heading=main.querySelector(':scope > .page-heading');
 let from,to,variant,anchor;
 if(visible(heading)){
   const labels=[...heading.querySelectorAll('h1,p')].filter(visible);
   from=Math.max(...labels.map(e=>e.getBoundingClientRect().bottom));
   to=nextVisible(heading);variant='shared';anchor='page title/subtitle to first panel';
 }else if(heading && main.querySelector(':scope > .admin-workspace-nav')){
   from=document.querySelector('.app-topbar').getBoundingClientRect().bottom;
   to=main.querySelector(':scope > .admin-workspace-nav');variant='toolbar';anchor='mobile header to visible admin tabs';
 }else {
   const h=main.querySelector('.ms-page-heading,.admission-title');from=h?.getBoundingClientRect().bottom;to=nextVisible(h);variant='custom';anchor='local heading to next visible section';
 }
 const gap=Number.isFinite(from)&&visible(to)?Math.round(to.getBoundingClientRect().top-from):null;
 if(gap===null || gap<0)throw Error('Invalid visible gap for '+main.innerText.slice(0,30)+' '+gap);
 return {gap,variant,anchor,overflow:Math.max(0,document.documentElement.scrollWidth-innerWidth),first:(main.innerText||'').trim().slice(0,46)};
});}
capture().catch(e=>{console.error(e);process.exitCode=1});
