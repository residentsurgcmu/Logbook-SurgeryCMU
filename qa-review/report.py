import html, json, os, pathlib, shutil, subprocess, sys, zipfile
from PIL import Image
from collections import Counter
from pypdf import PdfReader

out=pathlib.Path('output').resolve()
review=pathlib.Path('review').resolve()
assets=pathlib.Path('report-assets').resolve()
review.mkdir(exist_ok=True);assets.mkdir(exist_ok=True)
stages=['before','after'];themes=['horizon','index','aperture','suture','fold']
data={s:json.loads((out/s/'metrics.json').read_text()) for s in stages}
def row(stage,screen,role,title):
    return next(x for x in data[stage]['metrics'] if x['label']==screen and x['role']==role and x['title']==title)
def image_file(stage, key):
    return out/stage/(key+'.png')
def ref(stage, screen, role, title):
    return 'pages/'+row(stage,screen,role,title)['key']
def gap(screen,role,title):
    return [row(s,screen,role,title).get('gap') for s in stages]
def number(v): return '—' if v is None else str(v)
def fmt_pair(values): return ' → '.join(number(v) for v in values)+' px'
def crop(stage,key,box=None,width=None):
    f=image_file(stage,key)
    suffix='-'.join(map(str,box or ('all',)))
    target=assets/(stage+'-'+key.replace('/','-')+'-'+suffix+'.png')
    if not target.exists():
        with Image.open(f) as im:
            im=im.convert('RGB')
            if box: im=im.crop(box)
            if width and im.width>width: im.thumbnail((width,100000),Image.Resampling.LANCZOS)
            im.save(target,optimize=True)
    return target.as_uri()
pages=[]
esc=html.escape
def tag(t): return '<span class="tag">'+esc(t)+'</span>'
def page(section,title,detail,body):
    pages.append('<section class="sheet"><header><b>Resident Corner</b><span>ตรวจหน้าจอ · 6 ธันวาคม 2569</span></header><div class="kicker">'+esc(section)+'</div><h1>'+esc(title)+'</h1><p class="detail">'+esc(detail)+'</p>'+body+'<footer><span>Chromium · ข้อมูลสมมติ · ขนาดจอเป็น CSS px</span><b>'+str(len(pages)+1)+'</b></footer></section>')
def plate(src,label): return '<figure><figcaption>'+esc(label)+'</figcaption><img src="'+src+'"></figure>'
def pair(keys,box=None,labels=('ก่อน · After รอบที่แล้ว','หลัง · PR รวม'),mobile=False):
    return ('<div class="phonepair">' if mobile else '<div class="stack">')+''.join(plate(crop(s,keys[i],box),labels[i]) for i,s in enumerate(stages))+'</div>'
def note(s): return '<p class="note">'+esc(s)+'</p>'
def badge(l,r):return '<div class="measure"><div>'+esc(l)+'</div><strong>'+esc(r)+'</strong></div>'
def navpair(screen,role,title,box=None,mobile=False):
    return pair([ref(s,screen,role,title) for s in stages],box,mobile=mobile)

conference='ประชุมวันศุกร์'
page('01 / ระยะก่อนถึงเนื้อหา','ประชุมวันศุกร์บนเดสก์ท็อป','เทียบจากหน้าที่คุณขีดเส้นแดง วัดจากขอบล่างบรรทัดชื่อผู้ใช้ถึงขอบบนของกล่องประชุม ที่ขนาดจอและตำแหน่งเลื่อนเดียวกัน',
     badge('ช่องว่างใต้ชื่อผู้ใช้ · 1440 × 900',fmt_pair(gap('desktop','resident',conference)))+
     navpair('desktop','resident',conference,(274,68,1418,356))+
     note('ภาพก่อนมาจาก PR หกข้อที่ใช้ทำ After รอบที่แล้ว ภาพหลังมาจาก PR เดียวที่รวมการปรับระยะและธีมแล้ว ภาพทั้งสองฝั่งเป็นการแสดงผลของเว็บจริงกับบัญชีจำลอง'))
page('02 / หน้าแรก','ธีมหลังล็อกอินและช่องว่างระหว่างส่วน','ตัวอย่าง Fold บนเดสก์ท็อป เปิดหน้าแรกด้วยบัญชีและจำนวนรายการเท่ากัน เทียบพื้นที่ชื่อผู้ใช้ การ์ดต้อนรับ และส่วนงานของฉัน',
     badge('จากบรรทัดชื่อถึงส่วนต้อนรับ',fmt_pair(gap('desktop','resident','หน้าแรก')))+
     pair(['desktop-fold-home']*2,(272,66,1425,432))+
     note('แถบต้อนรับใช้ภาพจากธีมล็อกอินเดียวกัน ส่วนรายการงานยังใช้ชื่อและปุ่มตามบทบาท'))
