export const unitKey = value => ({
  UGI:'Upper GI', Upper:'Upper GI', Vas:'Vascular', Peds:'Ped', 'HBP-LT':'HBP', HNB:'B&E'
})[value] || value;
export const automatic = ['Upper GI','B&E','Chest','Colo','HBP','Ped','Trauma','Vascular'];
const clean = name => name.normalize('NFC').replace(/^(นพ\.|พญ\.|น\.พ\.|พ\.ญ\.)\s*/,'').trim().replace(/\s+/g,' ');
const english = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
// Paste from the by-year view. Never infer a month from column position.
export function readRotation(text,month,people){
  const [year,m]=month.split('-');
  const header = english[Number(m)-1]+" '"+year.slice(-2);
  let index=-1, matches=0, skipped=0, found=new Map();
  const residents=people.filter(p=>p.role==='resident');
  for(const line of text.split(/\r?\n/)){
    const cells=line.split('\t').map(c=>c.trim());
    if(cells.length<2) continue;
    if(cells[0]==='แพทย์'){
      index=cells.findIndex(h=>h.replace('’',"'")===header);
      continue;
    }
    if(index<1) continue;
    const name=clean(cells[0]);
    const choices=residents.filter(p=>clean(p.name)===name || clean(p.name).split(' ')[0]===name || (p.alias&&clean(p.alias)===name));
    if(choices.length!==1){skipped++;continue}
    const id=choices[0].id, src=cells[index]||'';
    if(found.has(id)) found.set(id,'');
    else found.set(id,src);
  }
  const rows=residents.map(p=>{
    const src=found.get(p.id)||'', unit=unitKey(src);
    if(src)matches++;
    return {...p,src,unit:automatic.includes(unit)?unit:''};
  });
  if(!matches) throw Error('ไม่พบข้อมูลเดือนนี้ กรุณาคัดลอกตารางพร้อมหัวเดือนและชื่อแพทย์');
  return {rows,skipped};
}
