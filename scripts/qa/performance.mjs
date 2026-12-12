// Measure the actual optimized application with an isolated, deterministic backend.
// Count browser API calls, not SQL statements. No real session, network or user data.
import {build, preview} from 'vite';
import {chromium} from 'playwright';
import {mkdtemp, mkdir, readFile, writeFile, rm} from 'node:fs/promises';
import {gzipSync} from 'node:zlib';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';

process.chdir(fileURLToPath(new URL('../../', import.meta.url)));
const host = 'fixture.supabase.co';
const dir = await mkdtemp(join(tmpdir(), 'rc-perf-'));
const output = 'qa-results/perf';
const budgets = {login:0, resident:16, staff:14, admin:19};
const maxCompressed = 440 * 1024;
const report = [];
const violations = [];
const config = {
  envDir:false, configFile:false, logLevel:'error',
  build:{outDir:dir, emptyOutDir:true},
  preview:{host:'127.0.0.1',port:0,open:false},
  define:Object.fromEntries(Object.entries({
    VITE_SUPABASE_URL:'https://'+host,
    VITE_SUPABASE_PUBLISHABLE_KEY:'fixture-key',
    VITE_ALLOWED_STAGING_PROJECT_REF:'fixture',
    VITE_RC_SUPPORT_MAILBOX:'true',
    VITE_RC_MONTHLY_PUSH_PUBLIC_KEY:'B'+'A'.repeat(86),
  }).map(([k,v])=>['import.meta.env.'+k,JSON.stringify(v)])),
};
let server, browser, origin;
async function measure(role, width, trial) {
  const mobile = width < 900;
  const ctx = await browser.newContext({serviceWorkers:'block', viewport:{width,height:mobile?844:900},
    timezoneId:'Asia/Bangkok', locale:'th-TH', reducedMotion:'reduce'});
  const user={id:'00000000-0000-4000-8000-000000000123',email:'fixture@example.invalid',aud:'authenticated',user_metadata:{}};
  const profile={user_id:user.id,active:true,full_name:'ทดสอบ ระบบ',email:user.email,pgy:role==='resident'?2:null};
  const counters={}, errors=[], assets=new Set();
  if (role!=='login') {
    const exp=Math.floor(Date.now()/1000)+3600;
    const encoded = obj=>Buffer.from(JSON.stringify(obj)).toString('base64url');
    const access_token=[encoded({alg:'HS256',typ:'JWT'}),encoded({sub:user.id,role:'authenticated',exp,session_id:user.id}),'fixture'].join('.');
    await ctx.addInitScript(session=>localStorage.setItem('sb-fixture-auth-token',JSON.stringify(session)),
      {user,access_token,refresh_token:'example',token_type:'bearer',expires_in:3600,expires_at:exp});
  }
  await ctx.route('**/*',async route=>{
    const req=route.request(), url=new URL(req.url());
    if (url.origin===origin) {
      if (/^\/assets\/[\w.-]+\.(js|css)$/.test(url.pathname)) assets.add(url.pathname);
      return route.continue();
    }
    if (url.hostname!==host) return route.abort();
    const name=url.pathname.split('/').at(-1);
    counters[name]=(counters[name] || 0)+1;
    const mock={
      user,
      resident_user_roles:[{role,active:true}],
      resident_profiles:[profile],
      rc_mailbox:{support:role==='admin'},
      resident_record_password_activation:true,
    };
    return route.fulfill({json:mock[name] ?? []});
  });
  try {
    const page=await ctx.newPage();
    page.on('pageerror',e=>errors.push(e.message));
    page.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+new URL(r.url()).pathname);});
    page.setDefaultTimeout(12000);
    await page.goto(origin,{waitUntil:'domcontentloaded'});
    await page.locator(role==='login'?'input[type=password]':'.app-topbar').first().waitFor();
    const visible=await page.evaluate(async()=>{
      await document.fonts.ready;
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      return Math.round(performance.now());
    });
    await page.waitForLoadState('networkidle');
    assert.deepEqual(errors,[]);
    if(role!=='login'){
      for (const key of ['user','resident_user_roles','resident_template_definitions','list_resident_exam_records']) {
        assert.equal(counters[key],1,'single startup call to '+key);
      }
      assert.ok((await page.locator('.app-topbar').innerText()).includes('ทดสอบ'));
    }
    const fits=await page.evaluate(()=>{
      const visible=el=>el.getBoundingClientRect().width>0;
      const buttons=[...document.querySelectorAll('.bottom-nav button')].filter(visible);
      const header=document.querySelector('.app-topbar');
      const inside=el=>el.getBoundingClientRect().right<=innerWidth+1 && el.getBoundingClientRect().left>=-1;
      return document.documentElement.scrollWidth<=innerWidth+1 &&
        (!header || inside(header)) && buttons.every((el,i)=>inside(el) &&
        (!i || buttons[i-1].getBoundingClientRect().right<=el.getBoundingClientRect().left+1));
    });
    assert.ok(fits,role+' overflows at '+width);
    if(trial===0) await page.screenshot({path:output+'/'+role+'-'+width+'.png'});
    let gzip=0;
    for (const path of assets) gzip+=gzipSync(await readFile(join(dir,path))).length;
    assert.ok(gzip>0,'missing build resources');
    const requests=Object.values(counters).reduce((a,b)=>a+b,0);
    const record={role,width,trial,visibleMs:visible,jsCssGzipBytes:gzip,requests,counters};
    report.push(record);
    console.log(role,width,trial,visible+'ms',gzip+'B',requests+' API calls');
    if (requests>budgets[role] || gzip>maxCompressed) violations.push(record);
  } finally {await ctx.close();}
}
try {
  await mkdir(output,{recursive:true});
  await build(config);
  server=await preview(config);
  origin='http://127.0.0.1:'+server.httpServer.address().port;
  browser=await chromium.launch({headless:true,executablePath:process.env.RC04_CHROME});
  for(const width of [390,1440]) for(const role of Object.keys(budgets)) {
    for(let i=0;i<3;i++) await measure(role,width,i);
  }
  await writeFile(output+'/metrics.json',JSON.stringify({budgets,maxCompressed,report},null,2)+'\n');
  assert.equal(violations.length,0,'Review API/asset budgets in '+output+'/metrics.json');
}finally{
  await browser?.close();
  await server?.close();
  await rm(dir,{force:true,recursive:true});
}
