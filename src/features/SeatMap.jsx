import Meeting,{Overview} from "./Meeting";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ENDED_NOTE, MODERATOR_ZONE, REAR_ZONE_INFO, SEAT_POLL_MS, ZONE_INFO, bangkokHm, canManageSeats, canPickSeat, canReviewRequests, hasOnlyPastSeatSessions, pickDefaultSession, seatCell, seatErrorMessage, serverOffsetMs, shouldPoll,
} from "../seatMap";
import {
  certifySeatMap, confirmSeat, holdSeat, listSeatSessions, loadMySeatEvents, loadSeatMap, moveToReserveArea, releaseSeat,
  listSeatRequests, reportUrgentDuty, requestSeatCorrection, reviewSeatRequest, staffReleaseSeat, staffSetSeat,
} from "../seatMapApi";
import { Modal, CorrectionDialog, DesktopRoom, HistoryTab, HoldDialog, ManageDialog, MiniRoom, PeopleTab, PersonalCard, RequestList, UrgentDialog, ZoneGrid } from "./SeatMapViews";
import RoomEntry from "../roomView/RoomEntry";
import { fits } from "../roomView/model";
import SeatMap3DGate from "./SeatMap3DGate";

const thaiDate = (iso) => new Intl.DateTimeFormat("th-TH", { dateStyle: "full", timeZone: "Asia/Bangkok" }).format(new Date(iso));
const TABS = [["map", "ผังที่นั่ง"], ["people", "ผู้เข้าร่วม"], ["history", "ประวัติของฉัน"]];

