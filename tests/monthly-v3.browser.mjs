import {setup} from './monthly-v3-db.mjs';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const origin='http://127.0.0.1:5178';
const browser=await chromium.launch({executablePath:process.env.RC04_CHROME,args:['--no-sandbox']});
try{
 for(const width of [390,320,1440]){
 const {db,scalar,login,officeRPC,log,office,a}=await setup();
 const page=await browser.newPage({viewport:{width,height:844},reducedMotion:'reduce'});
 page.setDefaultTimeout(8500);
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',async route=>{
  const req=route.request(),url=new URL(req.url());
  if(url.origin===origin)return route.continue();
  const key=url.pathname.split('/').pop(),p=req.postDataJSON()||{};
  try{
   let result;
   switch(key){
    case 'rc_monthly_opening': result=await officeRPC(p.p_batch,p.p_month); result.canRead=true; result.people=result.people.map(t=>({...t,account:'ready',report:{at:'2027-01-02T00:00Z',found:0}}));break;
    case 'rc_monthly_workspace': result=await scalar('select rc_monthly_workspace()');break;
    case 'rcst_open_logbook':result=await log(p.p_round,p.p_revision);break;
    case 'rc_my_signature_template':result=null;break;
    case 'rc_monthly_record':result=await scalar('select rc_monthly_record($1,$2,$3)',[p.p_round,p.p_action,JSON.stringify(p.p_data)]);break;
    default:result=[];
   }
   await route.fulfill({body:JSON.stringify(result),contentType:'application/json'});
  }catch(e){errors.push(e.message);await route.fulfill({status:400,json:{message:e.message}})}
 });
 const view=async(role,id)=>{
  await login(id);await page.goto(origin+'/tests/monthly-v3.html?demo&role='+role+'&id='+id);
  if(role==='admin'){
   const input=page.locator('input[type=month]');
   await page.locator('.mv-hero').waitFor();
   if(await input.inputValue()!=='2026-12')await input.fill('2026-12');
   await page.locator('.mv-hero').waitFor();
  }
 };
 const click=text=>page.getByText(text).filter({visible:true}).first().click();
 const snap=async name=>{
  const over=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
  assert.ok(over<=1,name+' overflow '+over);
  if(process.env.RC_SHOTS)await page.screenshot({path:process.env.RC_SHOTS+'/'+width+name+'.png'});
 };
 try{
 await view('admin',office);
 await page.locator('textarea').fill("แพทย์\tDec '26\tJan '27\nต้น\tUGI\tFree\nดาว\tOther\tVas");
 await click('จัดกลุ่มตามเดือน');await page.getByText('ตรวจทีม').waitFor();await snap('fern');
 await click('ตรวจทีม');await page.locator('select').last().selectOption({index:1});await click('ยืนยันทีมสำหรับ');
 await click('ตรวจทานก่อนเปิด 1');await page.locator('input[type=checkbox]').check();await click('เปิดพร้อมกัน');
 await page.getByText('เปิดแล้ว 1 คน',{exact:false}).first().waitFor();
 await page.getByRole('button',{name:/จัดเอง/}).click();await page.getByRole('button',{name:'เลือกทีม',exact:true}).click();await page.locator('input[maxlength]').fill('Other');
 await page.locator('input[type=checkbox]').first().check();await page.locator('select').last().selectOption({index:1});
 await click('ยืนยันทีมสำหรับ');await click('ตรวจทานก่อนเปิด 1');await page.locator('input[type=checkbox]').check();await click('เปิดพร้อมกัน');
 await page.locator('.mv-office details').nth(1).waitFor();
 await view('staff',a);
 const round=page.locator('article').filter({hasText:'นพ.ต้น'});
 await round.getByText('เริ่มประเมิน').click();
 for(const n of [8,4,6,2]){
  const q=page.locator('.msheet-row:visible');assert.equal(await q.count(),n);
  for(let i=0;i<n;i++)await q.nth(i).locator('label').nth(3).click();
  await page.locator('.msheet-next button:visible').click();
 }
 await snap('sheet');await click('ดู Logbook');await click('Laparoscopic');await snap('log');
 if(width>850)await page.locator('.mv-score .msheet-doc').first().locator('label').last().click();
 await click('กลับไปประเมินหมวด');
 if(width>850)assert.equal(await page.locator('.msheet-doc input:checked').count(),1);
 for(const q of await page.locator('.msheet-doc:visible').all())await q.locator('label').last().click();
 await page.locator('.msheet-next button:visible').click();
 await page.locator('input[type=number]').fill('0');await click('ไม่พบพฤติกรรม');
 await page.locator('.msheet-submit').click();await click('เซ็นชื่อยืนยันใบของฉัน');
 const pad=await page.locator('.monthly-ink-pad').boundingBox();
 await page.mouse.move(pad.x+16,pad.y+12);await page.mouse.down();
 await page.mouse.move(pad.x+100,pad.y+38,{steps:9});await page.mouse.up();
 await click('ยืนยันเซ็นชื่อใบนี้');
 await round.getByText('ดูและแก้ไขใบที่เซ็นชื่อ').waitFor();
 await view('admin',office);await page.locator('.mv-hero nav button').last().click();await page.getByText(/เซ็นชื่อแล้ว 1\/2/).waitFor();await snap('track');
 assert.deepEqual(errors,[]);console.log('PASS Fern → Staff → RCST → signature → Fern',width);
 }catch(e){console.log(errors,(await page.locator('body').innerText()).slice(-700));throw e}
 finally{await page.close();await db.close()}
 }
}finally{await browser.close()}
