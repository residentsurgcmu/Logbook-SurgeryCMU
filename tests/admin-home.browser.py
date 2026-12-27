# Run against the local Vite fixture. Public network requests are blocked.
import os
from playwright.sync_api import sync_playwright
origin="http://127.0.0.1:5190"
url=origin+"/tests/admin-home.html"
with sync_playwright() as w:
    b=w.chromium.launch(executable_path=os.getenv('CHROME_PATH'),args=['--disable-gpu'])
    for width in (1440,390,320,1024):
        mobile=width<901
        p=b.new_page(viewport={'width':width,'height':980 if not mobile else 844},has_touch=mobile,is_mobile=mobile)
        p.route('**/*',lambda r:r.continue_() if r.request.url.startswith(origin+'/') else r.abort())
        errors=[]
        p.on('pageerror',lambda e:(errors.append(str(e)),print('ERROR',e)))
        p.set_default_timeout(4000)
        p.set_default_navigation_timeout(30000)
        def shot(name):
            p.wait_for_timeout(350)
            p.screenshot(path='../av-'+str(width)+name+'.png')
            assert p.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
        loc=p.locator
        def menu():
            if mobile:loc('.app-menu-button').click()
        p.goto(url)
        loc('.av-metric').first.wait_for()
        p.evaluate('document.fonts.ready')
        shot('home')
        assert loc('.av-metric').count()==4
        cohort=loc('[aria-label="กลุ่มบัญชี"]')
        assert '37 คน' in loc('.av-home h1 + small').inner_text()
        assert '12 ใบ' in loc('[data-filter=pending]').inner_text()
        cohort.select_option('test')
        assert loc('#av-roster tbody tr').count()==2
        assert 'ยังไม่ส่ง 2 คน' in loc('.av-metric').nth(1).inner_text()
        cohort.select_option('real')
        for key,count in [('cases',10),('zero',1),('log',3),('submitted',10),('pending',6),('unsent',7)]:
            loc('[data-filter='+key+']').click()
            assert loc('#av-roster tbody tr').count()==count
        loc('.av-task').nth(1).click()
        assert loc('#av-roster tbody tr').count()==3
        loc('.av-name-link').first.click()
        loc('.av-profile').wait_for()
        p.keyboard.press('Escape')
        loc('.av-profile').wait_for(state='hidden')
        loc('.av-controls select').nth(1).select_option('4')
        assert loc('#av-roster tbody tr').count()==6
        loc('.av-controls select').nth(1).select_option('')
        menu()
        assert loc('[data-destination]').count()==19
        assert loc('[data-destination=cases]').text_content()=='เคสรับใหม่'
        if mobile:
            assert loc('.bottom-nav').get_by_role('button',name='เคสรับใหม่',exact=True).is_visible()
        def check_help():
            help_button=loc('.av-foot').get_by_role('button',name='วิธีใช้งาน',exact=True)
            assert help_button.is_visible() and help_button.inner_text()=='วิธีใช้งาน'
            assert help_button.evaluate('el=>el.scrollWidth<=el.clientWidth && el.scrollHeight<=el.clientHeight')
        check_help()
        loc('[aria-controls=av-education]').click()
        assert not loc('#av-education').is_visible()
        loc('[aria-controls=av-office]').click()
        shot('groups')
        loc('[aria-controls=av-menu]').click()
        check_help()
        loc('.av-group').first.click()
        loc('.av-fly').wait_for()
        shot('compact')
        loc('[data-destination=rcst]').click()
        loc('.rcst-fern').wait_for()
        menu()
        loc('[aria-controls=av-menu]').click()
        assert loc('#av-education').is_visible()
        loc('[data-destination=home]').click()
        loc('.av-metric').first.wait_for()
        p.reload()
        loc('.av-metric').first.wait_for()
        menu()
        assert loc('#av-office').is_visible()
        p.goto(url+'?limited&error')
        loc('.av-home [role=status]').filter(has_text='โหลดภาพรวมไม่ได้').wait_for()
        assert not loc('[data-destination=mailbox]').count()
        for role in ['resident','staff']:
            p.goto(url+'?role='+role)
            loc('.corner-home').wait_for()
            assert not loc('#av-menu,.av-home').count()
            assert p.evaluate('window.homeCalls')==0
        assert not errors,errors
        print(width,'Admin navigation + filters + permissions + error state + Staff/Resident unchanged')
        p.close()
    b.close()