// Shown on the "เช็คชื่อประชุม" page for every session that has a seat map. Renders nothing when there is none and also
// nothing when the session list cannot be loaded (the page works without it); only refresh() failures show a message.
export function SeatMapPanel({ user, refreshKey = "", checkedInSessionId = "", jump=0, onStatus }) {
  const [sessions, setSessions] = useState(null);
  const [sessionId, setSessionId] = useState("");
  const [explore, exploring] = useState(false),
    [selected, select] = useState(""),
    [target, assign] = useState(null);
  useEffect(() => {
    if (!jump) return;
    setTab("map");
    setManageSeats(false);
    exploring(false);
    assign(null);
    select("");
    requestAnimationFrame(() => document.querySelector(".seatmap-tabs")?.scrollIntoView({ block: "start" }));
  }, [jump]);
  const [map, setMap] = useState(null);
  const [showPastRooms, setShowPastRooms] = useState(false);
  const [offsetMs, setOffsetMs] = useState(0);
  const [error, setError] = useState("");
  const [loadError, setLoadError] = useState("");
  const [notice, setNotice] = useState("");
  useEffect(()=>{if(!notice)return;const id=setTimeout(()=>setNotice(''),3200);return ()=>clearTimeout(id)},[notice]);
  const [dialogError, setDialogError] = useState("");
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState("map");
  const [manageSeats, setManageSeats] = useState(false);
  const [view, setView] = useState("2d");
  const [note3d, setNote3d] = useState("");
  const [zone, setZone] = useState("L");
  const [dialog, setDialog] = useState(null);
  const [history, setHistory] = useState(null);
  const [requests, setRequests] = useState(null);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const mounted = useRef(true);
  const ticket = useRef(0);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);

  const listTicket = useRef(0);
  const loadSessions = useCallback(async () => {
    const call=++listTicket.current;
    try {
      const list = await listSeatSessions();
      if (!mounted.current || call!==listTicket.current) return;
      const now = Date.now();
      const joined = list.find(({ session_id }) => session_id === checkedInSessionId);
      const visible = checkedInSessionId ? (joined ? [joined] : []) : list;
      setSessions(visible);
      setSessionId((previous) => {
        const preferred = checkedInSessionId || previous;
        return pickDefaultSession(visible, now, preferred);
      });
    } catch (nextError) {
      if (mounted.current) setSessions([]);
    }
  }, [checkedInSessionId]);

  const refresh = useCallback(async (id) => {
    if (!id) return;
    const mine = ++ticket.current;
    try {
      const requestedAt = Date.now();
      const next = await loadSeatMap(id);
      if (!mounted.current || mine !== ticket.current) return;
      setMap(next);
      setOffsetMs(serverOffsetMs(next, requestedAt));
      if (next.me.role === "staff") {
        try { const rows = await listSeatRequests(id); if (mounted.current && mine === ticket.current) setRequests(rows); } catch { if(mounted.current && mine===ticket.current)setRequests(null) }
      }
      setLoadError("");
    } catch (nextError) {
      if (mounted.current && mine === ticket.current) setLoadError(seatErrorMessage(nextError));
    }
  }, []);

  useEffect(() => { loadSessions(); }, [refreshKey, loadSessions]);
  useEffect(() => { setMap(null); setHistory(null); setRequests(null); setDialog(null); select("");assign(null); setManageSeats(false);setTab("map");exploring(false); setError("");setNotice("");refresh(sessionId); }, [sessionId, refresh]);


  const dialogOpen = Boolean(dialog || selected || busy);
  const ended = Boolean(map?.session?.ended);
  useEffect(() => {
    if (!sessionId) return undefined;
    const tick = () => { if (shouldPoll({ hidden: document.hidden, dialogOpen, ended })) refresh(sessionId); };
    const timer = window.setInterval(tick, SEAT_POLL_MS);
    const onVisible = () => { if (!document.hidden) tick(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => { window.clearInterval(timer); document.removeEventListener("visibilitychange", onVisible); };
  }, [sessionId, dialogOpen, ended, refresh]);

  useEffect(() => {
    if (tab !== "history" || !sessionId) return;
    loadMySeatEvents(sessionId).then((rows) => { if (mounted.current) setHistory(rows); }).catch((nextError) => { if (mounted.current) setError(seatErrorMessage(nextError)); });
  }, [tab, sessionId, map?.me?.seat, map?.me?.status]);

  // Every action: call, reload the map, close the dialog on success, keep it open and explain on failure.
  async function act(run, success) {
    setBusy(true); setNotice(""); setError(""); setDialogError("");
    try {
      const changed=await run();
      if (!mounted.current) return;
      if(changed===false){await refresh(sessionId);return;}
      setDialog(null); setNotice(success);
      await refresh(sessionId);
    } catch (nextError) {
      if (!mounted.current) return;
      const message = seatErrorMessage(nextError);
      if (dialog) setDialogError(message); else setError(message);
      await refresh(sessionId);
    } finally { if (mounted.current) setBusy(false); }
  }

  async function moveResident() {
    // A different device may have moved this person since the card opened.
    const latest = await loadSeatMap(sessionId);
    if (!latest.seats.some((s) => s.seat_code === target.seat_code && s.occupant?.user_id === target.user_id)) {
      setDialog(null);
      assign(null);
      setManageSeats(false);
      setError("ที่นั่งเดิมเปลี่ยนแล้ว กรุณาดูผังล่าสุดก่อนย้าย");
      return false;
    }
    await staffSetSeat(sessionId, target.user_id, dialog.seat.seat_code);
    assign(null);
    setManageSeats(false);
  }
  async function onSeat(seat) {
    if (!map || busy || loadError || map.session.id !== sessionId) return;
    if (canManageSeats(map) && (map.me.role === "admin" || manageSeats)) {
      setDialogError("");
      if (
        target &&
        !map.seats.some((row) => row.seat_code === target.seat_code && row.occupant?.user_id === target.user_id)
      ) {
        assign(null);
        setManageSeats(false);
        setError("ข้อมูลที่นั่งเปลี่ยนแล้ว กรุณาเลือกใหม่");
        return;
      }
      if (target && seat.occupant) {
        setError("กรุณาเลือกที่ว่าง");
        return;
      }
      if (target && !seat.occupant) {
        setDialog({ type: "assign", seat });
        return;
      }
      setDialog({ type: "manage", seat });
      return;
    }
    const cell = seatCell(seat, map);
    if (!canPickSeat(map, seat) || !(cell.state === "free" || cell.state === "myhold")) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const expiresAt = await holdSeat(sessionId, seat.seat_code);
      if (mounted.current) {
        setDialogError("");
        setDialog({ type: "hold", seat, expiresAt });
      }
    } catch (nextError) {
      if (mounted.current) setError(seatErrorMessage(nextError));
      await refresh(sessionId);
    } finally {
      if (mounted.current) setBusy(false);
    }
  }

  useEffect(() => {
    if (!onStatus || sessions === null) return;
    const active = !!map && map.session.id === checkedInSessionId && !map.session.ended;
    onStatus({
      id: checkedInSessionId,
      available: !!(active && map?.session.open && map.me.in_room && !loadError),
      seat: active ? map.me.seat : null,
      checked: active ? map.me.checked_in_at : null,
    });
  }, [onStatus, map, sessions, checkedInSessionId, loadError]);
  if (sessions === null || !sessions.length) return null;
  const historyOnly = hasOnlyPastSeatSessions(sessions, Date.now() + offsetMs);
  if (historyOnly && !showPastRooms)
    return (
      <section className="resident-panel seatmap" aria-labelledby="seatmap-title">
        <div className="seatmap-head">
          <h2 id="seatmap-title">ผังที่นั่งประชุม</h2>
        </div>
        <p>ตอนนี้ไม่มีรอบที่เปิดให้เลือกที่นั่ง</p>
        <div className="seatmap-viewswitch">
          <button type="button" className="secondary-button" onClick={() => setShowPastRooms(true)}>
            ดูผังย้อนหลัง
          </button>
          <button type="button" className="text-button" onClick={loadSessions}>
            ตรวจสอบรอบใหม่
          </button>
        </div>
      </section>
    );
  const session = sessions.find((item) => item.session_id === sessionId) || sessions[0];
  const pendingRequests = (requests || []).filter(
    (request) => request.state === "pending" && request.user_id !== map?.me?.user_id,
  ).length;
  const tabs =
    map && canReviewRequests(map)
      ? [...TABS, ["requests", pendingRequests ? `คำขอรอตรวจ (${pendingRequests})` : "คำขอ"]]
      : TABS;
  const zoneName =
    zone === "M" ? MODERATOR_ZONE.name : [...ZONE_INFO, ...REAR_ZONE_INFO].find((item) => item.zone === zone)?.name;
  return (
    <section className="resident-panel seatmap" data-room64={fits(map) || undefined} aria-labelledby="seatmap-title">
      <div className="seatmap-head">
        <h2 id="seatmap-title">ผังที่นั่งประชุม</h2>
        {sessions.length > 1 ? (
          <label>
            รอบ
            <select value={sessionId} onChange={(event) => setSessionId(event.target.value)}>
              {sessions.map((item) => (
                <option key={item.session_id} value={item.session_id}>
                  {thaiDate(item.meeting_date)} · {bangkokHm(item.starts_at)}–{bangkokHm(item.ends_at)} น.
                </option>
              ))}
            </select>
          </label>
        ) : (
          <span>
            {thaiDate(session.meeting_date)} · {bangkokHm(session.starts_at)}–{bangkokHm(session.ends_at)} น.
          </span>
        )}
      </div>
      {historyOnly && (
        <button
          type="button"
          className="text-button"
          onClick={() => {
            setShowPastRooms(false);
            setView("2d");
          }}
        >
          ซ่อนผังย้อนหลัง
        </button>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {loadError && (
        <p className="form-error" role="alert">
          {loadError}
        </p>
      )}
      {notice && (
        <p className="form-success" role="status">
          {notice}
        </p>
      )}
      {!map || map.session.id !== sessionId ? (
        <p role="status">กำลังโหลดผังที่นั่ง…</p>
      ) : (
        <>
          {map.session.ended && (
            <p className="seatmap-ended" role="note">
              การประชุมนี้จบแล้ว · {ENDED_NOTE}
            </p>
          )}
          {map.me.role === "staff" && map.session.open && map.me.in_room && !map.session.ended && (
            <Overview
              map={map}
              requests={requests}
              inspect={(k) => {
                setTab("map");
                exploring(false);
                setManageSeats(false);
                assign(null);
                select(k);
              }}
            />
          )}
          <div className="seatmap-tabs" role="tablist" aria-label="หัวข้อผังที่นั่ง">
            {tabs.map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={tab === id}
                onClick={() => {
                  setTab(id);
                  assign(null);
                  setManageSeats(false);
                  exploring(false);
                }}
              >
                {label}
              </button>
            ))}
          </div>
          {tab === "map" && (
            <>
              {manageSeats && (
                <div className="assigning">
                  <b>{target ? "แตะที่ว่างเพื่อย้าย " + target.name : "เลือกที่นั่งให้ Resident"}</b>
                  <button
                    className="text-button"
                    onClick={() => {
                      assign(null);
                      setManageSeats(false);
                    }}
                  >
                    ยกเลิก
                  </button>
                </div>
              )}
              {!explore && fits(map) && map.session.open && map.me.in_room && !map.session.ended ? (
                <Meeting
                  {...{ map, selected, select, onSeat }}
                  busy={busy || !!loadError}
                  manage={manageSeats}
                  onManage={(s) => {
                    setManageSeats(true);
                    assign(s.occupant);
                    requestAnimationFrame(() => document.querySelector(".assigning")?.scrollIntoView({ block: "center" }));
                  }}
                />
              ) : (
                <>
                  {explore && (
                    <button className="secondary-button" onClick={() => exploring(false)}>
                      กลับโหมดประชุม
                    </button>
                  )}
                  <RoomEntry map={map} onSeat={onSeat} manage={manageSeats} busy={busy || !!loadError} paused={dialogOpen}>
                  <div className="seatmap-viewswitch" role="group" aria-label="รูปแบบผัง">
                    <button type="button" aria-pressed={view === "2d"} onClick={() => setView("2d")}>ผัง 2D</button>
                    <button type="button" aria-pressed={view === "3d"} onClick={() => { setNote3d(""); setView("3d"); }}>ผัง 3D</button>
                  </div>
                  {note3d && <p className="seatmap-hint" role="note">{note3d}</p>}
                  {view === "3d"
                    ? <SeatMap3DGate map={map} paused={Boolean(dialog)} onFallback={(reason) => { setView("2d"); setNote3d(reason === "load" ? "โหลดผัง 3D ไม่สำเร็จ (เครือข่ายหรือมีการอัปเดตเว็บ) · ลองกดผัง 3D อีกครั้งหรือรีเฟรชหน้า · ใช้ผัง 2D ไปก่อน" : "แสดงผัง 3D ไม่ได้บนอุปกรณ์นี้ ใช้ผัง 2D แทน"); }} />
                    : <>
                      <div className="seatmap-mobile-view">
                        <MiniRoom map={map} activeZone={zone} onZone={setZone} />
                        <div className="seatmap-zone-detail"><h3>{zoneName} <span className="muted">· {(canManageSeats(map) && (map.me.role === "admin" || manageSeats)) ? "แตะที่นั่งเพื่อจัดที่" : "เลือกที่นั่ง"}</span></h3><ZoneGrid zone={zone} map={{...map,manage_seats:manageSeats}} onSeat={onSeat} /></div>
                      </div>
                      <div className="seatmap-desktop-view"><DesktopRoom map={{...map,manage_seats:manageSeats}} onSeat={onSeat} /></div>
                    </>}
                  </RoomEntry>
                </>
              )}
              {map.me.role === "staff" && !manageSeats && map.me.in_room && map.session.open && !map.session.ended && (
                <button className="secondary-button" onClick={() => setManageSeats(true)}>
                  จัดที่นั่งให้ Resident
                </button>
              )}
              <div className="interaction">
                กิจกรรมระหว่างประชุม <small>ยังไม่เปิดใช้งาน</small>
              </div>
              <details className="meeting-actions" open={!map.session.open || !map.me.in_room || map.session.ended}>
                <summary>
                  {map.me.role === "staff" ? "รับรองผัง" : "แจ้งภารกิจ"}
                  {map.me.seat ? " · คืนที่นั่ง" : ""} · ขอแก้ไข
                </summary>
                <PersonalCard
                  map={map}
                  busy={busy}
                  onRelease={() => act(() => releaseSeat(sessionId), "คืนที่นั่งแล้ว")}
                  onReserve={() => act(() => moveToReserveArea(sessionId), "ย้ายไปที่นั่งเสริมแล้ว")}
                  onUrgent={() => {
                    setDialogError("");
                    setDialog({ type: "urgent" });
                  }}
                  onCorrection={() => {
                    setDialogError("");
                    setDialog({ type: "correction" });
                  }}
                  onCertify={() => act(() => certifySeatMap(sessionId), "บันทึกการรับรองผังแล้ว")}
                />
              </details>
              {fits(map) && map.session.open && map.me.in_room && !map.session.ended && !explore && (
                <button
                  className="secondary-button explore"
                  onClick={() => {
                    exploring(true);
                    assign(null);
                    setManageSeats(false);
                    requestAnimationFrame(() => document.querySelector(".seatmap-tabs")?.scrollIntoView());
                  }}
                >
                  สำรวจห้อง · 3D และเครื่องมืออื่น
                </button>
              )}
            </>
          )}
          {tab === "people" && <PeopleTab map={map} query={query} onQuery={setQuery} status={status} onStatus={setStatus} />}
          {tab === "history" && <HistoryTab events={history} />}
          {tab === "requests" && canReviewRequests(map) && (
            <section className="seatmap-people">
              <p className="seatmap-hint">อาจารย์เป็นผู้อนุมัติหรือไม่อนุมัติ · ตรวจกับตารางปฏิบัติงานก่อน · คำขอของตัวเองให้อาจารย์ท่านอื่นตรวจ</p>
              {requests === null ? (
                <p role="alert">กำลังตรวจสอบคำขอ · ยังไม่มียอดที่ยืนยันได้</p>
              ) : (
                <RequestList
                  requests={requests}
                  busy={busy}
                  ownerId={map.me.user_id}
                  onReview={(requestId, decision) =>
                    act(
                      () => reviewSeatRequest(requestId, decision),
                      decision === "approved" ? "อนุมัติคำขอแล้ว" : "บันทึกว่าไม่อนุมัติแล้ว",
                    )
                  }
                />
              )}
            </section>
          )}
        </>
      )}
      {dialog?.type === "assign" && target && (
        <Modal title={"ย้ายไปที่ " + dialog.seat.seat_code} error={dialogError} onClose={() => setDialog(null)}>
          <p>
            {target.name} · จาก {target.seat_code} ไป {dialog.seat.seat_code}
          </p>
          <button className="primary-button" disabled={busy} onClick={() => act(moveResident, "ย้ายที่นั่งแล้ว")}>
            ยืนยันการย้าย
          </button>
          <button className="secondary-button" onClick={() => setDialog(null)}>
            ยกเลิก
          </button>
        </Modal>
      )}
      {dialog?.type === "hold" && (
        <HoldDialog
          seat={dialog.seat}
          from={map?.me?.seat || ""}
          expiresAt={dialog.expiresAt}
          offsetMs={offsetMs}
          busy={busy}
          error={dialogError}
          onConfirm={() =>
            act(
              async () => {
                await confirmSeat(sessionId, dialog.seat.seat_code);
                window.scrollTo(0, 0);
              },
              "ยืนยันที่นั่ง " + dialog.seat.seat_code + " แล้ว",
            )
          }
          onCancel={() => {
            setDialog(null);
            setNotice("ยังไม่ยืนยัน · เลือกที่ใหม่ได้เลย ระบบจะเลิกกันที่เดิมเมื่อเลือกที่ใหม่หรือหมดเวลา");
            refresh(sessionId);
          }}
        />
      )}
      {dialog?.type === "manage" && (
        <ManageDialog
          seat={dialog.seat}
          map={map}
          busy={busy}
          error={dialogError}
          onSet={(residentId) => act(() => staffSetSeat(sessionId, residentId, dialog.seat.seat_code), "จัดที่นั่งแล้ว")}
          onRelease={(residentId) => act(() => staffReleaseSeat(sessionId, residentId), "คืนที่นั่งแล้ว")}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.type === "urgent" && (
        <UrgentDialog
          busy={busy}
          error={dialogError}
          onSubmit={({ reason, note }) =>
            act(() => reportUrgentDuty(sessionId, reason, note), "บันทึกภารกิจจำเป็นแล้ว · รออาจารย์ตรวจสอบ")
          }
          onCancel={() => setDialog(null)}
        />
      )}
      {dialog?.type === "correction" && (
        <CorrectionDialog
          busy={busy}
          error={dialogError}
          onSubmit={({ note }) => act(() => requestSeatCorrection(sessionId, note), "ส่งคำขอแก้ไขแล้ว")}
          onCancel={() => setDialog(null)}
        />
      )}
    </section>
  );

}
