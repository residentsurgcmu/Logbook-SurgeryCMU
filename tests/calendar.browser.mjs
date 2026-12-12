import {createRequire} from 'node:module';import assert from 'node:assert/strict';
const {chromium}=createRequire(import.meta.url)('playwright');
const browser=await chromium.launch({headless:true,executablePath:process.env.RC04_CHROME||'/tmp/chromium',args:['--no-sandbox','--disable-dev-shm-usage']});
try{
 for(const width of [390,768,1280]) for(const colorScheme of ['light','dark']){
  const context=await browser.newContext({viewport:{width,height:900},colorScheme}),page=await context.newPage();let saved=null,events=[];const errors=[];page.setDefaultTimeout(15000);page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
  await context.route('**/*',async route=>{
   const u=new URL(route.request().url());if(u.hostname==='127.0.0.1')return route.continue();
   const name=u.pathname.split('/').at(-1),body=route.request().postDataJSON();
   if(name==='admin_list_accounts')return route.fulfill({json:[{user_id:'c0000000-0000-4000-8000-000000000002',full_name:'Fixture Resident',pgy:1,role:'resident',active:true}]});
   if(name==='rc04_admin_list_exams')return route.fulfill({json:[]});
   if(name==='list_resident_calendar_events')return route.fulfill({json:events});
   if(name==='save_resident_calendar_event'){saved=body;events=[{...body.p_payload,id:body.p_id,version:1,admin_payload:body.p_payload,participant_count:1}];return route.fulfill({json:{id:body.p_id,version:1,participant_count:1}});}
   throw new Error('Unexpected RPC '+name);
  });
  await page.goto('http://127.0.0.1:5183/tests/calendar-browser.html');
  await page.getByRole('button',{name:'เพิ่มกำหนดการ',exact:true}).click();
  await page.getByLabel('ชื่อการสอบ / กิจกรรม',{exact:true}).fill('X-ray Anatomy fixture');
  await page.getByLabel('เริ่ม (เวลาไทย)',{exact:true}).fill('2027-01-02T09:00');await page.getByLabel('สิ้นสุด (เวลาไทย)',{exact:true}).fill('2027-01-02T12:00');
  await page.getByLabel('สถานะ',{exact:true}).selectOption('published');await page.getByLabel('ผู้เข้าร่วม',{exact:true}).selectOption('selected');
  await page.getByLabel('Fixture Resident · PGY 1',{exact:true}).check();
  await page.getByRole('button',{name:'บันทึกกำหนดการ',exact:true}).click();
  await page.getByText('บันทึกกำหนดการแล้ว',{exact:true}).waitFor();
  assert.equal(saved.p_payload.starts_at,'2027-01-02T02:00:00.000Z');assert.equal(saved.p_expected_version,0);assert.equal(saved.p_payload.status,'published');assert.deepEqual(saved.p_payload.user_ids,['c0000000-0000-4000-8000-000000000002']);
  await page.getByRole('table',{name:/ปฏิทิน/}).waitFor();
  await page.getByRole('heading',{name:'X-ray Anatomy fixture',exact:true}).waitFor();
  const edit=page.getByRole('button',{name:'แก้ไขกำหนดการ',exact:true});
  await page.waitForFunction(()=>document.activeElement?.hasAttribute('data-edit-event'));
  await edit.press('Enter');
  await page.waitForFunction(()=>document.activeElement===document.querySelector('.calendar-editor input'));
  await page.getByRole('button',{name:'ปิด',exact:true}).click();
  assert.ok(await edit.evaluate(el=>el===document.activeElement),'closing restores the saved event');
  await page.getByRole('button',{name:'รายการ',exact:true}).click();
  await page.getByRole('heading',{name:'X-ray Anatomy fixture',exact:true}).waitFor();
  await page.getByRole('button',{name:'ปฏิทิน',exact:true}).click();
  await page.locator('[data-calendar-day="2027-01-03"]').click();
  await page.getByText('ไม่มีกำหนดการในวันที่เลือก',{exact:true}).waitFor();
  assert.ok(await page.locator('#calendar-detail-title').evaluate(el=>el===document.activeElement && el.getBoundingClientRect().top>=0 && el.getBoundingClientRect().bottom<innerHeight));
  await page.getByRole('button',{name:'กลับไปวันที่เลือก',exact:true}).click();
  assert.equal(await page.evaluate(()=>document.activeElement.dataset.calendarDay),'2027-01-03');
  await page.locator('[data-calendar-day="2027-01-02"]').click();
  await page.locator('[data-calendar-day="2027-01-02"]').press('ArrowRight');
  assert.equal(await page.locator('[data-calendar-day="2027-01-03"]').getAttribute('aria-pressed'),'true');
  await page.locator('[data-calendar-day="2027-01-02"]').click();
  const styles=await page.evaluate(()=>{const selected=document.querySelector('.calendar-day-button[aria-pressed="true"] .calendar-day-number'), input=document.querySelector('.calendar-toolbar input'),nav=document.querySelector('.calendar-month-nav button');const c=getComputedStyle(selected);return {color:c.color,bg:c.backgroundColor,inputTop:input.getBoundingClientRect().top,navTop:nav.getBoundingClientRect().top,headBg:getComputedStyle(document.querySelector('.calendar-month-table th')).backgroundColor,noteColor:getComputedStyle(document.querySelector('.calendar-grid-note')).color};});
  assert.equal(styles.color,'rgb(255, 255, 255)');assert.equal(styles.bg,'rgb(36, 79, 115)');assert.equal(styles.headBg,'rgb(234, 241, 248)');assert.equal(styles.noteColor,'rgb(82, 102, 123)');assert.ok(Math.abs(styles.inputTop-styles.navTop)<=1,JSON.stringify(styles));
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));assert.deepEqual(errors,[]);await page.screenshot({path:`/tmp/rc-calendar-${width}-${colorScheme}.png`,fullPage:true});
  await context.close();console.log(`PASS Admin publish selected resident, Thai time and viewport ${width}, OS ${colorScheme}`);
 }
 const context=await browser.newContext({viewport:{width:390,height:844}}),page=await context.newPage();
 // Jan 10–13 share one week and have zero, one, two and four activities.
 const events=['02','11','12','12','13','13','13','13'].map((day,i)=>({
  id:`fixture-${i}`,title:i?`กิจกรรมทดสอบลำดับที่ ${i}`:'Published exam',kind:'exam',status:'published',
  starts_at:`2027-01-${day}T02:00:00Z`,ends_at:`2027-01-${day}T05:00:00Z`,location:'Room A',description:'Instructions',exam_id:null
 }));
 await context.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.fulfill({json:events}));
 await page.goto('http://127.0.0.1:5183/tests/calendar-browser.html?role=resident');await page.getByLabel('เดือน',{exact:true}).fill('2027-01');await page.locator('[data-calendar-day="2027-01-02"]').click();await page.getByRole('heading',{name:'Published exam',exact:true}).waitFor();
 assert.equal(await page.getByRole('button',{name:'เพิ่มกำหนดการ',exact:true}).count(),0);assert.equal(await page.getByRole('button',{name:'ไปหน้าผลสอบ',exact:true}).count(),0);
 await page.getByRole('button',{name:'เดือนก่อนหน้า'}).click();
 await page.getByRole('table',{name:'ปฏิทิน ธันวาคม 2569'}).waitFor();
 assert.equal(await page.locator('.calendar-jump > span').innerText(),'ธันวาคม 2569');
 assert.equal(await page.getByRole('heading',{name:'ปฏิทินสอบและกิจกรรม'}).count(),1);
 assert.equal(await page.getByRole('button',{name:'โหลดล่าสุด'}).count(),1);
 await page.evaluate(()=>document.fonts.ready);
 for (const width of [320,390,1280]) {
  await page.setViewportSize({width,height:844});
  for (const fontSize of [16,32]) {
   const metrics=await page.evaluate(size=>{
    document.documentElement.style.fontSize=size+'px';
    window.scrollTo({top:0,behavior:'instant'});
    const table=document.querySelector('.calendar-month-table');
    return {height:table.getBoundingClientRect().bottom,rows:table.tBodies[0].rows.length,
      overflow:document.documentElement.scrollWidth>innerWidth,
      clipped:Array.from(document.querySelectorAll('.calendar-toolbar button,.calendar-day-number')).some(el=>el.scrollWidth>el.clientWidth+1),
      tappable:Array.from(document.querySelectorAll('.calendar-toolbar button,.calendar-day-button')).every(el=>el.getBoundingClientRect().height>=44)};
   },fontSize);
   assert.equal(metrics.rows,5);
   assert.equal(metrics.overflow,false);
   assert.equal(metrics.clipped,false);
   assert.equal(metrics.tappable,true);
   if(fontSize===16) assert.ok(metrics.height<844);
  }
 }
 await page.getByRole('button',{name:'เดือนถัดไป'}).click();
 await page.getByRole('table',{name:'ปฏิทิน มกราคม 2570'}).waitFor();
 console.log('PASS Thai month, whole five-week grid and 200% text controls at 320, 390 and 1280');
 for(const width of [320,390,768,1280]) {
  await page.setViewportSize({width,height:844});
  for(const fontSize of [16,32]) {
   const layout=await page.evaluate(size=>{
    document.documentElement.style.fontSize=size+'px';
    const offsets=[],overlaps=[],counts=[];
    const intersects=(a,b)=>a.left<b.right && b.left<a.right && a.top<b.bottom && b.top<a.bottom;
    let maxRowShift=0;
    for(const row of document.querySelectorAll('.calendar-month-table tbody tr')) {
     const tops=[];
     for(const cell of row.querySelectorAll('td:not(.calendar-outside)')) {
      const number=cell.querySelector('.calendar-day-number');
      // A centered span can stay put even if its text moves. Measure the digits.
      const label=document.createRange();
      label.selectNodeContents(number);
      const top=label.getBoundingClientRect().top;
      tops.push(top);
      offsets.push(top-cell.getBoundingClientRect().top);
      counts.push(parseInt(cell.querySelector('.calendar-day-count')?.textContent ?? '0',10));
      const parts=[...cell.querySelectorAll('.calendar-day-number,.calendar-day-count,.calendar-cell-events')]
       .map(el=>el.getBoundingClientRect()).filter(r=>r.width && r.height);
      if(parts.some((a,i)=>parts.slice(i+1).some(b=>intersects(a,b)))) overlaps.push(number.textContent);
     }
     maxRowShift=Math.max(maxRowShift,Math.max(...tops)-Math.min(...tops));
    }
    return {maxRowShift,offsetShift:Math.max(...offsets)-Math.min(...offsets),overlaps,counts:counts.slice(9,13)};
   },fontSize);
   const info=`${width}px / ${fontSize}px text: ${JSON.stringify(layout)}`;
   assert.deepEqual(layout.counts,[0,1,2,4],info);
   assert.ok(layout.maxRowShift<=1 && layout.offsetShift<=1,info);
   assert.deepEqual(layout.overlaps,[],info);
  }
 }
 console.log('PASS Calendar date alignment and no overlap with mixed activity counts at 320, 390, 768 and 1280 at 100% and 200%');
 await page.goto('http://127.0.0.1:5183/tests/calendar-browser.html?role=upcoming');await page.getByRole('heading',{name:'Published exam',exact:true}).waitFor();await page.getByRole('button',{name:'ดูปฏิทินทั้งหมด →',exact:true}).waitFor();
 console.log('PASS Resident no editing or unpublished-result link; upcoming card');await context.close();
}finally{await browser.close();}
