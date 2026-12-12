import React,{Suspense,lazy} from 'react';
import {fits,roomIdentity} from './model.js';

const Room=lazy(()=>import('./Room.jsx'));

class Boundary extends React.Component {
  state={failed:false};
  static getDerivedStateFromError(){return {failed:true}}
  render(){return this.state.failed?<><p role="alert">เปิดผังใหม่ไม่ได้ ลองรีเฟรชหน้าอีกครั้ง</p>{this.props.fallback}</>:this.props.children}
}

export default function RoomEntry({children,map,...props}) {
  if(!fits(map))return children||<p className="seatmap-hint">ห้องนี้ใช้ผังเดิม โปรดดูรายงานตามปกติ</p>;
  return <Boundary key={roomIdentity(map,'v4')} fallback={children}>
    <Suspense fallback={<p role="status">กำลังเปิดผัง 64 ที่นั่ง…</p>}>
      <Room map={map} {...props}/>
    </Suspense>
  </Boundary>;
}
