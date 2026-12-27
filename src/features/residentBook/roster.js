// Only accept the pinned data-only reference, never executable script content.
export async function readStaffReference(file){
 if(!file || file.size>250000 || file.size<1) throw Error('reference size')
 const bytes=await file.arrayBuffer()
 const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('')
 const dataOnly=digest==='0e94acd0f1b40c402d84a93d8ada7aa27c0435d6abe3d4936b4696c6359a6b05'
 if(!dataOnly)throw Error('reference version')
 const {main,other}=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes))
 delete main['']
 const normalize=s=>s.normalize('NFC').replace(/\s+/gu,' ').trim()
 function entries(group,size){
   if(Object.keys(group).length!==size)throw Error('reference count')
   return Object.entries(group).map(([id,label])=>{
     if(!/^(0|[1-9]\d*)$/.test(id)||typeof label!=='string'||!normalize(label))throw Error('invalid option')
     const name=normalize(label)
     const repeated=group===other||Object.values(group).filter(v=>normalize(v)===name).length>1
     return {code:Number(id),name,display:repeated?name+' · #'+id:name}
   })
 }
 return {main:entries(main,73),other:entries(other,68)}
}