page('03 / ปฏิทิน · Admin','ลดกรอบซ้อนในฟอร์มกำหนดการ','ภาพหลังแตะเพิ่มกำหนดการบนมือถือ วัดจากขอบซ้ายของการ์ดถึงขอบซ้ายของหัวข้อฟอร์ม เห็นตำแหน่งช่องชื่อและวันที่ในเฟรมเดียวกัน',
     badge('ขอบซ้ายการ์ดถึงหัวข้อฟอร์ม · 393 × 852',fmt_pair([row(s,'mobile','admin','Calendar editor')['inset'] for s in stages]))+
     pair(['mobile-editor']*2,(0,0,393,710),mobile=True))
page('04 / QR ของฉัน','ช่วงหัวหน้าบนมือถือ','ภาพที่ตำแหน่งเลื่อนบนสุด เห็นทั้งชื่อ ป้ายเจ้าของ QR และพื้นที่เหนือเมนูด้านล่าง',
     badge('ช่องว่างก่อนการ์ด QR · 393 × 852',fmt_pair(gap('mobile','resident','QR ของฉัน')))+
     navpair('mobile','resident','QR ของฉัน',(0,0,393,780),True))
page('05 / ลิงก์จากอีเมล','เมื่อลิงก์หมดอายุหรือใช้ไปแล้ว','เปิดลิงก์จำลองในแท็บใหม่ของเบราว์เซอร์ที่เลือก Aperture ไว้ก่อนหน้า ทั้งสองฝั่งพร้อมให้ขอลิงก์ใหม่',
     pair(['mobile-aperture-invalid']*2,(0,0,393,810),mobile=True)+
     note('การเปิดลิงก์บนเบราว์เซอร์หรือเครื่องใหม่ที่ไม่มีประวัติจะเริ่มด้วยหนึ่งในห้าธีม'))
page('06 / ตั้งรหัสผ่าน','แบบตั้งรหัสผ่านหลังยืนยันลิงก์','ภาพหลังแตะยืนยันลิงก์ บนมือถือที่เลือก Fold ไว้ แสดงโลโก้ ป้ายรหัสผ่าน และปุ่มบันทึกจากแบบฟอร์มจริง',
     pair(['mobile-fold-password']*2,(0,0,393,765),mobile=True)+note('ตรวจไฟล์ RC Relay ของ favicon และไอคอนติดตั้งแล้ว ขนาด PNG ที่อ้างอิงตรงกับ 152, 167, 180, 192 และ 512 px'))
about={'horizon':'เส้นขอบฟ้าและภูเขา','index':'บัตรรายการสีงาช้าง','aperture':'วงเลนส์บนพื้นเข้ม','suture':'เส้นไหมบนพื้นขาว','fold':'รอยพับกระดาษม่วง'}
for i,t in enumerate(themes,7):
    left=plate(crop('after','mobile-'+t+'-login',(0,0,393,372)),'เข้าสู่ระบบ')
    right=plate(crop('after','mobile-'+t+'-home',(0,56,393,428)),'หน้าแรกหลังเข้าสู่ระบบ')
    three=plate(crop('after','mobile-'+t+'-email',(0,0,393,372)),'กรอกอีเมลขอลิงก์ใหม่')
    four=plate(crop('after','mobile-'+t+'-password',(0,0,393,372)),'ตั้งรหัสผ่านใหม่')
    page(str(i).zfill(2)+' / ธีมหลังแก้',t.title()+' · '+about[t],'ภาพครอปขนาดเท่ากันจากมือถือ 393 × 852 ในการทดสอบชุดเดียวกัน ภาพเต็มของแต่ละขั้นตอนอยู่ใน ZIP', '<div class="themegrid">'+left+right+three+four+'</div>')
def table(headers, rows):
    return '<table><thead><tr>'+''.join('<th>'+esc(h)+'</th>' for h in headers)+'</tr></thead><tbody>'+''.join('<tr>'+''.join('<td>'+esc(str(c))+'</td>' for c in rr)+'</tr>' for rr in rows)+'</tbody></table>'

