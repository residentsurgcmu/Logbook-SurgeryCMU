import React, { useState } from "react";
import { Flat } from "../roomView/Flat";
import { projectMap, tones } from "../roomView/live";
import { shortZone, chairs, seatLine, actionFor } from "../roomView/model";
import { Modal } from "./SeatMapViews";
import { bangkokHm } from "../seatMap";
import { SearchIcon, XIcon } from "../components/Icons";
import "../roomView/room.css";
import "./meeting.css";
const Scene = React.lazy(() => import("../roomView/Scene"));
class SceneFallback extends React.Component {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onFail();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}
const identity = (p) => (p.role === "staff" ? "Staff" : p.pgy ? "Resident ปี " + p.pgy : "Resident");
function List({ list, open }) {
  return (
    <div className="mlist">
      {!list.length && <small>ไม่มีรายการในกลุ่มนี้</small>}
      {list.map((p) => (
        <button key={p.user_id} disabled={!p.seat_code} onClick={() => open(p.seat_code)}>
          <span>
            {p.name}
            <small>
              {identity(p)} · {p.checked_in_at ? bangkokHm(p.checked_in_at) + " น." : "ยังไม่เช็คชื่อ"}
            </small>
          </span>
          <b>{p.seat_code || "—"}</b>
        </button>
      ))}
    </div>
  );
}
export function Overview({ map, requests, inspect }) {
  const [group, select] = useState(null);
  const all = map.people.filter((p) => p.role === "resident"),
    present = all.filter((p) => p.checked_in_at),
    seated = present.filter((p) => p.seat_code),
    missing = present.filter((p) => !p.seat_code);
  const urgent = all.filter((p) =>
    requests?.some((r) => r.kind === "urgent" && r.state !== "rejected" && r.user_id === p.user_id),
  );
  const groups = [
    ["เช็คชื่อ", present, present.length + "/" + all.length],
    ["มีที่นั่ง", seated],
    ["ยังไม่เลือก", missing],
    ["แจ้งภารกิจ", urgent, requests === null ? "—" : urgent.length],
  ];
  return (
    <section className="metrics">
      <div>
        <b>ภาพรวม Resident</b>
        <small>แตะยอดเพื่อดูรายชื่อ</small>
      </div>
      <div>
        {groups.map(([t, list, n], i) => (
          <button disabled={i === 3 && requests === null} key={t} onClick={() => select(i)}>
            <strong>{n || list.length}</strong>
            {t}
          </button>
        ))}
      </div>
      {group != null && (
        <Modal title={groups[group][0] + " · " + groups[group][1].length + " คน"} onClose={() => select(null)}>
          <div className="groupbody">
            {group === 3 && <small>รวมที่รอตรวจและอนุมัติ อาจซ้ำกับกลุ่มที่เช็คชื่อแล้ว</small>}
            <List
              list={groups[group][1]}
              open={(k) => {
                select(null);
                inspect(k);
              }}
            />
            {group === 0 && (
              <>
                <b>ยังไม่เช็คชื่อ</b>
                <List list={all.filter((p) => !p.checked_in_at)} />
              </>
            )}
          </div>
          <button className="secondary-button" onClick={() => select(null)}>
            ปิด
          </button>
        </Modal>
      )}
    </section>
  );
}
export default function Meeting({ map, manage, onSeat, onManage, selected, select, busy }) {
  const [focus, setFocus] = useState("");
  const board = React.useRef(null);
  React.useEffect(() => {
    if (selected) setFocus(selected);
  }, [selected]);
  React.useEffect(() => {
    if (!focus || selected) return;
    const chair = Array.from(board.current?.querySelectorAll("[data-code]") || []).find(
      (node) => node.dataset.code === focus,
    );
    chair?.scrollIntoView({ block: "center", inline: "center" });
  }, [focus, selected]);
  const [three, setThree] = useState(false);
  const [scene, setScene] = useState("angle");
  const [failed, setFailed] = useState(false);
  const fail = () => {
    setThree(false);
    setFailed(true);
  };
  const ended = map.session.ended;
  const live = map.session.open && map.me.in_room && !ended;
  const [mode, setMode] = useState("normal"),
    [search, show] = useState(false),
    [q, set] = useState(""),
    [zoom, enlarge] = useState(false);
  const staff = map.me.role === "staff",
    data = projectMap(map),
    own = map.me.seat,
    seat = map.seats.find((s) => s.seat_code === selected),
    p = seat?.occupant,
    joined = staff && p && map.people.find((person) => person.user_id === p.user_id)?.checked_in_at;
  function pick(k) {
    const s = map.seats.find((x) => x.seat_code === k);
    if (!s || busy) return;
    show(false);
    set("");
    setFocus("");
    if (!live) {
      if (s.occupant) select(k);
      return;
    }
    if (s.occupant && manage && s.occupant.role === "resident") return onSeat(s);
    if (s.occupant || !actionFor(map, s, manage)) return select(k);
    onSeat(s);
  }
  const hits = map.seats.filter(
    (s) =>
      (live || s.occupant) &&
      q.trim() &&
      (s.seat_code.toLowerCase() === q.trim().toLowerCase() ||
        s.occupant?.name?.toLowerCase().includes(q.trim().toLowerCase())),
  );
  return (
    <section className="r4 meet">
      <div className="mhead">
        <span>
          <b>
            {ended
              ? "ผังที่นั่งย้อนหลัง"
              : !live
                ? "ผังที่นั่งประชุม"
                : manage
                  ? "จัดที่นั่งให้ Resident"
                  : own
                    ? "ที่นั่งของคุณ · " + own
                    : "แตะที่ว่างเพื่อเลือกที่นั่ง"}
          </b>
          <small>{mode === "academic" ? "แตะตัวเลขชั้นปีหรือ S เพื่อดูชื่อ" : "แตะที่นั่งที่มีจุด ● เพื่อดูชื่อ"}</small>
        </span>
        <button
          aria-label="ค้นหาชื่อหรือที่นั่ง"
          aria-expanded={search}
          onClick={() => {
            setFocus("");
            show(!search);
          }}
        >
          {search ? <XIcon /> : <SearchIcon />}
        </button>
      </div>
      {search && (
        <div className="finder">
          <input autoFocus placeholder="ชื่อหรือเลขที่นั่ง เช่น L4" value={q} onChange={(e) => set(e.target.value)} />
          {hits.map((x) => (
            <button
              key={x.seat_code}
              onClick={() => {
                show(false);
                set("");
                setThree(false);
                setFocus(x.seat_code);
                if (x.occupant) select(x.seat_code);
              }}
            >
              {x.seat_code} · {x.occupant?.name || "ดูที่นั่ง"}
            </button>
          ))}
          {q && !hits.length && <small>ไม่พบชื่อหรือที่นั่ง</small>}
        </div>
      )}
      {staff && (
        <div className="modes">
          {[
            ["normal", "เลขที่นั่ง"],
            ["academic", "ชั้นปีและอาจารย์"],
          ].map(([id, title]) => (
            <button key={id} aria-pressed={mode === id} onClick={() => setMode(id)}>
              {title}
            </button>
          ))}
        </div>
      )}
      {focus && !selected && !three && (
        <div className="seat-focus" role="status">
          <b>
            ตำแหน่ง {focus} · {shortZone[chairs[focus].zone]}
          </b>
          <button onClick={() => setFocus("")}>ล้าง</button>
        </div>
      )}
      {failed && <small role="status">เปิดภาพ 3D ไม่ได้ แสดงผัง 2D แทน</small>}
      {three && live ? (
        <div className="r4-stage r4-three">
          <SceneFallback onFail={fail}>
            <React.Suspense fallback={<p role="status">กำลังเปิดผัง 3D…</p>}>
              <Scene
                occ={data.occ}
                mode={mode}
                scene={scene}
                scenePick={setScene}
                pick={pick}
                states={Object.fromEntries(Object.entries(data.cells).map(([key, c]) => [key, c.state]))}
                paused={!!selected || busy}
                onFail={fail}
              />
            </React.Suspense>
          </SceneFallback>
        </div>
      ) : (
        <div ref={board} className={"meetingboard " + (zoom ? "big" : "")}>
          <Flat focus={focus} occ={data.occ} cells={data.cells} mode={mode} pick={pick} />
        </div>
      )}
      <div className="mlegend">
        {mode === "normal" ? (
          <>
            <span>○ {ended ? "ไม่มีชื่อ" : "ว่าง"}</span>
            <span>● มีคนนั่ง</span>
            {own && <span>▣ ของฉัน</span>}
          </>
        ) : (
          Object.entries({ "PGY 1": "R1", "PGY 2": "R2", "PGY 3": "R3", "PGY 4": "R4", Staff: "S = อาจารย์" }).map(
            ([k, t]) => (
              <span key={k}>
                <i style={{ background: tones[k] }} />
                {t}
              </span>
            ),
          )
        )}
        {(!three || !live) && <button onClick={() => enlarge(!zoom)}>{zoom ? "ย่อผัง" : "ขยายผัง"}</button>}
        {live && (
          <button
            onClick={() => {
              setFocus("");
              setFailed(false);
              setThree(!three);
            }}
          >
            {three ? "กลับผัง 2D" : "ดูผัง 3D"}
          </button>
        )}
      </div>
      {seat && (
        <Modal title={selected + " · " + shortZone[seat.zone]} onClose={() => select("")}>
          {p ? (
            <>
              <div className="profile">
                <strong>{p.name?.slice(0, 1)}</strong>
                <div>
                  <b>{p.name}</b>
                  <small>{identity(p)}</small>
                </div>
              </div>
              <div className="personinfo">
                {joined && <>เช็คชื่อแล้ว {bangkokHm(joined)} น. · </>}
                {seatLine(chairs[selected])}
              </div>
              {p.user_id === map.me.user_id && <b>{ended ? "ที่นั่งของคุณในรอบนี้" : "ที่นั่งของคุณ · ยืนยันแล้ว"}</b>}
              {staff && p.role === "resident" && map.me.in_room && map.session.open && !map.session.ended && (
                <button
                  className="secondary-button"
                  onClick={() => {
                    select("");
                    setFocus("");
                    onManage(seat);
                  }}
                >
                  จัดที่นั่งให้ {p.name}
                </button>
              )}
            </>
          ) : (
            <p>{seat.held ? "มีผู้กำลังยืนยันที่นั่ง" : map.session.ended ? "จบการประชุมแล้ว" : "ที่นั่งนี้สงวนสำหรับ Staff"}</p>
          )}
          <button className="primary-button" onClick={() => select("")}>
            ปิด
          </button>
        </Modal>
      )}
    </section>
  );
}
