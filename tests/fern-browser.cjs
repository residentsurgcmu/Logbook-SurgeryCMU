const {chromium}=require('playwright'),assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.RC04_CHROME,args:['--no-sandbox','--disable-gpu']});
 try{
 for(const width of [390,1440,320,768]){
 const p=await browser.newPage({viewport:{width,height:900},isMobile:width<768,hasTouch:width<768});
 p.setDefaultTimeout(2600);
 const errors=[];
 p.on('pageerror',e=>{errors.push(e);console.log(e.message)});
 await p.route(/^https?:/,r=>{errors.push(r.request().url());r.abort()});
 await p.goto(new URL('../../RC-Fern-M01-M04.html'+(width===320?'#missing':''),require('url').pathToFileURL(__filename)).href);
 const btn=name=>p.getByRole('button',{name}).first(),click=name=>btn(name).click();
 const snap=async stage=>{
 await p.evaluate(()=>document.fonts.ready);
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),stage);
 if(width===390||width===1440)await p.screenshot({path:'../fern-'+width+'-'+stage+'.png',fullPage:true});
 };
 await p.getByText('มีรายงาน '+(width===320?36:37)+'/37 คน').waitFor();
 await snap('start');
 if(width===320){await p.getByText("ดูผู้ที่ขาดรายงาน",{exact:false}).click();assert.match(await p.locator(".fo-report details").innerText(),/แพทย์ตัวอย่าง 2/);}
 await click('ใส่ตาราง');await click('จัดกลุ่มตาม');
 await btn('26 แยกตามหน่วย').waitFor();await btn('11 จัดเอง').waitFor();
 assert.equal(await p.getByRole('button',{name:'ตรวจทีม'}).count(),8);
 await snap('units');
 await p.locator('.mv-box.mv-line').filter({hasText:'Trauma'}).getByRole('button').click();
 const boxes=p.locator('input[type=checkbox]');
 assert.equal(await p.locator('input:checked').count(),2);
 assert.equal(await p.locator('input:disabled[type=checkbox]').count(),5);
 assert.equal(await boxes.nth(2).isChecked(),false);
 await boxes.nth(2).check();await boxes.nth(2).uncheck();
 assert.ok(await btn('ยืนยันทีม').isDisabled());
 await p.locator('select').selectOption({index:1});await snap('team');await click('ยืนยันทีม');
 await click('ตรวจทานก่อนเปิด 5');await boxes.first().check();assert.ok(await btn('เปิดพร้อมกัน').isDisabled());
 await boxes.last().check();await snap('review');await click('เปิดพร้อมกัน 5');
 await p.getByText('เปิดแล้ว 5 คน',{exact:false}).waitFor();assert.equal(await p.locator('details').count(),5);
 await snap('track');await click('จัดเอง');await click('เลือกทีม');await p.locator('input[maxlength]').fill('ICU');await boxes.first().check();await p.locator('select').selectOption({index:1});await click('ยืนยันทีม');await click('ตรวจทานก่อนเปิด 1');await click('กลับไปแก้ไข');await click('แก้ไขทีม');await click('ล้างทีม');assert.equal(await btn('ตรวจทานก่อนเปิด').count(),0);
 assert.deepEqual(errors,[]);console.log(width,'PASS');await p.close();
 }
 }finally{await browser.close()}
})()
