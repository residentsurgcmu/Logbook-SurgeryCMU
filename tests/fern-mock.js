const units=['UGI','HNB','Colo','HBP-LT','Trauma','Vas','Chest','Peds'];
const repeat=ns=>ns.flatMap((n,i)=>Array(n).fill(units[i]));
const rotation=[...repeat([4,3,4,4,5,3,2,1]),...'Anes ICU Neuro CVT Plastic Urology Free Free Other Other Fix'.split(' ')];
const residents=rotation.map((unit,i)=>({id:'r'+i,role:'resident',name:'แพทย์ตัวอย่าง '+(i+1),year:i%4+1}));
export const sample="แพทย์\tDec '26\n"+residents.map((r,i)=>r.name+'\t'+rotation[i]).join('\n');
const staff=repeat([4,4,3,3,4,2,1,1]).map((unit,i)=>({id:'s'+i,name:'อาจารย์ '+(i+1),unit,role:'staff',account:[10,12,13,17,19].includes(i)?'new':[16,21].includes(i)?'check':'ready'}));
const opened={};
export const supabase={
 from:()=>({select:()=>({eq:()=>({maybeSingle:async()=>({})})})}),
 async rpc(key,{p_month,p_batch}={}){
 if(key==='rc_monthly_workspace')return {data:{rounds:[],people:[]}};
 if(key!=='rc_monthly_opening')throw Error();
 const records=opened[p_month]??=[];
 for(const r of p_batch||[]){
 if(records.some(x=>x.resident===r.resident))throw Error();
 records.push({...r,id:r.resident,signed:[]});
 }
 const people=residents.map((r,i)=>({...r,report:p_month==='2026-12-01'&&!(location.hash==='#missing'&&i===1)?{id:i+1,at:'2026-12-23T04:09Z',imported:'2026-12-23T07:03Z',found:i<10?i===0?19:12:0,missing:0}:null}));
 return {data:{opened:[...records],created:p_batch?.length,canRead:true,people:[...people,...staff,{id:'fern',name:'Fern · ฝ่ายการศึกษา',role:'admin'}]}};
 }};
