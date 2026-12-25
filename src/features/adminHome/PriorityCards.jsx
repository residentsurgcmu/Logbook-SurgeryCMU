import React,{useEffect,useRef,useState} from 'react'
import './priority.css'
export default function PriorityCards({o,log,navigate,show}){
  const missing=o.rows.filter(p=>!p.rounds.length).length,c=o.counts
  const cards=[
    ['ประเมิน',missing?'ตรวจรายชื่อก่อนเปิดรอบ':'ติดตามการประเมิน', 'ยังไม่มีรอบ '+missing+' คน · ยังไม่ประกาศ '+c.monthly+' คน',missing+c.monthly,()=>navigate('monthly')],
    ...(log?[
      ['Logbook','ตรวจรายงาน RCST','ไม่มีรายงาน '+c.log+' คน · รายงาน 0 เคส '+c.zero+' คน',c.log+c.zero,()=>show(c.log?'log':c.zero?'zero':'cases')],
      ['Essential','ติดตาม Essential ของ R3–R4','ต้องตรวจยอดสะสม '+c.essential+' คน',c.essential,()=>show('essential')]]:[]),
    ['บัญชี','ตรวจบัญชีก่อนมอบหมาย','เปิดรายชื่อและตรวจสถานะบัญชีอาจารย์',0,()=>navigate('admin')]
  ]
  return <Deck key={cards.map(x=>x[0]+x[3]).join('/')} cards={cards}/>
}
function Deck({cards}){
  const first=Math.max(0,cards.findIndex(x=>x[3]>0))
  const [index,set]=useState(first),[auto,play]=useState(()=>!matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [over,hover]=useState(false),[visible,see]=useState(false)
  const root=useRef(null),start=useRef(null),n=cards.length
  useEffect(()=>{
    const observer=new IntersectionObserver(([e])=>see(e.isIntersecting))
    observer.observe(root.current)
    return ()=>observer.disconnect()
  },[])
  useEffect(()=>{
    if(!auto||over||!visible)return
    const t=setInterval(()=>{if(!document.hidden)set(i=>(i+1)%n)},8000)
    return ()=>clearInterval(t)
  },[auto,over,visible,n])
  const choose=i=>{play(false);set((i+n)%n)}
  const card=cards[index]
  return <section ref={root} aria-label="งานแนะนำ" className="fern-deck" style={{background:['#245942','#194f61','#654820','#4b446d'][index]}}
    onMouseEnter={()=>hover(true)} onMouseLeave={()=>hover(false)} onFocus={e=>{if(e.target.matches(':focus-visible'))play(false)}}
    onTouchStart={e=>{start.current=e.touches[0]}} onTouchEnd={e=>{
      if(!start.current)return
      const t=e.changedTouches[0],dx=t.clientX-start.current.clientX
      if(Math.abs(dx)>48&&Math.abs(dx)>Math.abs(t.clientY-start.current.clientY))choose(index+(dx<0?1:-1))
      start.current=null
    }}>
    <div>{cards.map(([label],i)=><button key={label} aria-pressed={i===index} onClick={()=>choose(i)}>{label}</button>)}</div>
    <article aria-live={auto?'off':'polite'}><strong>{card[1]}</strong><span>{card[2]}</span></article>
    <div><button onClick={card[4]}>เปิดงาน ›</button><button aria-label="ก่อนหน้า" onClick={()=>choose(index-1)}>‹</button>
    <button aria-label={auto?'หยุดเลื่อน':'เลื่อนอัตโนมัติ'} onClick={()=>play(!auto)}><svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16"><path fill="currentColor" d={auto?'M3 2h4v12H3zM9 2h4v12H9z':'M3 2l11 6-11 6z'}/></svg></button>
    <button aria-label="ถัดไป" onClick={()=>choose(index+1)}>›</button></div>
  </section>
}