def sixkey(s,k,box=None): return crop(s,k,box)
checks={s:json.loads((out/s/'checks.json').read_text()) for s in ['legacy','current']}
def chk(s,k,f): return next(x[f] for x in checks[s] if x['screen']==k)
def sixpair(k,box=None,phone=False):
    return ('<div class="phonepair">' if phone else '<div class="stack">')+''.join(plate(sixkey(s,k,box),l) for s,l in [('legacy','ก่อน · รุ่นบน main'),('current','หลัง · PR รวมรอบนี้')])+'</div>'
page('งานเดิม 1 / My Space','เปิดคำขอที่ส่งแล้วจาก My Space','แตะ “ดูคำขอที่ส่งและแก้ไข” แล้วถ่ายทันที ทั้งสองฝั่งใช้คำขอสมมติรายการเดียวกัน',
     badge('ตำแหน่งปุ่มแก้ไขจากขอบบนจอ',fmt_pair([chk(s,'myspace','editY') for s in ['legacy','current']]))+sixpair('myspace',(0,0,393,745),True)+note('ภาพชุดงานเดิมทั้งหกเปรียบเทียบรุ่นบน main ก่อนเริ่มแก้ กับโค้ดล่าสุดใน PR ที่รวมระยะห่าง โลโก้ และธีมแล้ว'))
page('งานเดิม 2 / ปฏิทิน','เปิดรายละเอียดของวันที่เลือก','เปิดเมนูปฏิทินจากบัญชี Admin แล้วคลิกวันที่ 11 ธันวาคมที่มีหนึ่งกิจกรรม ทั้งสองภาพถ่ายในจังหวะเดียวกัน',
     badge('ตำแหน่งหัวข้อรายละเอียดจากขอบบนจอ',fmt_pair([chk(s,'calendar','detailY') for s in ['legacy','current']]))+sixpair('calday',(272,60,1423,490)))
def btnrow(k,caption):
    return '<h2>'+esc(caption)+'</h2><div class="btnrow">'+''.join(plate(sixkey(s,k),l) for s,l in [('legacy','ก่อน · รุ่นบน main'),('current','หลัง · PR รวมรอบนี้')])+'</div>'
page('งานเดิม 3 / สีปุ่ม','ปุ่มเปิดกล้องและดาวน์โหลด PDF','ตัวอย่างจากปุ่มจริงขณะพร้อมกด ใช้เบราว์เซอร์อ่านสีของตัวอักษรและพื้นหลัง แล้วคำนวณอัตราส่วนคอนทราสต์',
     btnrow('scan-button','Staff · เปิดกล้องสแกน QR')+btnrow('pdf-button','Admin · ดาวน์โหลด PDF')+
     table(['ปุ่ม','ก่อน','หลัง'],[(k,str(chk('legacy',key,'contrast'))+' : 1',str(chk('current',key,'contrast'))+' : 1') for k,key in [('เปิดกล้อง','scan'),('ดาวน์โหลด PDF','export')]]))
page('งานเดิม 4 / QR','มือถือเห็น QR พร้อมชื่อผู้ใช้','เปิดหน้า QR ของฉันบนมือถือจากเมนู วัดด้วยภาพหน้าจอเต็มก่อนเลื่อนหน้า',
     sixpair('qr-393',(0,0,393,840),True)+note('ทดสอบอ่าน QR จากภาพหลังปรับที่ขนาด 320 × 568 และ 393 × 852 ด้วยตัวถอดรหัส'))
page('งานเดิม 5 / เปลี่ยนรหัสผ่าน','ขอลิงก์ใหม่เมื่อเปิดลิงก์เดิมไม่ได้','ใช้ลิงก์จำลองที่ไม่สมบูรณ์เท่ากันทั้งสองฝั่ง หน้าใหม่ให้ไปกรอกอีเมลเพื่อขอลิงก์ได้ทันที',
     sixpair('badlink',(0,0,393,832),True))
page('งานเดิม 6 / ชื่อหน้าตามบทบาท','Admin เห็นผลของ Resident','ภาพเมนูและหัวหน้าผลการประเมินบนเดสก์ท็อป ชื่อที่แสดงสอดคล้องกับผู้ใช้งานและรายการที่ดูได้จริง',
     sixpair('history',(20,40,1338,310))+table(['หน้าผลการประเมิน','ก่อน','หลัง'],[('Admin',chk('legacy','history','heading'),chk('current','history','heading'))])+note('เปิดหน้าผลสอบ Resident ในชุดทดสอบเดียวกัน ภาพเต็มของแท็บผลสอบทั้งสองรุ่นอยู่ใน ZIP'))

