import * as T from 'three';
import {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js';
import {buildShell} from './architecture.js';
import {room as baseRoom} from './model.js';
import {crowd} from './people.js';

const vec=(x,y,z)=>new T.Vector3(x,y,z);
export function mount(host,{pick,failed,marker,tip,overlay,layout,labels}){
 const room=layout||baseRoom,chairs=Object.fromEntries(room.chairs.map(q=>[q.seat_code,q]));
 let tween=0,marks=[],occ={};
 let states=null,renderer,controls,architecture,frame=0,ro,stopped=false,paused=false,seat='',hover='',w=0,h=0,ptr=null;
 const scene=new T.Scene(), camera=new T.OrthographicCamera(-12,12,12,-12,.1,100);
 const center=vec(room.room.width/2,.92,4), events=new AbortController();
 const positions={angle:[8.8,24,19],gallery:[-13.8,21,18],top:[0,30,.015],front:[-3,16,-24],back:[0,17,24]};
 const canvas=document.createElement('canvas');
 function dispose(){
  if(stopped)return;stopped=true;
  cancelAnimationFrame(frame);cancelAnimationFrame(tween);events.abort();ro?.disconnect();controls?.dispose();
  architecture?.clear();labels.replaceChildren();
  scene.traverse(o=>{o.geometry?.dispose();o.material?.dispose();if(o.isInstancedMesh)o.dispose();o.shadow?.dispose()});
  renderer?.dispose();canvas.remove();marker.hidden=tip.hidden=true;
 }
 function fail(){dispose();failed()}
 try{
  renderer=new T.WebGLRenderer({canvas,alpha:true,antialias:true,powerPreference:'low-power'});
  renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.85));
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap;renderer.shadowMap.autoUpdate=false;
  renderer.shadowMap.needsUpdate=true;
  canvas.setAttribute('aria-hidden','true');host.prepend(canvas);
  const sun=new T.DirectionalLight(0xfff0dc,2.08);
  sun.position.copy(center).add(vec(-6,18,8));sun.target.position.copy(center);sun.castShadow=true;
  Object.assign(sun.shadow.camera,{left:-13,right:13,top:13,bottom:-13,near:.1,far:45});
  const resolution=window.innerWidth<768?768:1536;sun.shadow.mapSize.set(resolution,resolution);sun.shadow.normalBias=.019;sun.shadow.bias=-.0003;sun.shadow.radius=2;
  const fill=new T.DirectionalLight(0xfff7eb,.63);fill.position.set(4,7,-6);
  const sky=new T.HemisphereLight(0xfffaf6,0xf1d8bf,1.65);
  const glow=new T.PointLight(0xc6e5ff,0,11,1.25);
  glow.position.set(center.x,2.3,-1);
  scene.add(sun,sun.target,fill,sky,glow);
  architecture=buildShell(scene,room);
  const populate=crowd(scene);
  controls=new OrbitControls(camera,canvas);
  Object.assign(controls,{enableDamping:false,enablePan:true,minZoom:.7,maxZoom:4.8,minPolarAngle:.0001,maxPolarAngle:Math.PI*.39,rotateSpeed:.62,zoomSpeed:.84,screenSpacePanning:true});
  controls.cursor.copy(center);controls.maxTargetRadius=8.1;
  const dot=new T.Mesh(new T.CylinderGeometry(.285,.27,.055,30),new T.MeshBasicMaterial({color:'#df542b'}));
  scene.add(dot);
  const halo=new T.Mesh(new T.TorusGeometry(.327,.031,9,44),new T.MeshBasicMaterial({color:0xffffff}));
  halo.rotation.x=Math.PI/2;scene.add(halo);
  function project(q,y=.84){
   const p=vec(q.x,y,q.z).project(camera);
   return [(p.x+1)*w/2,(1-p.y)*h/2];
  }
  function tag(el,id,off){
   const q=chairs[id];if(!q){el.hidden=true;return;}
   const [x,y]=project(q,occ[id]?1.28:.83);
   el.hidden=x<0||x>w||y<0||y>h;
   el.style.left=x+'px';el.style.top=(y-off)+'px';el.textContent=id;
  }
  function drawStates(){
   overlay.hidden=!states;
   if(!states){if(overlay.width)overlay.width=0;return;}
   const dpr=renderer.getPixelRatio();
   if(overlay.width!==Math.round(w*dpr)||overlay.height!==Math.round(h*dpr)){
    overlay.width=Math.round(w*dpr);overlay.height=Math.round(h*dpr);
   }
   const ctx=overlay.getContext('2d');ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);
   const r=Math.min(11,Math.max(4.8,Math.min(w,h)*camera.zoom/60));
   for(const q of room.chairs){
    if(q.seat_code===seat||!states[q.seat_code])continue;
    const [x,y]=project(q,.64),state=states[q.seat_code];
    ctx.beginPath();ctx.arc(x,y,r,0,2*Math.PI);
    ctx.fillStyle=({free:'#f8fff8',taken:'#475952',held:'#ffce74',myhold:'#ffce74',mine:'#bf4225'})[state];
    ctx.fill();ctx.strokeStyle=state==='free'?'#34614e':'white';ctx.lineWidth=1.25;ctx.stroke();
    ctx.fillStyle=state==='held'||state==='myhold'?'#4d2a02':'white';
    ctx.font='bold '+r*1.5+'px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.fillText(({mine:'✓',held:'…',taken:'•',myhold:'◇',free:''})[state],x,y-.35);
   }
  }
  function paint(){
   frame=0;if(stopped||paused||!w||!h)return;
   try{
    const q=chairs[seat];halo.visible=dot.visible=Boolean(q);
    if(q){dot.position.set(q.x,.56,q.z);halo.position.set(q.x,.59,q.z)}
    const dir=camera.position.clone().sub(controls.target).normalize();
    if(architecture.face(dir))renderer.shadowMap.needsUpdate=true;
    renderer.render(scene,camera);drawStates();tag(marker,marks.some(m=>m.k===seat)?'':seat,3);
    const used=[];
    for(const {el,k} of [...marks].sort((a,b)=>project(chairs[b.k],1.27)[1]-project(chairs[a.k],1.27)[1])){
     const loc=chairs[k];if(!loc)continue;
     let [x,y]=project(loc,occ[k]?1.27:.86);
     el.hidden=x<-8||x>w+8||y<0||y>h;
     if(el.hidden)continue;
     const width=el.offsetWidth;
     const nx=Math.max(width/2+3,Math.min(w-3-width/2,x));
     const gap=el.offsetHeight+5;
     let ny=Math.max(gap,y-6);
     for(const [xx,yy,ww] of used.sort((a,b)=>b[1]-a[1])){
      if(Math.abs(xx-nx)<(width+ww)/2+4&&Math.abs(yy-ny)<gap)ny=Math.max(gap,yy-gap);
     }
     el.style.left=nx+'px';el.style.top=ny+'px';el.style.setProperty('--stem',Math.max(6,y-ny)+'px');
     used.push([nx,ny,width]);
    }tag(tip,hover===seat?'':hover,8);
   }catch{fail()}
  }
  function draw(){if(!frame&&!stopped&&!paused)frame=requestAnimationFrame(paint)}
  function resize(){
   w=host.clientWidth;h=host.clientHeight;if(!w||!h)return;
   renderer.setSize(w,h,false);
   const scale=Math.min(w/19.7,h/19.9);
   camera.left=-(camera.right=w/(2*scale));camera.bottom=-(camera.top=h/(2*scale));
   camera.updateProjectionMatrix();controls.update();draw();
  }
  function preset(key){
   camera.position.copy(center).add(vec(...positions[key]));camera.zoom=key==='angle'?1:key==='gallery'?.91:1.115;
   camera.updateProjectionMatrix();controls.target.copy(center);controls.update();draw();
  }
  function zoom(factor){camera.zoom=T.MathUtils.clamp(camera.zoom*factor,.78,3.6);camera.updateProjectionMatrix();draw()}
  function locate(){
   const c=chairs[seat];if(!c)return preset('angle');
   const delta=camera.position.clone().sub(controls.target);
   controls.target.set(c.x,.5,c.z);camera.position.copy(controls.target).add(delta);
   camera.zoom=2;zoom(1);controls.update();
  }
  function nearest(e){
   const b=canvas.getBoundingClientRect();let id='',min=Math.min(25,Math.max(16,w/38));
   for(const q of room.chairs){
    const [x,y]=project(q,occ[q.seat_code]?1.03:.61),distance=Math.hypot(x-e.clientX+b.left,y-e.clientY+b.top);
    if(distance<min){id=q.seat_code;min=distance}
   }return id;
  }
  const on=(name,fn)=>canvas.addEventListener(name,fn,{signal:events.signal});
  on('webglcontextlost',e=>{e.preventDefault();fail()});
  on('pointerdown',e=>{cancelAnimationFrame(tween);ptr=e.isPrimary&&e.button===0?[e.clientX,e.clientY]:null;hover='';draw()});
  on('pointermove',e=>{
   if(ptr&&Math.hypot(e.clientX-ptr[0],e.clientY-ptr[1])>5)ptr=null;
   if(!e.buttons&&e.pointerType==='mouse'){const id=nearest(e);if(id!==hover){hover=id;canvas.style.cursor=id?'pointer':'grab';draw()}}
  });
  on('pointerleave',()=>{hover='';draw()});
  on('pointercancel',()=>ptr=null);
  on('pointerup',e=>{if(ptr&&!paused){const id=nearest(e);if(id)pick(id)}ptr=null});
  controls.addEventListener('change',draw);ro=new ResizeObserver(resize);ro.observe(host);
  preset('angle');resize();

  function fly(code,scale=2.25,speed=820){
   const q=chairs[code];cancelAnimationFrame(tween);if(!q)return preset('angle');
   const from=controls.target.clone(),to=vec(q.x,.72,q.z),dir=camera.position.clone().sub(from),zoom0=camera.zoom;
   const time=performance.now();
   const animate=now=>{
    if(stopped||paused)return;
    const t=speed?Math.max(0,Math.min((now-time)/speed,1)):1;
    const ease=t*t*(3-2*t);
    controls.target.copy(from).lerp(to,ease);
    camera.position.copy(controls.target).add(dir);
    camera.zoom=zoom0+(scale-zoom0)*ease;
    camera.updateProjectionMatrix();controls.update();draw();
    if(t<1)tween=requestAnimationFrame(animate);
   };
   animate(time);
  }
  return {dispose,fly,zoom,pause(value){paused=value;if(!paused)draw()},preset(k){cancelAnimationFrame(tween);preset(k)},set(options){
   const {active,occupants,labels:tags,mode,light,showFigures}=options;
   states=options.states;seat=active||'';occ=showFigures?occupants:{};
   populate(occ,mode,seat);
   const [a,b,c,d,colour]=({
    morning:[2.3,.67,1.5,0,0xffe0bf],day:[2.15,.63,1.6,0,0xfff8ed],project:[.19,.28,.47,8,0x9db4f8],dusk:[1.55,.45,1.1,1.5,0xffb36a]
   })[light]||[2.08,.63,1.65,0,0xfff0dc];
   sun.intensity=a;fill.intensity=b;sky.intensity=c;glow.intensity=d;sun.color.setHex(colour);
   sun.position.copy(center).add(vec(light==='dusk'?11:-6,light==='morning'?12:18,8));renderer.shadowMap.needsUpdate=true;
   labels.replaceChildren();marks=(tags||[]).map(({k,text,bg})=>{
    const el=document.createElement('span');el.textContent=text;el.style.setProperty('--tag',bg||'#16493d');labels.appendChild(el);
    return {el,k};
   });draw();
  }};
 }catch(e){dispose();throw e}
}
