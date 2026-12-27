import React,{useEffect,useRef,useState} from 'react'
import {createPortal} from 'react-dom'
import RelayMark from '../../components/RelayMark'
import {BookIcon,ChartIcon,CalendarIcon,SettingsIcon,KeyIcon,FileIcon,ChevronIcon,ClipboardIcon,XIcon} from '../../components/Icons'
import {menuGroups,preferences} from './model'
import './admin.css'

const groupIcons={education:ChartIcon,activities:CalendarIcon,office:SettingsIcon,other:KeyIcon}
const icons={monthly:ClipboardIcon,elective:FileIcon,rcst:BookIcon}
function Count({value}){return value>0?<span className="av-count">{value>99?'99+':value}</span>:null}

export default function AdminNavigation({user,nav,tab,badges,navIcons,mobile,visible,closeRef,close,help,navigate,theme}){
  const storage='rc.admin.nav.v2.'+user.id+(mobile?'.phone':'.desktop')
  const [prefs,set]=useState(()=>preferences(storage))
  const {slim,open}=prefs
  const [fly,show]=useState(null)
  const panel=useRef(null),root=useRef(null),timer=useRef(null),toggle=useRef(null)
  const sections=menuGroups(nav)
  const active=sections.find(g=>g[2].some(([id])=>id===tab))?.[0]
  const section=sections.find(g=>g[0]===fly?.id)
  function save(next){
    set(next)
    try{localStorage.setItem(storage,JSON.stringify(next))}catch{ /* keep in memory */ }
  }
  function cancel(){clearTimeout(timer.current)}
  function dismiss(){cancel();show(null)}
  function defer(){cancel();if(!fly?.pinned)timer.current=setTimeout(()=>show(null),260)}
  useEffect(()=>{
    dismiss()
    if(active&&!open.includes(active))save({...prefs,open:[...open,active]})
  },[tab,active])
  useEffect(()=>{if(!visible)dismiss();return cancel},[visible])
  useEffect(()=>{
    if(!fly)return
    function outside(e){if(!panel.current?.contains(e.target)&&!root.current?.contains(e.target))dismiss()}
    function escape(e){
      if(e.key==='Escape'){e.stopPropagation();dismiss();toggle.current?.focus()}
    }
    document.addEventListener('pointerdown',outside)
    document.addEventListener('keydown',escape,true)
    window.addEventListener('resize',dismiss)
    if(fly.pinned)panel.current?.querySelector('button[data-destination]')?.focus({preventScroll:true})
    return ()=>{
      document.removeEventListener('pointerdown',outside)
      document.removeEventListener('keydown',escape,true)
      window.removeEventListener('resize',dismiss)
    }
  },[fly])
  function choose(id){dismiss();navigate(id)}
  function dest([id,label]){
    const Icon=icons[id]||navIcons[id]||FileIcon
    return <button type="button" key={id} data-destination={id} title={label} aria-label={label+(badges[id]?' · '+badges[id]:'')}
      aria-current={id===tab?'page':undefined} className={id===tab?'active':''} onClick={()=>choose(id)}>
      <Icon size={18}/><span className="av-name">{label}</span><Count value={badges[id]}/>
    </button>
  }
  function pop(id,node,pinned){
    cancel()
    if(!pinned&&fly?.pinned)return
    if(pinned&&fly?.pinned&&id===fly.id)return dismiss()
    toggle.current=node
    const box=node.getBoundingClientRect()
    show({id,pinned,left:box.right+17,top:box.top})
  }
  function fold(){
    const k=fly?.id||active
    save({slim:!slim,open:slim&&k&&!open.includes(k)?[...open,k]:open})
    dismiss()
  }
  return <>
    <div className="av-brand">
      <button type="button" className="av-logo" aria-label="กลับหน้าแรก" onClick={()=>choose('home')}>
        <RelayMark theme={theme}/><span className="av-name"><b>Resident Corner</b><small>ภาควิชาศัลยศาสตร์ มช.</small></span>
      </button>
      <button type="button" className="av-tool" onClick={fold} aria-expanded={!slim} aria-controls="av-menu" title={slim?'ขยายแถบเมนู':'ย่อแถบเมนู'}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="M9 4v16m7-11-3 3 3 3"/></svg>
      </button>
      {mobile&&<button type="button" ref={closeRef} className="av-tool" aria-label="ปิดเมนู" onClick={close}><XIcon/></button>}
    </div>
    <nav ref={root} id="av-menu" className={'app-nav av-menu'+(slim?' av-slim':'')} aria-label="เมนู Resident Corner"
      onMouseLeave={defer} onScroll={dismiss}>
      {nav.filter(([k])=>k==='home'||k==='notifications').map(dest)}
      <div className="av-divider"/>
      {sections.map(([id,title,links])=>{
        const expanded=slim?fly?.id===id:open.includes(id)
        const Icon=groupIcons[id]
        const count=links.filter(([key])=>badges[key]>0).length
        return <React.Fragment key={id}>
          <button type="button" className={'av-group'+(active===id?' active':'')} title={title}
            aria-label={title+(count?' · '+count+' เมนูมีงานค้าง':'')} aria-expanded={expanded}
            aria-controls={slim?(expanded?'av-fly':undefined):'av-'+id}
            onMouseEnter={e=>{if(slim&&!mobile&&window.matchMedia('(hover: hover)').matches)pop(id,e.currentTarget,false)}}
            onClick={e=>slim?pop(id,e.currentTarget,true):save({slim,open:expanded?open.filter(k=>k!==id):[...open,id]})}>
            <Icon size={19}/><span className="av-name">{title}</span>
            {!expanded&&<Count value={count}/>}<span className="av-caret"><ChevronIcon size={16}/></span>
          </button>
          {!slim&&<div id={'av-'+id} hidden={!expanded} className="av-sub">{links.map(dest)}</div>}
        </React.Fragment>
      })}
    </nav>
    <div className="av-foot"><span className="av-name"><b>{user.name}</b><small>Admin · ฝ่ายการศึกษา</small></span>
      <button className="av-tool" type="button" onClick={()=>{dismiss();help()}} aria-label="วิธีใช้งาน" aria-haspopup="dialog">วิธี<wbr/><span>ใช้งาน</span></button></div>
    {visible&&section&&createPortal(<nav id="av-fly" ref={panel} className="av-fly" aria-label={section[1]}
      style={{left:fly.left,top:Math.max(8,Math.min(fly.top,window.innerHeight-68-section[2].length*46))}}
      onMouseEnter={cancel} onMouseLeave={defer} onBlur={e=>{if(e.relatedTarget&&!e.currentTarget.contains(e.relatedTarget))dismiss()}}>
      <div><b>{section[1]}</b><button type="button" aria-label="ปิดเมนูย่อย" onClick={()=>{dismiss();toggle.current?.focus()}}><XIcon size={18}/></button></div>
      {section[2].map(dest)}
    </nav>,root.current?.closest('[data-admin-v2]')||document.body)}
  </>
}
