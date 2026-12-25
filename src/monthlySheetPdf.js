import { monthlyGroups, sections, redFlagLabels, scoreMeanings } from "./monthlyAssessment.js";
import { dayLabel, flagCode, incidentList, signedLabel } from "./monthlySheet.js";
import { downloadBlob, wrapText } from "./residentExport.js";

const A4 = [595.28, 841.89];
const left = 35, right = A4[0] - left, width = right - left;

async function asset(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error("ASSET");
  return response.arrayBuffer();
}

// Each file describes a single signed response. Unit averages and published decisions
// belong to the review workflow and cannot be inferred from an individual's scores.
export async function createMonthlySheetPdf(sheet, context) {
  if (!context.signedAt) throw new Error("UNSIGNED");
  const [lib, fontkit, fontFile, markFile] = await Promise.all([
    import("pdf-lib"), import("@pdf-lib/fontkit"), asset("/fonts/NotoSansThai.ttf"), asset("/rc-relay-v1-152.png"),
  ]);
  const {PDFDocument, rgb} = lib;
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit.default);
  const font = await pdf.embedFont(fontFile, {subset: true});
  const logo = await pdf.embedPng(markFile);
  pdf.setTitle("Resident Corner · ใบประเมินผลการปฏิบัติงานประจำเดือน");
  pdf.setAuthor("Resident Corner · Surgery CMU");
  const green = rgb(.11,.28,.21), ink = rgb(.12,.19,.16), secondary = rgb(.29,.39,.32);
  const pale = rgb(.91,.95,.91), line = rgb(.80,.85,.80), white = rgb(1,1,1);
  const warning = rgb(.98,.95,.88);
  let page, y;
  const write = (value, x, top, size = 9.5, color = ink) => {
    page.drawText(String(value), {x, y: A4[1] - top - size, size, font, color});
  };
  const rect = (x, top, w, h, color) => page.drawRectangle({x, y: A4[1]-top-h, width:w, height:h, color});
  const rule = (top, x = left, w = width) => rect(x,top,w,.5,line);
  function lines(value, size, w, max = Infinity) {
    const result = wrapText(value, font, size, w);
    if (result.length <= max) return result;
    const visible = result.slice(0,max);
    // Leave the last line inside its column, even for an unbroken name.
    const head = visible[max - 1];
    const room = w - font.widthOfTextAtSize("…",size);
    visible[max-1] = wrapText(head,font,size,room)[0].trimEnd() + "…";
    return visible;
  }
  function startPage(n) {
    page = pdf.addPage(A4);
    page.drawImage(logo,{x:left,y:A4[1]-54,width:24,height:24});
    write("Resident Corner",left+31,29,12,green);
    write("ภาควิชาศัลยศาสตร์ มหาวิทยาลัยเชียงใหม่",left+31,44,7.8,secondary);
    rule(62);
    rule(798);
    write(lines("สำเนาผู้ประเมินและฝ่ายการศึกษา · "+context.resident+" · "+context.monthLabel,8,width-40,1)[0],left,806,8,secondary);
    write(context.kind === "accept" ? String(n) : n+" / 2",right-24,806,8,secondary);
    y = 72;
  }
  function band(title, detail = "", fill = pale) {
    rect(left,y,width,20,fill); write(title,left+6,y+3,10,green);
    if (detail) write(detail,right-6-font.widthOfTextAtSize(detail,9),y+4,9,green);
    y += 20;
  }
  function field(label, value, x, top, w) {
    write(label,x,top,8,secondary);
    const content = lines(value,9.7,w,3);
    content.forEach((s,i) => write(s,x,top+12+i*13,9.7));
    return 15 + content.length*13;
  }
  function rowText(label,value) {
    const parts = lines(label,9.5,width-100);
    parts.forEach((s,i) => write(s,left+6,y+4+i*13,9.5));
    write(value,right-55,y+4,9.5,green);
    y += 9 + 13*parts.length;
    rule(y);
  }
  function signature(top) {
    const stamp = signedLabel(context.signedAt);
    rule(top);
    write(context.kind === "accept" ? "เซ็นชื่อรับรองคะแนนเฉลี่ย" : "เซ็นชื่อโดยผู้ประเมิน",left,top+6,8.5,secondary);
    lines(context.evaluator,10.2,175,2).forEach((s,i) => write(s,left,top+20+i*14,10.2,green));
    write(stamp,right-font.widthOfTextAtSize(stamp,9),top+20,9,secondary);
    if (!context.ink) return;
    for (const stroke of context.ink) {
      for (let i=1; i<stroke.length; i++) {
        const position = ([x,y]) => ({x:left+186+x*.14, y:A4[1]-top-2-y*.14});
        page.drawLine({start:position(stroke[i-1]),end:position(stroke[i]),thickness:1.15,color:ink});
      }
    }
  }
  if (context.kind === "accept") {
    pdf.setTitle("Resident Corner · ใบรับรองคะแนนเฉลี่ยของหน่วย");
    startPage(1);
    write("ใบรับรองคะแนนเฉลี่ยของหน่วย",left,y,20,green); y+=40;
    y+=Math.max(field("แพทย์ประจำบ้าน",context.resident,left,y,width/2-12),
      field("หน่วย / เดือน",context.institution+" · "+context.monthLabel,left+width/2,y,width/2-10))+12;
    band("มติของหน่วย","ฉบับที่ "+context.revision);
    let pageNumber=1;
    function paragraph(value) {
      for (const line of lines(value,10,width-12)) {
        if (y>740) startPage(++pageNumber);
        write(line,left+4,y+4,10); y+=15;
      }
      y+=8;
    }
    paragraph(sheet.outcome); paragraph(sheet.reason);
    if (sheet.feedback) paragraph(sheet.feedback);
    sections.forEach((section,g) => {
      const scores=sheet.item_means.slice(section.start,section.end).map(n=>Number(n).toFixed(2));
      paragraph((g+1)+". "+section.title+" · "+scores.join(" / "));
    });
    paragraph("Logbook และ operative note · "+sheet.logs.join(" / "));
    if (y>730) startPage(++pageNumber);
    signature(y+12);
    return new Blob([await pdf.save()], {type:"application/pdf"});
  }
  const period = context.start && context.end ? dayLabel(context.start) + " – " + dayLabel(context.end) : context.monthLabel;
  startPage(1);
  write((context.external ? "Elective ต่างสถาบัน" : "การประเมินภายในหน่วย") + " · " + context.monthLabel,left,y,9,secondary);
  write("ใบประเมินผลการปฏิบัติงานประจำเดือน",left,y+17,21,green);
  y += 53;
  const half = width/2;
  y += Math.max(field("แพทย์ประจำบ้าน",context.resident,left,y,half-12),field("ผู้ประเมิน",context.evaluator,left+half,y,half-10));
  y += Math.max(field("หน่วย / สถาบัน",context.institution,left,y,half-12),field("ช่วงปฏิบัติงาน",period,left+half,y,half-10)) + 5;
  const scoreX = n => right-93+(n-1)*20;
  rect(left,y,width,20,green); write("คะแนนรายข้อ",left+6,y+3,11,white);
  for (let n=1;n<=5;n++) write(n,scoreX(n),y+3,10,white);
  y += 20;
  for (const [g, section] of sections.entries()) {
    const total = sheet.scores.slice(section.start,section.end).reduce((a,b) => a+b,0);
    band((g+1)+". "+section.title, total+" / "+(section.items.length*5)+" · "+(total>=section.min?"ผ่านเกณฑ์":"ต่ำกว่าเกณฑ์")+" (ขั้นต่ำ "+section.min+")");
    section.items.forEach(([label, detail], j) => {
      const score = sheet.scores[section.start+j];
      const name = label + (detail ? " ("+detail+")" : "");
      const parts = lines(name,9,width-128);
      write((g+1)+"."+(j+1),left+4,y+2.8,8,secondary);
      parts.forEach((s,k) => write(s,left+27,y+3+k*12,9));
      const h = Math.max(18.2,parts.length*12+6);
      for(let n=1;n<=5;n++) {
        if (n===score) rect(scoreX(n)-3,y+(h-13)/2,12,13,green);
        write(n===score?n:"·",scoreX(n),y+(h-12)/2,8.7,n===score?white:secondary);
      }
      y += h; rule(y);
    });
  }
  y += 8;
  const legend = scoreMeanings.map((v,i) => (i+1)+" "+v).join("   ·   ");
  lines(legend,8,width).forEach(s => {write(s,left,y,8,secondary); y += 12;});
  startPage(2);
  write(lines(context.resident+" · "+context.monthLabel,9,width,1)[0],left,y,9,secondary); y += 17;
  write("เอกสาร เหตุการณ์ และการเซ็นชื่อ",left,y,18,green); y += 32;
  band("5. Logbook และ operative note");
  monthlyGroups[4].items.forEach(([label],i) => rowText("5."+(i+1)+"  "+label,sheet.logs[i]));
  y += 8;
  band("6. การมาปฏิบัติงานและ Red flag","ขาดงานโดยไม่ลา "+sheet.absent_days+" วัน");
  write("หากพบข้อใด ให้บันทึกวันที่และเหตุการณ์ และส่งคณะกรรมการพิจารณาโดยไม่ขึ้นกับคะแนนรวม",left+4,y+4,9,secondary);
  y += 21;
  redFlagLabels.forEach((label,i) => {
    const code = flagCode(i), checked = Boolean(sheet.evidence?.flags?.[code]);
    const parts = lines(label,9.3,width-52);
    const h = parts.length*13+9;
    if (checked) rect(left,y,width,h,warning);
    page.drawRectangle({x:left+4,y:A4[1]-y-13,width:8,height:8,borderWidth:.8,borderColor:green,color:checked?green:white});
    if (checked) {
      const yy=A4[1]-y-9;
      page.drawLine({start:{x:left+5,y:yy},end:{x:left+7,y:yy-2},thickness:1,color:white});
      page.drawLine({start:{x:left+7,y:yy-2},end:{x:left+11,y:yy+2},thickness:1,color:white});
    }
    write(code,left+17,y+2,9,green);
    parts.forEach((s,j) => write(s,left+42,y+2+j*13,9.3));
    y += h; rule(y);
  });
  y += 9;
  const notes = incidentList(sheet);
  const notesText = notes.map(n => [n.label,n.number,n.date && dayLabel(n.date),n.text].filter(Boolean).join(" · "));
  const allNarratives = [
    ...notesText,
    "จุดเด่น · "+(sheet.evidence?.strength || "ไม่ได้ระบุ"),
    "สิ่งที่ต้องพัฒนา · "+(sheet.evidence?.growth || "ไม่ได้ระบุ"),
  ];
  const blocks = allNarratives.map(text => lines(text,9.5,width-12));
  const available = Math.floor((650-y-26)/13);
  const overflow = blocks.reduce((n,b) => n+b.length,0) > available;
  band("บันทึกเหตุการณ์และความเห็น");
  if (overflow) {
    const codes = [...new Set(notes.map(n => n.number || n.label))].join(", ");
    if (notes.length) lines("บันทึก "+notes.length+" รายการ · "+codes,9.5,width-10).forEach(s => {write(s,left+4,y+4); y+=13;});
    const budget = Math.max(3,Math.floor((638-y)/13));
    const excerpt = allNarratives.map(t => lines(t,9.5,width-12,Math.max(1,Math.floor(budget/allNarratives.length))));
    excerpt.flat().slice(0,budget).forEach(s => {write(s,left+5,y+3); y+=13;});
    write("รายละเอียดฉบับเต็มอยู่ในไฟล์แนบ monthly-notes.txt ภายใน PDF และในใบที่เซ็นชื่อ",left+4,y+6,8.6,secondary);
    y += 25;
    await pdf.attach(new TextEncoder().encode("\uFEFF"+allNarratives.join("\n\n")),"monthly-notes.txt",
      {mimeType:"text/plain",description:"Complete evaluator observations and comments"});
  } else {
    blocks.forEach(block => {block.forEach(s => {write(s,left+5,y+3);y+=13;});});
    y+=6;
  }
  y = Math.max(555,y+20);
  const status = sheet.red_flag ? "รอคณะกรรมการพิจารณา" : (context.outcome || "รอพิจารณาผลประจำเดือน");
  rect(left,y,width,55,sheet.red_flag?warning:pale);
  write("สถานะผลประจำเดือน",left+8,y+4,8.4,secondary);
  write(status,left+8,y+16,14,green);
  const phase = context.stage === "published" ? "ประกาศผลใน My Space แล้ว"
    : sheet.red_flag ? "พักการประกาศผลจนกว่าคณะกรรมการจะพิจารณา"
    : context.outcome ? "มีมติแล้ว · รอประกาศใน My Space" : "ใบที่เซ็นชื่อนี้ยังไม่ใช่การประกาศผลให้แพทย์ประจำบ้าน";
  write(phase,left+8,y+37,8.6,secondary);
  y += 65;
  signature(y);
  return new Blob([await pdf.save()], {type:"application/pdf"});
}

export async function downloadMonthlySheetPdf(sheet, context) {
  const blob = await createMonthlySheetPdf(sheet, context);
  const month = String(context.month || "").slice(0,7);
  downloadBlob(blob, (context.kind === "accept" ? "RC-Monthly-Endorsement-" : "RC-Monthly-") + month + ".pdf");
}
