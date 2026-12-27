import React,{useRef,useState,useLayoutEffect} from 'react'
import {useDraftGuard} from '../ActionDialog'
import {supabase} from '../../supabase'
import {rosterChannel} from './rosterChannel'
import {mountGuide} from './guide'
import markup from './guide.txt?raw'
import layout from './layout.txt?raw'
import spreadsheet from './sheetjs-ce-0.20.3.txt?raw'
import logic from './assistant.txt?raw'

import rosterLoader from './roster.js?raw'
const directory={}
const prelude=`
function ask(message,info=false){
 const d=document.querySelector('#choice')
 d.querySelector('p').textContent=message
 d.querySelector('[value=no]').hidden=info
 d.returnValue=''
 d.querySelectorAll('button').forEach(b=>b.onclick=()=>d.close(b.value))
 d.showModal()
 return new Promise(done=>d.onclose=()=>done(d.returnValue==='yes'))
}
function inform(message){return ask(message,true)}
function signal(kind){parent.postMessage('resident-book:'+kind,'*')}
`
const bridge=`
let wasDirty=false
new MutationObserver(()=>{
 const dirty=V.hasWork()
 if(wasDirty!==dirty){wasDirty=dirty;signal(dirty?'dirty':'clean')}
}).observe(document.body,{subtree:true,childList:true,characterData:true})
addEventListener('message',e=>{
 if(e.source===parent&&e.data==='pause'&&!document.querySelector('dialog[open]')) V.pause()
})
signal('ready')
`
const tag=js=>'<script>'+js.replace(/<\/script/gi,'<\\/script')+'</script>'
export const source=layout+tag('const directory='+JSON.stringify(directory).replaceAll('<','\\u003c')+';'+prelude)+tag(spreadsheet)+tag(rosterLoader.replace('export async','async'))+tag(logic+'\n'+bridge)+'</html>'
export default function Assistant({accountId,exitState,bookPause,reveal}){
 const frame=useRef(null),host=useRef(null)
 const [guide,show]=useState(false)
 useLayoutEffect(()=>{
  if(guide)return mountGuide(host.current,markup,()=>{show(false);requestAnimationFrame(()=>frame.current?.scrollIntoView({block:'start'}))})
 },[guide])
 const [version,reset]=useState(0),[dirty,mark]=useState(false)
 useLayoutEffect(()=>rosterChannel(frame.current,accountId,supabase),[accountId,version])
 useDraftGuard(exitState,'residentBook',dirty)
 useLayoutEffect(()=>{
  function receive(e){
   if(e.source!==frame.current?.contentWindow||e.origin!=='null')return
   if(e.data==='resident-book:guide')show(true)
   if(e.data==='resident-book:dirty')mark(true)
   if(e.data==='resident-book:clean')mark(false)
   if(e.data==='resident-book:clear'){mark(false);reset(n=>n+1)}
  }
  function clearCached(e){if(e.persisted){mark(false);reset(n=>n+1)}}
  window.addEventListener('message',receive)
  window.addEventListener('pageshow',clearCached)
  bookPause.current=()=>{show(false);reveal();requestAnimationFrame(()=>frame.current?.contentWindow.postMessage('pause','*'))}
  return ()=>{window.removeEventListener('message',receive);window.removeEventListener('pageshow',clearCached);bookPause.current=null}
 },[bookPause,reveal])
 return <>{guide && <div ref={host}/>}<div hidden={guide}><iframe title="Logbook Assistant" ref={frame} key={version} sandbox="allow-scripts allow-downloads" referrerPolicy="no-referrer" srcDoc={source} style={{scrollMarginTop:'calc(96px + env(safe-area-inset-top,0px))',width:'100%',height:'max(520px,75dvh)',border:0,display:'block'}}/></div></>
}
