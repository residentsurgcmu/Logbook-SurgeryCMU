import React, { useEffect, useId, useLayoutEffect, useRef, useState } from "react";

export function CasePhotoViewer({ src, label, onRefresh, photos, startIndex = 0, canSave, onSave, onClose }) {
  const viewer = useRef(null);
  const viewport = useRef(null);
  const center = useRef(null);
  const title = useId();
  const [index, setIndex] = useState(startIndex);
  const [hand, setHand] = useState(true);
  const drag = useRef(null);
  const picture = photos?.[index];
  const photoSrc = photos ? picture?.url : src;
  const photoLabel = picture?.caption || (photos ? `ภาพที่ ${index + 1}` : label);
  const savedAngle = photos?.[startIndex]?.rotation_deg || 0;
  const [angle, setAngle] = useState(savedAngle);
  const [baseline, setBaseline] = useState(savedAngle);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  function selectPhoto(next) {
    const saved = photos?.[next]?.rotation_deg || 0;
    setAngle(saved);
    setBaseline(saved);
    setIndex(next);
    setMessage("");
  }
  async function save() {
    if (saving || !picture || !canSave?.(picture)) return;
    setSaving(true);
    try {
      await onSave(picture.id, baseline, angle);
      setBaseline(angle);
      setMessage("บันทึกมุมภาพแล้ว");
    } catch {
      setMessage("บันทึกไม่สำเร็จ กรุณาปิดรูปและโหลดรูปล่าสุดก่อนลองอีกครั้ง");
      onRefresh?.();
    } finally { setSaving(false); }
  }
  const [scale, setScale] = useState(1);
  const [failedSrc, setFailedSrc] = useState(null);

  useEffect(() => {
    const dialog = viewer.current;
    dialog.showModal();
    return () => { if (dialog.open) dialog.close(); };
  }, []);

  useLayoutEffect(() => {
    const frame = viewport.current;
    if (!frame || !center.current) return;
    const { x, y } = center.current;
    frame.scrollLeft = x * frame.scrollWidth - frame.clientWidth / 2;
    frame.scrollTop = y * frame.scrollHeight - frame.clientHeight / 2;
    center.current = null;
  }, [scale]);

  function close() {
    if (saving) return;
    viewer.current?.close();
    onClose();
  }

  function move(next) {
    if (saving || next < 0 || next >= photos.length) return;
    center.current = null;
    viewport.current?.scrollTo(0, 0);
    drag.current = null;
    setScale(1);
    selectPhoto(next);
    setFailedSrc(null);
  }

  function startPan(event) {
    if (!hand || scale <= 1 || event.button !== 0) return;
    const frame = event.currentTarget;
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, left: frame.scrollLeft, top: frame.scrollTop };
    frame.setPointerCapture(event.pointerId);
  }
  function pan(event) {
    const start = drag.current;
    if (start?.id !== event.pointerId) return;
    event.currentTarget.scrollTo(start.left + start.x - event.clientX, start.top + start.y - event.clientY);
  }

  function zoom(next) {
    const frame = viewport.current;
    if (next === scale || !frame) return;
    center.current = {
      x: (frame.scrollLeft + frame.clientWidth / 2) / frame.scrollWidth,
      y: (frame.scrollTop + frame.clientHeight / 2) / frame.scrollHeight,
    };
    setScale(next);
  }

  return <dialog ref={viewer} className="case-photo-dialog" aria-labelledby={title}
      onKeyDown={(event) => {
        if (event.key === "Escape") event.stopPropagation();
        if (photos?.length > 1 && event.target !== viewport.current && ["ArrowLeft", "ArrowRight"].includes(event.key)) {
          event.preventDefault();
          move(index + (event.key === "ArrowRight" ? 1 : -1));
        }
      }}
      onCancel={(event) => { event.preventDefault(); close(); }}>
      <div className="case-photo-layout">
        <div className="case-photo-title">
          <h3 id={title}>{photoLabel}</h3>
          <button type="button" className="secondary-button" onClick={close}>ปิดรูป</button>
        </div>
        <div className="case-photo-tools" role="group" aria-label="เครื่องมือดูภาพ">
          <button type="button" className="secondary-button" aria-label="ย่อรูป" disabled={scale === 1} onClick={() => zoom(scale - 0.5)}>−</button>
          <button type="button" className="secondary-button" onClick={() => zoom(1)}>พอดีจอ</button>
          <button type="button" className="secondary-button" aria-label="ขยายรูป" disabled={scale === 4} onClick={() => zoom(scale + 0.5)}>+</button>
          <button type="button" className="secondary-button" aria-pressed={hand && scale > 1} disabled={scale === 1} onClick={() => setHand(!hand)}>✋ ลากรูป</button>
          <button type="button" className="secondary-button" disabled={saving} aria-label="หมุนทวนเข็มนาฬิกา 90 องศา" onClick={() => { setMessage(""); setAngle(a => (a + 270) % 360); }}>↶ ทวนเข็ม</button>
          <button type="button" className="secondary-button" disabled={saving} aria-label="หมุนตามเข็มนาฬิกา 90 องศา" onClick={() => { setMessage(""); setAngle(a => (a + 90) % 360); }}>↷ ตามเข็ม</button>
          {canSave?.(picture) && <button type="button" className="primary-button" disabled={saving || angle === baseline} onClick={save}>{saving ? "กำลังบันทึก…" : "บันทึกมุมภาพ"}</button>}
          {message && <span role="status">{message}</span>}
          {photos?.length > 1 && <>
            <button type="button" className="secondary-button" aria-label="รูปก่อนหน้า" disabled={index === 0} onClick={() => move(index - 1)}>←</button>
            <span aria-live="polite">{index + 1} / {photos.length}</span>
            <button type="button" className="secondary-button" aria-label="รูปถัดไป" disabled={index === photos.length - 1} onClick={() => move(index + 1)}>→</button>
          </>}
          <output aria-live="polite">{scale === 1 ? "พอดีจอ" : `${scale * 100}%`}</output>
        </div>
        <div ref={viewport} className={`case-photo-viewport${hand && scale > 1 ? " case-photo-pan" : ""}`} tabIndex={0}
          onPointerDown={startPan} onPointerMove={pan} onLostPointerCapture={() => { drag.current = null; }} aria-label="พื้นที่ภาพ เลื่อนเพื่อดูส่วนที่ขยาย">
          {photoSrc && failedSrc !== photoSrc ? <div className="case-photo-canvas" style={{ "--case-photo-scale": scale }}>
            <img style={{ transform: `translate(-50%, -50%) rotate(${angle}deg)`, width: angle % 180 ? "100cqh" : "100%", height: angle % 180 ? "100cqw" : "100%" }} src={photoSrc} alt={photoLabel} draggable={false} onError={() => setFailedSrc(photoSrc)} />
          </div> : <div className="case-photo-unavailable">
            <p role="status">ไม่สามารถเปิดรูปได้</p>
            {onRefresh && <button type="button" className="secondary-button" onClick={() => { setFailedSrc(null); onRefresh(); }}>โหลดรูปล่าสุด</button>}
          </div>}
        </div>
      </div>
    </dialog>;
}

export default function CasePhoto({ src, label, onRefresh, photos, startIndex = 0, canSave, onSave }) {
  const [open, setOpen] = useState(false);
  const thumbnailAngle = photos?.[startIndex]?.rotation_deg || 0;
  return <>
    <button type="button" className={thumbnailAngle ? "case-photo-trigger rotated-thumb" : "case-photo-trigger"} aria-label={`ดูรูปใหญ่: ${label}`}
      onClick={() => setOpen(true)}>
      {src ? <img style={thumbnailAngle ? { transform: `translate(-50%, -50%) rotate(${thumbnailAngle}deg)`, width: thumbnailAngle % 180 ? "100cqh" : "100%", height: thumbnailAngle % 180 ? "100cqw" : "100%" } : undefined} src={src} alt={label} /> : <span className="case-media-empty">โหลดภาพไม่สำเร็จ · เปิดเพื่อลองใหม่</span>}
    </button>
    {open && <CasePhotoViewer src={src} label={label} photos={photos} startIndex={startIndex}
      canSave={canSave} onSave={onSave} onRefresh={onRefresh} onClose={() => setOpen(false)} />}
  </>;
}
