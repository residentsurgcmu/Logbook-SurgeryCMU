export const items = [
  'การออกตรวจผู้ป่วยนอก','การเข้าช่วยผ่าตัด','การอยู่เวรและรับปรึกษา','การเข้าร่วมประชุม','ความเข้าใจปัญหาของผู้ป่วย','ความใฝ่รู้','การแต่งกาย','ความตรงต่อเวลา',
  'มนุษยสัมพันธ์และการทำงานเป็นทีม','การสอนและให้คำปรึกษา','กิริยามารยาทและวุฒิภาวะ','การสื่อสารกับผู้ป่วยและญาติ',
  'ทักษะในการทำหัตถการ','ความเข้าใจขั้นตอนการผ่าตัด','การตัดสินใจรักษาและรายงานอาจารย์','การรายงานและรวบรวมข้อมูล','การบันทึกเวชระเบียน','การดูแลก่อนและหลังผ่าตัด',
  'ความรู้ทางทฤษฎี','การประยุกต์ความรู้'
];
export const sections = [
  { title: 'ความรับผิดชอบและเจตคติ', start: 0, end: 8 },
  { title: 'การสื่อสารและมนุษยสัมพันธ์', start: 8, end: 12 },
  { title: 'การดูแลผู้ป่วยและทักษะทางคลินิก', start: 12, end: 18 },
  { title: 'ความรู้ทางวิชาการ', start: 18, end: 20 },
];
export const documentLabels = ['Logbook','Logbook และ operative note'];
export const documentScale = new Map([['ไม่ทำ',0],['ไม่ครบ',50],['ครบ',100]]);
const dimensions = [
  ['ความรับผิดชอบ',[0,1,2,3,4,7]],['เจตคติ',[5,6]],['การสื่อสาร',[9,11]],
  ['มนุษยสัมพันธ์',[8,10]],['การดูแลผู้ป่วย',[14,15,16,17]],['ทักษะทางคลินิก',[12,13]],['ความรู้ทางวิชาการ',[18,19]]
];
export function monthlyGraph(row) {
  const points = dimensions.map(([label,indices]) => {
    const values = indices.map(i => {
      const score = row.item_means?.[i];
      return typeof score === 'string' && score.trim() !== '' ? Number(score) : score;
    });
    const valid = values.every(v=>Number.isFinite(v) && v>=1 && v<=5);
    return {label,value:valid ? 20*values.reduce((a,b)=>a+b,0)/values.length : null};
  });
  return points.concat(documentLabels.map((label,i)=>({label,status:row.logs?.[i],value:documentScale.get(row.logs?.[i]) ?? null})));
}
