// Same units and origin as room3dGeometry. Visual shell only; approximate room dimensions.
import * as T from 'three';
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {room} from './model.js';

export function buildShell(scene,layout=room) {
 const {width:w}=layout.room, mid=w/2, layers={}, batches=new Map(), textures=[];
 const ink='#302629',nut='#754531',brass='#d5ad70',pine='#cf965c',linen='#e7d4b9',metal='#bab6a7';
 for (const id of ['floor','front','right','left']) {layers[id]=new T.Group();scene.add(layers[id]);}
 let wall='floor';
 function piece(x,y,z,a,b,c,col,rot=0,round=0,tilt=0) {
  const key=wall+':'+round;
  if(!batches.has(key))batches.set(key,{wall,round,data:[]});
  const matrix=new T.Matrix4().compose(new T.Vector3(x,y,z),new T.Quaternion().setFromEuler(new T.Euler(tilt,rot,0,'YXZ')),new T.Vector3(a,b,c));
  batches.get(key).data.push([matrix,new T.Color(col)]);
 }
 function canvas(w,h,draw){
  const el=document.createElement('canvas');el.width=w;el.height=h;draw(el.getContext('2d'));
  const t=new T.CanvasTexture(el);t.colorSpace=T.SRGBColorSpace;t.anisotropy=4;textures.push(t);return t;
 }
 const floor=canvas(1024,1280,c=>{
   c.fillStyle='#ecd4b5';c.fillRect(0,0,1024,1280);
   for(let i=0;i<32;i++){
    c.fillStyle=['#e8cfaf','#edd9be','#efdbc1','#ead5b9','#e9d2b4'][i%5];c.fillRect(i*32,0,31,1280);
    for(let a=0;a<7;a++){c.fillStyle='rgba(112,56,10,.05)';c.fillRect(i*32+(i*a*5%30),i*a*133%1200,1,215)}
   }
   c.scale(1024/(w+2),1280/16);c.translate(1,4);
   c.fillStyle='rgba(60,35,19,.16)';c.shadowColor='rgba(56,23,1,.43)';c.shadowBlur=19;
   for(const d of layout.desks)c.fillRect(d.x-.05,d.z-.05,d.w+.1,d.d+.14);
   for(const q of layout.chairs){c.beginPath();c.ellipse(q.x,q.z,.32,.29,0,0,7);c.fill()}
   c.shadowColor='rgba(30,15,9,.62)';c.shadowBlur=38;c.strokeStyle='rgba(99,56,19,.3)';c.lineWidth=.15;c.strokeRect(-1,-4,w+2,16);
 });
 const deck=new T.Mesh(new T.PlaneGeometry(w+2,16),new T.MeshStandardMaterial({map:floor}));
 deck.rotation.x=-Math.PI/2;deck.position.set(mid,.007,4);deck.receiveShadow=true;scene.add(deck);
 piece(mid,-.125,4,w+2.06,.25,16.05,'#baa990',0,.012);
 piece(mid,-.265,4,w+1.88,.05,15.87,'#968672');
 // Tables, dividers, microphones and the moderator's monitor
 for(const d of layout.desks) {
  const x=d.x+d.w/2,z=d.z+d.d/2,a=d.w,b=d.kind==='central'?d.d:.443,rear=d.kind==='rear';
  const top=rear?'#cc9859':'#ad6544';
  piece(x,.68,z,a,.081,b,rear?nut:ink,0,.02);
  piece(x,.731,z,a-.007,.039,b-.008,top,0,.018);
  if(d.kind==='central'){
   for(const j of [-2.4,0,2.4])piece(x,.34,z+j,a-.08,.68,.08,linen);
   for(const j of [-2,-.58,.86,2]){
    const dir=x<mid?1:-1;
    piece(x+dir*.12,.78,z+j,.19,.07,.16,ink,0,.045);
    piece(x+dir*.04,.938,z+j,.021,.34,.023,ink,Math.PI/2,0,-dir*.51);
    piece(x-dir*.05,1.09,z+j,.084,.032,.035,ink);
   }
  }else{
   piece(x,.36,z-.176,a-.08,.57,.043,rear?pine:linen);
   for(const sign of [-1,1])piece(x+sign*(a/2-.055),.33,z,.06,.66,.42,rear?pine:linen);
  }
  if(d.kind==='moderator'){
   piece(x,.89,z,.06,.29,.068,metal);
   piece(x,1.04,z,.62,.367,.066,ink,0,.035);
  }
 }
 for(const q of layout.chairs){
  const {x,z,angle:r}=q, rear=['S','B'].includes(q.zone);
  function local(dx,y,dz,a,b,c,col,round,tilt){
   piece(x+Math.cos(r)*dx+Math.sin(r)*dz,y,z+Math.cos(r)*dz-Math.sin(r)*dx,a,b,c,col,r,round,tilt);
  }
  local(0,.438,0,.493,.101,.42,'#49342d',.098);
  local(0,.682,.192,rear?.437:.49,.388,.074,'#42312c',.092,.105);
  const rail=rear?metal:ink;
  for(const side of [-.213,.213]){
   local(side,.04,0,.032,.037,.387,rail);
   local(side,.234,-.17,.032,.419,.032,rail);
   local(side,.435,.171,.031,.808,.033,rail,0,.052);
  }
  if(rear)local(0,.867,.197,.451,.028,.032,metal,0);
 }

 // Front wall and Thai department sign. No real portraits, presentation slides or people.
 wall='front';
 piece(mid,2.075,-3.89,w+2,.0+4.15,.205,linen);
 piece(mid,.46,-3.755,w+2,.91,.14,pine);
 piece(mid,.926,-3.665,w+2,.09,.157,nut);
 piece(mid,3.9,-3.62,w+2,.5,.445,'#593325');
 for(const x of [.82,9.17]){
  piece(x,2.26,-3.705,.985,2.97,.247,nut);
  for(const dx of [-.532,.532])piece(x+dx,2.26,-3.627,.052,2.96,.21,ink);
 }
 for(const x of [1.84,8.37])piece(x,3.856,-3.24,.46,.352,.37,'#393940',0,.035);
 piece(mid,2.05,-3.49,4.68,3.18,.153,ink);
 piece(mid,2.05,-3.392,4.56,3.07,.068,'#fdfefe');
 piece(.35,.55,-2.8,.85,1.1,.64,pine);
 piece(.35,1.142,-2.8,.966,.09,.754,nut);
 piece(.35,1.275,-2.48,.93,.235,.064,nut);
 function graphic(tex,x,y,z,width,height){
  const g=new T.Mesh(new T.PlaneGeometry(width,height),new T.MeshBasicMaterial({map:tex,transparent:true,depthWrite:false}));
  g.position.set(x,y,z);layers.front.add(g);
 }
 graphic(canvas(1024,156,c=>{
  c.textAlign='center';c.fillStyle='#ffefcf';c.font='700 114px "Noto Sans Thai",Tahoma,sans-serif';c.fillText('ภาควิชาศัลยศาสตร์',512,115,990);
 }),mid,3.9,-3.387,3.45,.486);
 graphic(canvas(256,256,c=>{
  c.beginPath();c.arc(128,128,119,0,7);c.fillStyle='#fff9e8';c.fill();c.strokeStyle='#523422';c.lineWidth=14;c.stroke();
  c.beginPath();c.moveTo(61,164);c.lineTo(128,128);c.lineTo(82,63);c.stroke();
 }),9.18,2.54,-3.456,.73,.73);
 for(const id of ['left','right']){
  wall=id;
  const x=id==='left'?-1:w+1,sign=id==='left'?1:-1;
  piece(x,2.07,4,.17,4.14,16,linen);
  piece(x+sign*.1,.44,4,.161,.88,16,pine);
  piece(x+sign*.165,.932,4,.174,.088,16,nut);
  piece(x+sign*.087,4.08,4,.25,.133,16,nut);
 }
 wall='left';
 for(let i=0;i<5;i++){
  const z=-2.24+i*3;
  piece(-.83,2.196,z,.11,2.48,2.87,'#712c35');
  for(let k=0;k<24;k++)piece(k%2?-.758:-.7,2.19,z-1.375+k*.119,.165,2.472,.132,k%2?'#7b3038':'#ae4c57',0,.085);
  piece(-.773,.989,z,.48,.078,2.876,nut);
  piece(-.65,3.773,z,.724,.357,2.26,'#fff5e4',0,.04);
  piece(-.285,3.707,z,.072,.121,2.13,ink);
 }
 wall='right';
 for(const y of [3.14,1.905])for(let i=0;i<(y>3?6:10);i++){
  const z=-.78+i*1.005;
  for(const [off,h,b,col] of [[.889,.93,.74,nut],[.834,.818,.655,brass],[.793,.74,.574,i<6?'#45515a':'#cdad88']])piece(w+off,y,z,.06,h,b,col);
  if(i<6)piece(w+.75,y-.3,z,.037,.097,.51,brass);
 }
 piece(w+.804,3.033,6.52,.19,1.021,1.89,ink);
 piece(w+.691,3.03,6.52,.037,.93,1.794,'#20262a');
 // Instance static parts in batches; avoid a draw call per leg or curtain pleat.
 const material=new T.MeshStandardMaterial({roughness:.79});
 for(const {wall,round,data} of batches.values()){
  const geom=round?new RoundedBoxGeometry(1,1,1,1,round):new T.BoxGeometry();
  const mesh=new T.InstancedMesh(geom,material,data.length);
  mesh.castShadow=mesh.receiveShadow=true;
  data.forEach(([m,col],i)=>{mesh.setMatrixAt(i,m);mesh.setColorAt(i,col)});
  layers[wall].add(mesh);
 }
 return {
  face(vector){
   const before=['left','right','front'].map(k=>layers[k].visible);
   layers.left.visible=vector.x>.075;
   layers.right.visible=vector.x<-.075;
   layers.front.visible=vector.z>.08;
   return ['left','right','front'].some((k,i)=>before[i]!==layers[k].visible);
  },
  clear(){textures.forEach(t=>t.dispose())}
 };
}