for role in ['resident','staff','admin']:
    rows=[];items=[x for x in data['after']['metrics'] if x['role']==role and x['label']=='desktop' and 'key' in x]
    for item in items:
        title=item['title']
        mobile_row=row('after','mobile',role,title)
        marker='หัวข้อ / แท็บมือถือ' if mobile_row['variant']=='toolbar' else ('เฉพาะหน้า' if item['variant']=='custom' else 'หัวหน้าร่วม')
        rows.append((title,fmt_pair(gap('desktop',role,title)),fmt_pair(gap('mobile',role,title)),marker))
    page('ระยะรายเมนู / '+role.title(),'ตรวจระยะของ '+role.title()+' ทุกเมนู','คอลัมน์แสดง ก่อน → หลัง ใน CSS px วัดถึงส่วนที่มองเห็นถัดไป หน้า My Space และ New admissions ใช้หัวข้อของหน้านั้น ส่วนหน้าจัดการระบบบนมือถือวัดจากแถบบนถึงแท็บจัดการ',table(['เมนู','1440 × 900','393 × 852','จุดวัด'],rows))
summary=[]
for label,size in [('desktop','1440 × 900'),('mobile','393 × 852'),('laptop','1366 × 768'),('narrow','320 × 568')]:
    for st in stages:
        m=[x for x in data[st]['metrics'] if x['label']==label and 'key' in x]
        summary.append((size,'ก่อน' if st=='before' else 'หลัง',len(m),sum(x['overflow']>0 for x in m)))
