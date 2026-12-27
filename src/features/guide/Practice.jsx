import React, { useLayoutEffect, useRef, useState } from "react";

// These are self-contained illustrations. No live form, account data or signature is mounted.
const tours = {
  request: [
    { section: "ขอประเมิน", hint: "เลือกแบบให้ตรงกับกิจกรรมที่ทำ", action: "แบบประเมิน", detail: "EPA / PBA  ▾" },
    { section: "ขอประเมิน", hint: "ตรวจชื่ออาจารย์ที่จะได้รับคำขอ", action: "Staff ผู้ประเมิน", detail: "อาจารย์ตัวอย่าง  ▾" },
    { section: "ข้อมูลกิจกรรม", hint: "ระบุกิจกรรมและวันที่ เว้นข้อมูลระบุตัวผู้ป่วย ถ้ามีแบบประเมินตนเองให้กรอกครบ", action: "ข้อมูลกิจกรรม", detail: "กิจกรรมตัวอย่าง · วันนี้" },
    { section: "ตรวจคำขอ", hint: "ทวนแบบประเมินและชื่ออาจารย์ก่อนส่ง", action: "ส่งให้ Staff ประเมิน" },
  ],
  pending: [
    { section: "รอประเมิน", hint: "เลือกคำขอจากคิว หรือสแกน QR ของ Resident เพื่อค้นหา", action: "เปิดประเมิน" },
    { section: "ตรวจคำขอ", hint: "ตรวจชื่อ Resident แบบประเมิน และกิจกรรมก่อนให้คะแนน", action: "ข้อมูลกิจกรรม", detail: "Resident ตัวอย่าง · EPA" },
    { section: "ประเมิน EPA / PBA", hint: "ให้คะแนนและเขียนข้อเสนอแนะ จากนั้นเปิดหน้าตรวจทาน", action: "ลงนามและบันทึกผล" },
    { section: "ตรวจผลก่อนลงนาม", hint: "ตรวจชื่อและผลอีกครั้ง ในหน้าจริงปุ่มนี้จะส่งผล", action: "ยืนยันลงนาม" },
  ],
  monthly: [
    { section: "ประเมินรายเดือน", hint: "ตรวจชื่อผู้รับการประเมิน เดือน และหน่วยบนบัตรนี้ก่อนเลือกทางเข้าใบประเมิน", action: "Resident ตัวอย่าง", detail: "ธันวาคม · Upper GI", identity: true },
    { section: "ประเมินรายเดือน", hint: "ถ้าต้องการตรวจ Logbook ก่อน ให้กดทางลัดนี้ได้เลยโดยไม่ต้องกด “เริ่มประเมิน”", action: "ไปหมวด 5 · Logbook" },
    { section: "หมวด 5 · เอกสาร", hint: "ตรวจเดือนก่อนเปิดครั้งแรก ระบบจะเก็บรายงานชุดนี้กับใบประเมิน", action: "ดู Logbook" },
    { section: "Logbook · RCST", hint: "ดูจำนวนและบทบาทในแต่ละเคส แล้วกลับไปกรอกผลตรวจ", action: "กลับไปประเมินหมวด 5" },
    { section: "หมวด 5 · เอกสาร", hint: "ตรวจ Logbook และ operative note แยกกัน หากไม่มีรายงานให้ติดต่อฝ่ายการศึกษา", action: "หมวดถัดไป →" },
    { section: "หมวด 6", hint: "ตรวจว่ากรอกครบทั้ง 6 หมวดแล้ว หากข้ามหมวด 1–4 ให้ย้อนกลับไปให้คะแนนก่อนตรวจทาน", action: "ตรวจทานก่อนเซ็นชื่อ" },
    { section: "ตรวจทาน", hint: "เลือกวิธีเซ็นชื่อและตรวจเอกสารอีกครั้ง", action: "เซ็นชื่อยืนยันใบของฉัน" },
    { section: "เซ็นชื่อ", hint: "เมื่อพร้อมส่งจึงยืนยัน ในหน้าจริงจะบันทึกลายเซ็น", action: "ยืนยันเซ็นชื่อใบนี้" },
  ],
};

export function hasTour(role, id) {
  return role === "resident" ? id === "request" : role === "staff" && (id === "pending" || id === "monthly");
}

export default function Practice({ topic, back, open, offline }) {
  const [step, setStep] = useState(0);
  const [locked, setLocked] = useState(false);
  const heading = useRef(null);
  const frames = tours[topic.id];
  const frame = frames[step];

  // A second tap at the same position must not skip a step or open a real form.
  useLayoutEffect(() => {
    if (!locked) return;
    const timer = setTimeout(() => setLocked(false), 300);
    return () => clearTimeout(timer);
  }, [locked]);

  useLayoutEffect(() => {
    heading.current.focus({ preventScroll: true });
    heading.current.parentElement.scrollTop = 0;
  }, [step]);

  function next() {
    if (locked) return;
    setLocked(true);
    setStep(step + 1);
  }

  return (
    <section className="rc-practice">
      <h3 tabIndex={-1} ref={heading}>{topic.title}</h3>
      <small>โหมดฝึก · ไม่ส่งข้อมูลจริง</small>
      <div className="rc-meter" aria-hidden="true">
        {frames.map((_, index) => <i key={index} data-on={index <= step} />)}
      </div>
      {frame ? (
        <div key={step} aria-live="polite">
          <b>ขั้นที่ {step + 1} จาก {frames.length}</b>
          <p>{frame.hint}</p>
          <div className="rc-frame">
            <small>RC　 /　 {frame.section}</small>
            {!frame.identity && <>
            <strong>{topic.id === "request" ? "อาจารย์ตัวอย่าง" : "Resident ตัวอย่าง"}</strong>
            <span>{frame.section === "Logbook · RCST" ? "ทั้งหมด　/　Surgeon　/　Assistant"
              : topic.id === "monthly" ? "ธันวาคม · Upper GI" : "EPA / PBA　·　กิจกรรมตัวอย่าง"}</span>
            </>}
            <button type="button" className="rc-guide-primary" disabled={locked} onClick={next}>
              {frame.action}{frame.detail && <span>{frame.detail}</span>}
            </button>
          </div>
          <p className="rc-hint">แตะส่วนที่เน้นเพื่อไปต่อ</p>
        </div>
      ) : (
        <div role="status">
          <h3>ฝึกครบแล้ว</h3>
          <p>{topic.id === "request" ? "ถ้าอาจารย์อยู่ด้วย เปิด “QR ของฉัน” เพื่อให้อาจารย์สแกนหาคำขอได้"
            : "การฝึกนี้ไม่ได้บันทึกคะแนนหรือลายเซ็น"}</p>
          <button type="button" className="rc-guide-primary" disabled={locked} onClick={() => open(topic.id)}>
            {offline ? "จบการฝึก" : "ไปหน้าทำงานจริง"}
          </button>
          <button type="button" disabled={locked} onClick={() => setStep(0)}>ฝึกอีกครั้ง</button>
        </div>
      )}
      <div className="rc-guide-actions">
        {step > 0 && <button type="button" onClick={() => setStep(step - 1)}>ย้อนกลับ</button>}
        <button type="button" onClick={back}>กลับไปเลือกหัวข้อ</button>
      </div>
    </section>
  );
}
