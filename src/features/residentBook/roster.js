// Lab-only local roster. Only the pinned data file and original G2 reference are accepted. Neither is executed.
export async function readStaffReference(file){
 if(!file || file.size>250000 || file.size<1) throw Error('reference size')
 const bytes=await file.arrayBuffer()
 const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('')
 const dataOnly=digest==='0e94acd0f1b40c402d84a93d8ada7aa27c0435d6abe3d4936b4696c6359a6b05'
 if(!dataOnly&&digest!=='5b664fba353c6c60c2796c979b2f5f2e89976e74a26853640eaf48fcdd938f50')throw Error('reference version')
 const lines=new TextDecoder('utf-8',{fatal:true}).decode(bytes).split(/\r?\n/)
 function literal(prefix){
   const found=lines.filter(line=>line.startsWith(prefix))
   if(found.length!==1)throw Error('reference missing')
   return JSON.parse(found[0].slice(prefix.length))
 }
 const {main,other}=dataOnly?JSON.parse(lines.join('')):{main:literal('const reference=').nteacher,other:literal('const catalog=')[2]}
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