page('ขอบเขตการทดสอบ','ขนาดจอและหลักฐาน','นับการเปิดเมนูแยกตามบทบาท ทดสอบด้วย Chromium และจำลองการตอบกลับของบัญชี เคส และอีเมลในเบราว์เซอร์',table(['ขนาดจอ','รุ่น','เมนู × บทบาท','หน้าล้นแนวนอน'],summary)+note('ภาพก่อนและหลังถ่ายจากหน้าเดียวกันในสอง revision โดยใช้ข้อมูลชุดเดียวกัน หน้าแก้รหัสผ่านและคำเชิญใช้โทเคนจำลอง ไม่มีการส่งอีเมลจริงหรือทดสอบบน iPhone เครื่องจริง'))
font=(pathlib.Path('qa/public/fonts/NotoSansThai.ttf').resolve()).as_uri()
css='''@page{size:180mm 248mm;margin:0}*{box-sizing:border-box}body{margin:0;color:#19382e;font:13px Thai,sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact}.sheet{height:247.8mm;padding:7mm 8mm 10mm;break-after:page;position:relative;overflow:hidden}.sheet:last-child{break-after:auto}header,footer{display:flex;justify-content:space-between;align-items:center;color:#557068;font-size:10px}header{border-bottom:1px solid #c9d8cf;padding-bottom:6px}header b{font-size:15px;color:#153f32}.kicker{margin-top:14px;font-size:11px;color:#35644d;font-weight:bold}h1{font-size:25px;line-height:1.25;margin:3px 0 5px}.detail,.note{font-size:12px;line-height:1.55;color:#465e54;margin:5px 0 12px}.measure{display:flex;justify-content:space-between;align-items:center;background:#e8f2eb;padding:8px 11px;margin:10px 0;border-radius:7px;color:#214938}.measure strong{font-size:18px}.stack{display:grid;gap:10px;margin:10px 0}.phonepair,.themegrid{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:9px}.themegrid{row-gap:13px}.stack img{width:100%}figure{min-width:0;margin:0}figcaption{color:#294e40;font-weight:bold;font-size:11px;margin-bottom:4px}figure img{display:block;width:100%;height:auto;border:1px solid #cedbd3;border-radius:4px}.note{border-left:3px solid #80aa92;padding:4px 10px;margin-top:12px}footer{position:absolute;bottom:5mm;left:8mm;right:8mm;border-top:1px solid #d4e1d8;padding-top:4px}table{width:100%;border-collapse:collapse;font-size:11px;margin-top:14px}td,th{padding:6px 5px;border-bottom:1px solid #d8e1db;text-align:left}th{background:#e8f1eb}'''
css+='.btnrow{display:grid;grid-template-columns:1fr 1fr;gap:15px;background:#f5f8f6;padding:12px}.btnrow img{width:auto;max-width:100%}h2{font-size:17px;margin-top:22px}'
page_html='<!doctype html><html lang="th"><meta charset="utf-8"><style>@font-face{font-family:Thai;src:url("'+font+'");font-weight:100 900}'+css+'</style><body>'+''.join(pages)+'</body></html>'
doc=assets/'index.html';doc.write_text(page_html)
pdf=review/'RC_Relay_Spacing_Before_After.pdf'
subprocess.run([os.environ.get('RC04_CHROME','/usr/bin/google-chrome'),'--headless=new','--no-sandbox','--disable-dev-shm-usage','--allow-file-access-from-files','--no-pdf-header-footer','--virtual-time-budget=3000','--print-to-pdf='+str(pdf),doc.as_uri()],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
reader=PdfReader(str(pdf));assert len(reader.pages)==len(pages),(len(reader.pages),len(pages))
for i in range(17): assert len(reader.pages[i].images)>0,('no images',i+1)
for stage in stages:
    assert len(data[stage]['proof'])==10
    assert len(data[stage]['metrics'])>=80
    assert not [x for x in data[stage]['metrics'] if 'gap' in x and (x['gap'] is None or x['gap']<0)]
images=sum(1 for _ in out.glob('*/*.png'))+sum(1 for _ in out.glob('*/pages/*.png'))
manifest={'before':os.environ['BEFORE_REF'],'after':os.environ['AFTER_REF'],'pdf_pages':len(pages),'images':images,'data':data,'six_before':os.environ['LEGACY_REF'],'six_journeys':checks}
(review/'metrics.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2))
with zipfile.ZipFile(review/'RC_Relay_Screenshots.zip','w',zipfile.ZIP_DEFLATED,compresslevel=3) as z:
    for f in sorted(out.rglob('*')):
        if f.is_file():z.write(f,f.relative_to(out))
    z.write(review/'metrics.json','comparison.json')
    z.writestr('INDEX.txt','Resident Corner\nbefore and after contain matching viewports and file names.\nUse comparison.json > data > before/after > metrics for each pages/filename and Thai menu label.\nlegacy/ and current/ compare the original six workflows against main and the combined revision.\nIndividual theme screenshots: {desktop|mobile}-{theme}-{login|email|home|confirm|invalid|password}.png.\nAll users and data are synthetic. Browser simulation, not physical-device results.\n')
# A single inline comparison reproduces the exact same crop in both builds.
from PIL import ImageDraw,ImageFont
im=Image.new('RGB',(1080,674),'#f7faf8');draw=ImageDraw.Draw(im);fontpath=str(pathlib.Path('qa/public/fonts/NotoSansThai.ttf').resolve());f=ImageFont.truetype(fontpath,22)
for i,stage in enumerate(stages):
    y=12+i*328
    with Image.open(image_file(stage,ref(stage,'desktop','resident',conference))) as shot:
        picture=shot.crop((274,68,1418,360)).resize((1056,270),Image.Resampling.LANCZOS)
        draw.text((15,y),('BEFORE' if i==0 else 'AFTER')+'   /   Friday Conference   /   '+str(gap('desktop','resident',conference)[i])+' px',font=f,fill='#193d33')
        im.paste(picture,(12,y+39))
im.save(review/'Friday_Conference_Before_After.png')
print('REPORT',json.dumps({'pages':len(pages),'screenshots':images,'pdf_bytes':pdf.stat().st_size,'zip_bytes':(review/'RC_Relay_Screenshots.zip').stat().st_size,'friday':gap('desktop','resident',conference),'editor':[row(s,'mobile','admin','Calendar editor')['inset'] for s in stages]},ensure_ascii=False))

# A compact mobile sheet lets reviewers compare all five welcome treatments without opening the app.
wall=Image.new('RGB',(1050,575),'#f7faf8');pen=ImageDraw.Draw(wall);face=ImageFont.truetype(fontpath,21)
for i,t in enumerate(themes):
    x=8+i*208
    pen.text((x,8),t.title(),font=face,fill='#244537')
    with Image.open(image_file('after','mobile-'+t+'-login')) as src:
        shot=src.crop((0,0,393,350)).resize((202,180),Image.Resampling.LANCZOS);wall.paste(shot,(x,48))
    with Image.open(image_file('after','mobile-'+t+'-home')) as src:
        shot=src.crop((0,52,393,480)).resize((202,220),Image.Resampling.LANCZOS);wall.paste(shot,(x,240))
    with Image.open(image_file('after','mobile-'+t+'-password')) as src:
        shot=src.crop((0,0,393,180)).resize((202,93),Image.Resampling.LANCZOS);wall.paste(shot,(x,472))
wall.save(review/'Five_Themes.png')
