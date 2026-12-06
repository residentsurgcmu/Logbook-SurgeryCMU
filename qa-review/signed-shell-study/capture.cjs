'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const themes=['horizon','index','aperture','suture','fold'];
const base='http://127.0.0.1:5180', dir=process.env.EVIDENCE_DIR;
const errors=[], measurements=[];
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
  if(op==='get_my_epa_progress')rows=['EPA-1','EPA-2','EPA-3','EPA-4','EPA-5','EPA-6','EPA-7-L1-L2','EPA-7-L3','EPA-8'].map((template_code,i)=>({template_code,met:i===1,attempts_used:i<2?1:0,attempts_cap:4,attempts_this_year:i<2?1:0,latest_below:[]}));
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


async function capture(page, name){
  await page.mouse.move(0,0);
  await settle(page);
  await page.evaluate(()=>Promise.all([...document.images].filter(im=>im.getBoundingClientRect().width>0).map(im=>im.decode().catch(()=>{}))));
  await page.screenshot({path:path.join(dir,name+'.png'),animations:'disabled'});
}
async function read(page,kind,mode,theme,layout){
 const result=await page.evaluate(({kind})=>{
  const el=s=>document.querySelector(s);
  const b=s=>{const r=el(s)?.getBoundingClientRect();return r ? [r.x,r.y,r.width,r.height].map(Math.round):null;};
  const col=(s,prop='backgroundColor')=>el(s)?getComputedStyle(el(s))[prop]:null;
  const pict=el('.app-topbar .corner-mobile-logo') || el('.corner-home-logo img');
  return {brand:pict.getAttribute('src'), innerTheme:el('.corner-shell').dataset.workspaceTheme,heading:el('main h1')?.innerText,
    background:col('.corner-shell'),nav:col('.app-sidebar'),topbar:col('.app-topbar'),active:col('.app-nav button.active'),
    primary:col('.corner-welcome button')||col('.ms-page-heading .primary-button'),scan:col('.bottom-nav-primary .bottom-nav-icon'),
    hero:b('.corner-welcome'),headingControl:b(kind.startsWith('space')?'.ms-heading-actions':'.corner-welcome button'),
    tab:b('.ms-tabs'),scope:el('.corner-welcome time')?.innerText||null,
    status:[...document.querySelectorAll('.ms-status')].slice(0,15).map(n=>({text:n.textContent,color:getComputedStyle(n).color,background:getComputedStyle(n).backgroundColor})),
    overflow:Math.max(0,document.documentElement.scrollWidth-innerWidth)};
 },{kind});measurements.push({kind,mode,theme,layout,...result});
 assert.equal(result.innerTheme,mode==='B'?'horizon':theme);
 assert.equal(result.brand,mode==='B'||theme==='horizon'?'/rc-relay-v1.svg':'/rc-relay-v1-'+theme+'.svg');
 return result;
}
async function main(){
 fs.mkdirSync(dir,{recursive:true});
 const browser=await chromium.launch({headless:true,executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  for(const mode of ['B','A'])for(const theme of themes)for(const layout of ['mobile','desktop']){
   const mobile=layout==='mobile',w=mobile?393:1440,h=mobile?852:900;
   const ctx=await browser.newContext({viewport:{width:w,height:h},deviceScaleFactor:mobile?2:1,isMobile:mobile,hasTouch:mobile,locale:'th-TH',timezoneId:'Asia/Bangkok',reducedMotion:'reduce',serviceWorkers:'block'});
   try{
    await ctx.route('**/*',fixture('resident'));
    await seed(ctx,theme);
    await ctx.addInitScript(fixed=>{window.__rcShellStudyFixed=fixed;},mode==='B');
    const p=await ctx.newPage();await prep(p);await p.goto(base);
    await p.locator('[data-login-theme="'+theme+'"]').waitFor();
    const loginMark=await p.locator('.lg-identity-mark').getAttribute('src');
    assert.equal(loginMark,theme==='horizon'?'/rc-relay-v1.svg':'/rc-relay-v1-'+theme+'.svg');
    if(mode==='A' && mobile)await capture(p,'entry-'+theme);
    await login(p,'resident');
    if(mode==='A')await p.addStyleTag({path:path.join(__dirname,'study.css')});
    const paintedCanvas = mode==='B'?'rgb(243, 246, 247)':({horizon:'rgb(242, 245, 238)',index:'rgb(242, 241, 231)',aperture:'rgb(20, 38, 48)',suture:'rgb(238, 242, 242)',fold:'rgb(242, 237, 244)'})[theme];
    await p.waitForFunction(expected=>getComputedStyle(document.querySelector('.corner-shell')).backgroundColor===expected,paintedCanvas);
    await settle(p);
    const r=await read(p,'home',mode,theme,layout);assert.match(r.scope,/6 ธ.ค. 2569/);
    const label=mode+'-'+(mode==='B'?'fixed':theme)+'-'+layout;
    const save=mode==='A'||theme==='fold';
    if(save)await capture(p,label+'-home');
    if(save && mobile){
      await p.getByRole('button',{name:'เปิดเมนู',exact:true}).click();
      await p.locator('.app-sidebar.open').waitFor();await capture(p,label+'-menu');
      await p.getByRole('button',{name:'ปิดเมนู',exact:true}).click();
    }
    if(save){
      await p.getByRole('button',{name:'เปิด My Space',exact:true}).click();
      await p.locator('.ms-tabs').waitFor();await settle(p);
      await read(p,'space',mode,theme,layout);await capture(p,label+'-space');
      await p.getByRole('tab',{name:'EPA / PBA',exact:true}).click();
      await p.locator('.ms-filters').waitFor();await settle(p);
      const assessment=await read(p,'space-assessment',mode,theme,layout);await capture(p,label+'-assessment');
      if(mobile)for(const state of ['waiting','reached']){
        const badge=p.locator('.ms-status-'+state).first();await badge.waitFor({state:'visible'});
        await badge.screenshot({path:path.join(dir,label+'-status-'+state+'.png'),animations:'disabled'});
      }
    }
    console.log(mode,theme,layout,'captured');
   }finally{await ctx.close();}
  }
  assert.equal(errors.length,0,errors.join('\n'));
 }finally{fs.writeFileSync(path.join(dir,'measurements.json'),JSON.stringify({viewports:{mobile:[393,852],desktop:[1440,900]},measurements,errors},null,2));await browser.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1});
