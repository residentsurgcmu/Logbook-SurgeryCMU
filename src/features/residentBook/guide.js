// Guide opens outside the isolated case frame. No case values or filenames are sent here.
export function mountGuide(host,markup,back){
  const bar=host.closest('.corner-shell')?.querySelector('.app-topbar')||document.querySelector('.app-topbar')
  const adjust=()=>host.style.setProperty('--guide-top',((bar?.offsetHeight||0)+(parseFloat(bar&&getComputedStyle(bar).top)||0)+4)+'px')
  adjust()
  const resize=new ResizeObserver(adjust)
  if(bar)resize.observe(bar)
  const root=host.shadowRoot||host.attachShadow({mode:'open'})
  root.innerHTML=markup
  const el=id=>root.getElementById(id)
  // Enable only after verifying the published update and installation bytes.
  if(import.meta.env.VITE_RCST_PILOT_INSTALL_VERSION==='1.2.1'){
    const install=el('scriptlink')
    install.href=install.dataset.install
    install.removeAttribute('aria-disabled')
    install.textContent='ติดตั้ง Pilot 1.2.1'
  }
  function pick(edge){
    el('c').setAttribute('aria-pressed',String(!edge))
    el('e').setAttribute('aria-pressed',String(edge))
    el('browser').textContent=edge?'Microsoft Edge':'Google Chrome'
    el('addr').textContent=edge?'edge://extensions':'chrome://extensions'
    el('get').textContent=edge?'Get':'Add to Chrome'
    el('store').textContent=edge?'เปิด Microsoft Edge Add-ons':'เปิด Chrome Web Store'
    el('store').href=edge?'https://microsoftedge.microsoft.com/addons/detail/tampermonkey/iikmkjmpaadaobahmlepeloendndfphd':'https://chromewebstore.google.com/detail/tampermonkey/dhdgffkkebhmkfjojejmpbldmpobfkfo'
  }
  el('e').onclick=()=>pick(true)
  el('c').onclick=()=>pick(false)
  pick(/Edg\//.test(navigator.userAgent))
  const dialog=root.querySelector('dialog')
  root.querySelectorAll('figure img').forEach(img=>{
    img.tabIndex=0
    img.setAttribute('role','button')
    img.onclick=()=>{dialog.querySelector('img').src=img.src;dialog.showModal()}
    img.onkeydown=event=>{if(['Enter',' '].includes(event.key)){event.preventDefault();img.click()}}
  })
  dialog.querySelector('button').onclick=()=>dialog.close()
  dialog.querySelector('img').onclick=()=>dialog.close()
  const pages=[...root.querySelectorAll('article')],tabs=[...root.querySelectorAll('#tabs button')]
  let current=0
  function step(index){
    if(index===pages.length)return back()
    current=index
    pages.forEach((p,i)=>{
      p.hidden=i!==index
      if(i===index)tabs[i].setAttribute('aria-current','step')
      else tabs[i].removeAttribute('aria-current')
    })
    el('prev').hidden=!index
    el('next').textContent=index===3?'กลับไป Logbook':'ถัดไป ›'
    host.scrollIntoView({block:'start',behavior:'instant'})
    pages[index].querySelector('h2').focus({preventScroll:true})
  }
  tabs.forEach((t,i)=>{t.onclick=()=>step(i)})
  el('next').onclick=()=>step(current+1)
  el('prev').onclick=()=>step(current-1)
  el('back').onclick=back
  step(0)
  return ()=>resize.disconnect()
}
