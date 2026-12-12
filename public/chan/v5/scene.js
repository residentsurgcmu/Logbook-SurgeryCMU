// CHĀN v5 · G3 scene renderer, isolated from the authenticated workspace.
// Static scene files only. No session, user information or API client here.
'use strict';
const ART = [
  [
    "ang-kaew.webp",
    ""
  ],
  [
    "suan-dok.webp",
    "suan-dok-night.webp"
  ],
  [
    "mae-hia.webp",
    ""
  ],
  [
    "red-track.webp",
    "red-track-night.webp"
  ]
];
const options = new URLSearchParams(location.hash.slice(1));
const theme = options.get('theme');
if (['horizon', 'index', 'aperture', 'suture', 'fold'].includes(theme)) {
  document.documentElement.dataset.theme = theme;
}
const initialPlace = Number(options.get('scene'));
function notify(type, place) {
  if (parent !== window) parent.postMessage({ type: 'chan:' + type, place }, location.origin);
}
const $=id=>document.getElementById(id),all=s=>[...document.querySelectorAll(s)];
const places=['อ่างแก้ว','สวนดอก','แม่เหียะ','สนามแดง'],en=['Ang Kaew','Suan Dok','Mae Hia','Red Track'];
const tapHints=['แตะรัว ๆ ให้ก้อนกรวดกระดอนข้ามผิวน้ำ','แตะอาคารเพื่อเปิดไฟในห้องใกล้ ๆ','แตะกอหญ้าแล้วปล่อยหิ่งห้อยทีละฝูง','แตะให้ลมพัดใบไม้ไปตามโค้งลู่'];
const clamp=(a,l=0,h=1)=>Math.max(l,Math.min(a,h)),mix=(a,b,t)=>a+(b-a)*t;
const TAU=2*Math.PI,sin=Math.sin,cos=Math.cos,rand=Math.random;
function seeded(s){return ()=>((s=(Math.imul(1664525,s)+1013904223)>>>0)/4294967296)}
const clock=()=>new Date(Date.now()+7*3600000);
const minNow=()=>clock().getUTCHours()*60+clock().getUTCMinutes();
function seasonNow(){const t=(clock().getUTCMonth()+1)*100+clock().getUTCDate();return t<215||t>=1015?'cool':t<515?'hot':'wet'}
const fmt=m=>('0'+Math.floor(m/60)).slice(-2)+':'+('0'+m%60).slice(-2);
const mq=matchMedia('(prefers-reduced-motion: reduce)');
let scene=0,live=true,mins=minNow(),season='auto',rainOverride=null,reduced=mq.matches,hold=false,hidden=false,tapping=false,fogMode=false;
const seas=()=>season==='auto'?seasonNow():season,showers=()=>rainOverride??(seas()==='wet'),pausing=()=>hold||reduced;
const ctx=id=>$(id).getContext('2d'),off=()=>document.createElement('canvas'),model=ctx('art'),air=ctx('outside'),mist=ctx('veil'),beads=ctx('seeds'),drip=ctx('drips');
let w=0,h=0,x0=0,y0=0,tw=0,th=0,night=0,warm=0,token=0,imgDay,imgNight,minutesSeen=null;
const xq=f=>x0+tw*f,yq=f=>y0+th*f;
function resizeCtx(c,cw,ch){c.canvas.width=Math.max(1,Math.round(cw));c.canvas.height=Math.max(1,Math.round(ch));}
function rect(c,f,x,y,W,H){c.fillStyle=f;c.fillRect(x,y,W,H)}
function dot(c,x,y,rx,ry,fill){c.beginPath();c.ellipse(x,y,Math.max(.01,rx),Math.max(.01,ry),0,0,TAU);c.fillStyle=fill;c.fill()}
function glow(c,x,y,r,col){const g=c.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,col);g.addColorStop(1,'rgba(255,201,122,0)');rect(c,g,x-r,y-r,2*r,2*r)}
function line(c,x1,y1,x2,y2,pen,weight){c.beginPath();c.moveTo(x1,y1);c.lineTo(x2,y2);c.strokeStyle=pen;c.lineWidth=weight;c.stroke()}
const ui=(k,val)=>$(k).setAttribute('aria-pressed',String(val));const style=(k,v)=>document.documentElement.style.setProperty('--'+k,v);
const nite=()=>clamp(1-Math.min((mins-326)/88,(1160-mins)/91));
function picture(uri){return new Promise((resolve,reject)=>{const i=new Image();i.onload=()=>resolve(i);i.onerror=reject;i.src=uri})}
let tipOff;
function say(s){$('message').textContent=s;$('message').classList.add('show');clearTimeout(tipOff);tipOff=setTimeout(()=>$('message').classList.remove('show'),1700)}
let events=[],energy=0,step=0,debugCar=0;
function updateLabels(){
  all('[data-place]').forEach((b,i)=>b.setAttribute('aria-pressed',String(i===scene)));
  $('tip').textContent=tapping?tapHints[scene]:fogMode?'ลากนิ้ววาดบนฝ้า · แตะวาดฝ้าอีกครั้งเพื่อล้าง':'แตะภาพเพื่อซ่อนเมนู';
  $('placeCard').textContent=places[scene]+'  ·  '+en[scene];$('time').textContent=fmt(mins);
  $('when').setAttribute('aria-label','ปรับเวลาและฤดู · '+fmt(mins)+(live?' ตามเวลาเชียงใหม่':' เวลาจำลอง'));
  $('weather').setAttribute('aria-label',showers()?'หยุดฝน':'เปิดฝน');ui('weather',showers());
  ui('fog',fogMode);
  $('pane').setAttribute('aria-label',(tapping?'แตะเล่นที่':fogMode?'วาดบนกระจกที่':'ซ่อนหรือแสดงเมนูที่')+places[scene]);
  ui('idle',!tapping&&!fogMode);ui('taps',tapping);
  const action=pausing()?'เล่นภาพเคลื่อนไหว':'หยุดภาพเคลื่อนไหว';
  $('still').title=action;$('still').setAttribute('aria-label',action);$('still').querySelector('use').setAttribute('href',pausing()?'#play':'#pause');
  $('hours').value=mins;$('clockValue').value=fmt(mins);$('live').checked=live;
  $('nowSeason').textContent=({wet:'ฤดูฝน',hot:'ฤดูร้อน',cool:'ฤดูหนาว'})[seas()];all('[data-season]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.season===season)));
  all('[data-hour]').forEach(b=>b.setAttribute('aria-pressed',String(!live&&Number(b.dataset.hour)===mins)));
}
function layout(){
 const aspect=w/h;let portion=clamp(aspect/1.48,[.47,.512,.46,.494][scene],1);
 const left=[.427,.528,.97,.79][scene]*(1-portion);
 tw=w/portion;th=h;x0=-tw*left;y0=0;
 if(aspect>1.77){const bound=scene===1?.94:scene===3?0:.59;th=h*Math.min(scene===3?1.135:1.54,aspect/1.77);y0=-(th-h)*bound}
}
function base(){
 if(!imgDay||!w)return;layout();night=nite();
 const evening=Math.exp(-(((mins-1060)/88)**2)),dawn=Math.exp(-(((mins-392)/83)**2));warm=clamp(evening*.95+dawn*.74+.16*(seas()==='hot'));
 style('night',night);style('sun',(.2+.72*warm+.33*night).toFixed(2));style('shadow',(86+Math.cos(mins/1440*TAU)*19+sin(mins/1440*TAU)*36)+'deg');
 style('light',(.95+.13*warm-night*.37-(showers()?.07:0)).toFixed(2));
 const c=model;c.save();c.scale(c.canvas.width/w,c.canvas.height/h);
 c.drawImage(imgDay,x0,y0,tw,th);
 if(imgNight&&night>0){c.save();c.globalAlpha=night;c.drawImage(imgNight,x0,y0,tw,th);c.restore()}
 else if(night>0&&!ART[scene][1]){
  c.save();c.globalAlpha=night;c.globalCompositeOperation='multiply';rect(c,'#46517c',0,0,w,h);c.globalCompositeOperation='source-over';rect(c,'#0719394a',0,0,w,h);c.restore();
  const rand0=seeded(144);c.save();c.globalAlpha=night;
  for(let i=0;i<52;i++){const x=rand0()*w,y=rand0()*h*.25;dot(c,x,y,.4,.62,'#ffe2bb92')}
  let mx=xq(scene===0?.49:.785),my=h*.17;glow(c,mx,my,48,'#fcdab970');dot(c,mx,my,8,8,'#f6e8c2ef');
  let lights=scene===0?[[.137,.56],[.325,.55],[.58,.56],[.742,.555],[.806,.56],[.932,.555]]:[[.891,.478],[.904,.478],[.72,.485],[.58,.486],[.351,.488]];
  for(const [x,y] of lights){glow(c,xq(x),yq(y),13,'#ffb53990');dot(c,xq(x),yq(y),1.8,1.6,'#ffdead');if(scene===2||x>.58)for(let i=0;i<12;i++){const xx=xq(x)+(rand0()-.5)*9,yy=yq((scene===2?.514:.633)+.08*rand0());line(c,xx,yy,xx+rand0()*4,yy,'#ffe39546',.9)}}
  c.restore()
 }
 if(night<.98){
  c.save();c.globalAlpha=warm*(1-night);let x=h*(mins<720?.04:1.35),y=h*.23;const g=c.createRadialGradient(x,y,0,x,y,w*.97);g.addColorStop(0,'#ffdaa579');g.addColorStop(.34,'#eda35231');g.addColorStop(.88,'#cf705010');g.addColorStop(1,'#70596320');rect(c,g,0,0,w,h);
  if(scene===3&&!evening){rect(c,'#5095cc21',0,0,w,h)}
  c.restore();
 }
 if(seas()==='cool')rect(c,'#b1d9ea0b',0,0,w,h);if(seas()==='hot')rect(c,'#fc985412',0,0,w,h);
 if(showers()){let g=c.createLinearGradient(0,0,0,h);g.addColorStop(0,'#18365148');g.addColorStop(.62,'#5c739721');g.addColorStop(1,'#0b264331');rect(c,g,0,0,w,h)}
 c.restore();
}
let frost=off(),wipe=off(),wiper=wipe.getContext('2d'),fogLevel=.2,trailTime=-99999,regrowAt=-1,puff=0,fogTarget=.2;
const gentle=()=>fogMode?.83:showers()?.175:.025;
function fogBank(clear=false){
 if(!w||!imgDay)return;
 const f=frost.getContext('2d'),fw=mist.canvas.width,fh=mist.canvas.height;
 if(frost.width!==fw||frost.height!==fh){
   const old=(!clear&&regrowAt>0)?off():null;
   if(old){old.width=wipe.width;old.height=wipe.height;old.getContext('2d').drawImage(wipe,0,0)}
   resizeCtx(f,fw,fh);resizeCtx(wiper,fw,fh);if(old)wiper.drawImage(old,0,0,fw,fh)
 }
 if(clear){wiper.clearRect(0,0,fw,fh);regrowAt=-1}
 const blurred=off();blurred.width=Math.max(20,Math.floor(fw/15));blurred.height=Math.max(20,Math.floor(fh/15));
 let b=blurred.getContext('2d');b.imageSmoothingEnabled=true;b.imageSmoothingQuality='high';b.drawImage(model.canvas,0,0,blurred.width,blurred.height);f.imageSmoothingEnabled=true;f.imageSmoothingQuality='high';f.drawImage(blurred,0,0,fw,fh);
 let grad=f.createLinearGradient(0,0,fw*.2,fh);grad.addColorStop(0,night>.62?'#a6bacc48':'#dbe9ea74');grad.addColorStop(.45,night>.62?'#c2d5d44e':'#d4e6e484');grad.addColorStop(1,night>.62?'#8b9fbc9b':'#e7e9e8a0');rect(f,grad,0,0,fw,fh);
 const r=seeded(712);for(let j=0;j<fw*fh/44;j++){rect(f,j%2?'#17263412':'#fffbef23',r()*fw,r()*fh,r()*1.5+.2,r()*1.35+.4)}
 drawFog();
}
function drawFog(){
 const c=mist,W=c.canvas.width,H=c.canvas.height;c.clearRect(0,0,W,H);if(!W||!H)return;
 c.save();c.globalAlpha=fogLevel;c.drawImage(frost,0,0);c.restore();
 if(fogLevel<.6){let g=c.createRadialGradient(W*.55,H*.43,Math.min(W,H)*.18,W*.55,H*.43,Math.max(W,H)*.58);g.addColorStop(0,'#e5efec00');g.addColorStop(.55,'#e5efec03');g.addColorStop(1,'#d0e3e829');c.fillStyle=g;c.fillRect(0,0,W,H)}
 c.save();c.globalCompositeOperation='destination-out';c.drawImage(wipe,0,0);c.restore()
}
function wipeAlong(a,b){let c=wiper;c.save();c.scale(c.canvas.width/w,c.canvas.height/h);c.lineCap='round';c.lineJoin='round';
 const brush=clamp(Math.min(w,h)*.058,14,34);for(let i of [1.26,1.06,1])line(c,a.x,a.y,b.x+.005,b.y+.005,i===1?'#fff':'#ffffff54',brush*i);c.restore();trailTime=time;regrowAt=time+8000;
 if(!fogQueued)fogQueued=requestAnimationFrame(()=>{fogQueued=0;drawFog()})}
let fogQueued=0;
function bead(c,x,y,s,k=1){
 c.save();c.translate(x,y);c.scale(s,s*k);
 dot(c,.22,.66,1.06,1.09,'#0d213a27');dot(c,0,0,1,1,'#25313956');dot(c,0,.32,.78,.56,'#dbe9e469');dot(c,-.29,-.51,.34,.18,'#fffcf5c8');
 c.beginPath();c.arc(0,0,.91,.39,1.98);c.strokeStyle='#faf4da90';c.lineWidth=.18;c.stroke();c.restore();
}
function drops(){
 const c=beads; c.clearRect(0,0,c.canvas.width,c.canvas.height);
 if(!showers())return;
 c.save();c.scale(c.canvas.width/w,c.canvas.height/h);let r=seeded(312);let count=Math.round(Math.max(180,w*h/920));
 for(let i=0;i<count;i++){let x=r()*w,y=r()*h,s=.35+Math.pow(r(),4)*2.45;bead(c,x,y,s,1+r()*.52)}c.restore();
}
let trackMs=3600,time=0,last=0,raf=0,fogTick=0,firstTap=-500;
// Reuse small soft stamps, especially on phones during a burst of taps.
function stamp(rgb){
 const tile=off();tile.width=tile.height=64;
 const c=tile.getContext('2d'),g=c.createRadialGradient(32,32,.1,32,32,32);
 g.addColorStop(0,'rgba('+rgb+',1)');g.addColorStop(1,'rgba('+rgb+',0)');
 rect(c,g,0,0,64,64);return tile
}
const ember=stamp('255,191,81');
const rainList=Array.from({length:24},(_,i)=>{let r=seeded(271+i*4209);return {x:r(),delay:r(),k:r()*.8+.5,s:r()*.65+.65,a:r()*9}});
function rainFrame(t){
 const c=drip;c.clearRect(0,0,c.canvas.width,c.canvas.height);if(!showers())return;
 c.save();c.scale(c.canvas.width/w,c.canvas.height/h);
 for(let i=0;i<Math.min(24,Math.ceil(w/36));i++){
  const p=rainList[i],d=(p.delay+t*.000062*p.k)%1,y=h*(1.12*d-.05)-sin(d*31)*3,x=p.x*w+sin(12*d+p.a)*4+cos(41*d)*.45;
  line(c,x-.9,y-31*p.s,x,y,'#3849581f',2.8*p.s);line(c,x-1.4,y-23*p.s,x-.7,y,'#fff9ed42',.6*p.s);bead(c,x,y,2.1*p.s,1.45+sin(p.a+d*16)*.23)
 }
 for(let i=0;i<Math.min(115,Math.round(w*.12));i++){const x=(i*.618*w+t*.000036*w)%w,y=((i*.053+t*.0006*(1+i%5/20))%1)*h;line(c,x-1.5,y-8,x,y,'#e4f1fc3b',.65)}
 c.restore()
}
function ripple(c,x,y,r,a){c.save();c.globalAlpha=clamp(a);c.lineWidth=.8+Math.min(1,a);
 c.beginPath();c.ellipse(x,y,r,r*.24,-.016,0,TAU);c.strokeStyle='#1332377a';c.stroke();
 c.beginPath();c.ellipse(x,y-.82,r*.99,r*.24,-.016,.3,5.74);c.strokeStyle='#fff7cfca';c.stroke();c.restore()}
function mote(c,x,y,alpha,r=1.6){
 const q=r*6.25;if(x+q<0||x-q>w||y+q<0||y-q>h)return;
 c.save();c.globalAlpha=clamp(alpha)*.68;c.globalCompositeOperation='screen';c.drawImage(ember,x-q,y-q,2*q,2*q);c.globalAlpha=clamp(alpha);dot(c,x,y,r,r,'#fff7b7');c.restore()
}
// Reference points on the painted track in the two 1440 x 960 plates.
// The return straight and the inside of the bend have the same tangent at their joins.
const laneAnchors=[
 [-170,822],[25,782],[225,751],[408,720],[554,693],[646,673],
 [703,658],[743,645.5],[766,634.5],[774.5,625.5],[764,616],
 [731,608.5],[652,600.9],[527,596],[361,591],[175,587],[-110,582]];
const stepLength=1.16,cycleTime=742,viewDist=816,vanishY=520;
const athleteSize=y=>(y-vanishY)*.631;
function trackSamples(){
 const points=[];
 let distance=0,arc=0;
 for(let i=0;i<laneAnchors.length-1;i++){
  const a=laneAnchors[Math.max(i-1,0)], b=laneAnchors[i], c=laneAnchors[i+1], d=laneAnchors[Math.min(laneAnchors.length-1,i+2)];
  const tangent=(p,q,r)=>{const len=Math.hypot(r[0]-p[0],r[1]-p[1]);
   return [(r[0]-p[0])/len,(r[1]-p[1])/len]};
  const m=tangent(a,b,c),n=tangent(b,c,d),k=Math.hypot(c[0]-b[0],c[1]-b[1]);
  for(let j=0;j<32;j++){
   const z=j/32,u=1-z;
   const [x,y]=[0,1].map(t=>b[t]*u*u*(1+2*z)+c[t]*z*z*(1+2*u)+k*u*z*(u*m[t]-z*n[t]));
   if(points.length){
    const last=points.at(-1),dy=y-last.y,dx=x-last.x;
    arc+=Math.hypot(dx,dy);
    const f=dy/(y-vanishY),sx=dx-(x-720)*f,sz=-viewDist*f;
    const len=Math.hypot(sx,sz);
    last.side=sx/len;last.away=sz/len;
    last.nx=-dy/Math.hypot(dx,dy);last.ny=dx/Math.hypot(dx,dy);
    distance+=len/athleteSize(y)
   }
   points.push({x,y,arc,distance})
  }
 }
 points.pop();return points;
}
const route=trackSamples(),endOfPath=route.at(-1);
function along(dist,key='distance'){
 let i=0,j=route.length-1;
 while(j-i>1){let m=(i+j)>>1;if(route[m][key]<=dist)i=m;else j=m}
 const a=route[i],b=route[j],u=clamp((dist-a[key])/(b[key]-a[key]));
 const val=k=>mix(a[k],b[k],u);
 return {x:val('x'),y:val('y'),nx:val('nx'),ny:val('ny'),side:val('side'),away:val('away')}
}


// One full gait cycle, expressed in body heights. During stance the shoe stays
// on a fixed point of the lane. Only the airborne shoe follows the swing curve.
const liftOff=.315,contact=.188;
const swing=[
 [liftOff,contact-liftOff*stepLength,0,.72],[.37,-.217,.039,1.08],
 [.46,-.249,.14,1.23],[.54,-.18,.208,1.1],[.63,-.052,.211,.83],
 [.72,.102,.151,.49],[.82,.212,.078,.16],[.91,.235,.029,-.055],[1,.188,0,0]
];
function betweenKeys(seq,ph,ix){
 let i=1;while(i<seq.length-1&&seq[i][0]<ph)i++;
 const a=seq[Math.max(i-2,0)],b=seq[i-1],c=seq[i],d=seq[Math.min(seq.length-1,i+1)];
 const h1=c[0]-b[0],u=clamp((ph-b[0])/h1),v=1-u;
 return (1+2*u)*v*v*b[ix]+(1+2*v)*u*u*c[ix]+h1*u*v*(v*(c[ix]-a[ix])/(c[0]-a[0])-u*(d[ix]-b[ix])/(d[0]-b[0]))
}
function gait(phase){
 const hipH=.508-.029*cos(TAU*(phase-.13)*2);
 const legs=[-1,1].map((s,i)=>{
  const ph=(phase+.5*i)%1,ground=ph<liftOff;
  const forward=ground?contact-ph*stepLength:betweenKeys(swing,ph,1);
  const z=ground?0:betweenKeys(swing,ph,2);
  const pitch=ground?.72*Math.pow(clamp((ph-.145)/.17),1.75):betweenKeys(swing,ph,3);
  const ax=forward-.056*cos(pitch)+.033*sin(pitch),az=z+.056*sin(pitch)+.033*cos(pitch);
  const dz=hipH-az,hyp=Math.hypot(ax,dz),kneeFlex=Math.sqrt(Math.max(0,.251*.251-hyp*hyp*.25))/hyp;
  const kx=ax/2+dz*kneeFlex,kz=(az+hipH)/2+ax*kneeFlex;
  const pump=sin(TAU*(ph-.123));
  const upper=-.218+pump*.733,lower=1.73+.53*pump;
  const ex=.047+.175*sin(upper),ez=hipH+.286-.175*cos(upper);
  return {s,ph,ground,forward,z,pitch,ax,az,kx,kz,ex,ez,hx:ex+.181*sin(lower),hz:ez-.181*cos(lower)}
 });
 return {legs,hipH}
}
const passage=endOfPath.distance*cycleTime/stepLength;
function drawAthlete(c,ms){
 if(ms>passage||!tw)return;
 const distance=ms*stepLength/cycleTime,pt=along(distance);
 const scale=athleteSize(pt.y),X=xq(pt.x/1440),Y=yq(pt.y/960),H=scale*th/960;
 if(X<-H||X>w+H)return;
 const depth=pt.away,side=pt.side;
 const heading=side>=0?1:-1;
 const phase=(ms/cycleTime)%1,{legs,hipH}=gait(phase);
 const shadow=night>.46?'#1c1923':'#461f23';
 const dark=night>.5?'#171d25':'#202933',sports=night>.5?'#ae6741':'#3c565a';
 const highlight=night>.5?'#e39963':'#80877c',skin=night>.5?'#916146':'#a66e4f',rim='#e4ae74';
 const bodyRatio=Math.min(1.08,Math.max(.72,tw/1440/(th/960)));
 function project(f,z,b=0){
  const dz=depth*f-side*b;
  const x=(side*f+depth*b)-(pt.x-720)/viewDist*dz;
  return [x*bodyRatio,-z-((pt.y-vanishY)-scale*z)*dz/viewDist]
 }
 const P=(a,b,u=0)=>project(a,hipH+b,u);
 c.save();c.translate(X,Y);c.scale(H,H);
 c.lineCap='round';c.lineJoin='round';
 c.globalAlpha=.33;dot(c,0,.009,.154,.023,shadow);
 c.globalAlpha=.19;dot(c,-.119,.015,.238,.019,shadow);c.globalAlpha=.97;
 const stroke=(a,b,r,col)=>line(c,...a,...b,col,r);
 function muscle(a,b,r,R,col){
  const angle=Math.atan2(b[1]-a[1],b[0]-a[0]),len=Math.hypot(b[0]-a[0],b[1]-a[1]);
  c.save();c.translate(...a);c.rotate(angle);
  c.fillStyle=col;c.beginPath();c.moveTo(0,-r);c.lineTo(len,-R);c.arc(len,0,R,-Math.PI/2,Math.PI/2);c.lineTo(0,r);c.arc(0,0,r,Math.PI/2,Math.PI*1.5);c.fill();c.restore()
 }
 const blend=(a,b,k)=>[mix(a[0],b[0],k),mix(a[1],b[1],k)];
 function leg(L){
  const {s,ph,ax,az,forward,z,pitch,kx,kz}=L;
  const tone=s===heading?skin:'#744935';
  const hip=P(0,0,.054*s),k=project(kx,kz,.047*s);
  const footloc=along(distance+forward);
  const sole=[((footloc.x-pt.x)*tw/1440)/H+footloc.away*.032*s*bodyRatio,
               ((footloc.y-pt.y)*th/960)/H-z+footloc.side*.032*s*(footloc.y-vanishY)/viewDist];
  const ankle=project(ax,az,.032*s),toe=project(forward,z,.032*s);
  const rear=project(forward-.089*cos(pitch),z+.089*sin(pitch),.032*s);
  const heel=[sole[0]+rear[0]-toe[0],sole[1]+rear[1]-toe[1]];
  const lift=[sole[0]+ankle[0]-toe[0],sole[1]+ankle[1]-toe[1]];
  if(L.ground)dot(c,sole[0],sole[1]+.002,.045,.009,'#201b1aa1');
  muscle(k,blend(k,lift,.32),.024,.029,tone);
  muscle(blend(k,lift,.32),lift,.029,.014,tone);
  stroke(blend(k,lift,.76),lift,.035,'#d2c4a3');
  stroke([sole[0],sole[1]-.016],[heel[0],heel[1]-.016],.035,night>.5?'#e2b683':'#be7348');
  stroke([sole[0],sole[1]-.004],[heel[0],heel[1]-.004],.015,'#ffe8c2');
  muscle(hip,k,.046,.028,tone);
  muscle(hip,blend(hip,k,.58),.053,.044,dark)
 }
 function arm(L){
  const s=L.s,shoulder=P(.044,.28,.098*s),el=project(L.ex,L.ez,.125*s),hand=project(L.hx,L.hz,.094*s);
  const tone=s===heading?skin:'#744935';
  muscle(shoulder,el,.029,.019,tone);muscle(el,hand,.021,.014,tone);
  dot(c,...hand,.019,.022,tone);
  muscle(shoulder,blend(shoulder,el,.45),.034,.032,sports);
  stroke(shoulder,blend(shoulder,el,.25),.009,highlight)
 }
 const near=legs[heading>0?1:0],far=legs[heading>0?0:1];
 leg(far);leg(near);
 muscle(P(0,-.012),P(.005,.045),.063+.023*depth,.062+.02*depth,dark);
 arm(far);
 const pelvis=P(0,.045),waist=P(.009,.138),back=P(.041,.263);
 muscle(pelvis,waist,.071+.024*depth,.064+.016*depth,sports);
 muscle(waist,back,.064+.016*depth,.074+.027*depth,sports);
 stroke(P(.042,.293,-.067),P(.042,.293,.067),.013,highlight);
 stroke(P(.038,.312),P(.053,.368),.051,skin);
 const head=P(.067,.411);
 dot(c,...head,.052,.066,skin);dot(c,...P(.058,.427),.057,.055,dark);
 dot(c,...P(.056,.4),.047*depth+.005,.038,dark);
 stroke(P(.049,.469),P(.074,.475),.009,rim);
 arm(near);
 c.restore()
}


function car(c,t){
 const phase=(t+3040)%18700/4050;
 if(phase>1)return;
 let x=w*1.13-(w+tw*.34)*phase,y=yq(.994),s=clamp(tw*.0009,.44,1.22);
 c.save();c.translate(x,y);c.scale(s,s);c.globalAlpha=.73;
 let g=c.createLinearGradient(-124,0,160,0);g.addColorStop(0,'#1a242a32');g.addColorStop(.18,'#29343e');g.addColorStop(.63,'#344655');g.addColorStop(1,'#33324000');
 for(let q=0;q<6;q++){c.save();c.translate(q*5,0);c.globalAlpha=.19;c.fillStyle=g;
 c.beginPath();c.moveTo(-124,-5);c.quadraticCurveTo(-128,-29,-75,-33);c.lineTo(-28,-56);c.lineTo(49,-55);c.lineTo(90,-32);c.lineTo(120,-26);c.lineTo(123,-3);c.closePath();c.fill();c.restore()}
 dot(c,-73,-4,15,14,'#141b20');dot(c,78,-4,15,14,'#171c21');line(c,-20,-53,49,-52,'#dcc0979a',1.5);line(c,-78,-31,105,-31,'#c1935d6e',1);
 glow(c,-111,-20,34,'#ffdb91d0');glow(c,107,-21,29,'#ef4926f0');
 line(c,-122,-21,-67,-20,'#fff0b690',3);line(c,97,-21,140,-21,'#f9773bc1',3);
 let tail=c.createLinearGradient(100,0,250,0);tail.addColorStop(0,'#ff5426c9');tail.addColorStop(1,'#ffc37000');
 rect(c,tail,102,-22,142,2);c.restore()
}
// Window jambs in the shared 1440 × 960 painting. Each set is a recessed pane,
// not a screen-space rectangle. Keep frames, balconies and wires unlit.
// [top left x,y, top right x,y, height at right, lean, number of panes]
const rooms=[
 [132,331,150,336,7,-3,2],[220,353,241,355,7,-2,2],
 [278,388,297,388,7,-2,2],[324,412,344,409,8,-2,2],
 [253,445,272,445,9,-2,2],[302,504,322,502,10,-2,2],
 [224,540,244,540,10,-2,2],[299,572,317,570,10,-2,2],
 [827,506,842,506,5,.3,2],[773,541,787,541,5,.3,2],
 [843,541,859,541,5,.3,2],[874,559,891,559,5,.4,2],
 [797,596,813,596,5,.3,2],[863,596,879,596,5,.3,2],
 [873,615,886,615,5,.2,2],[797,635,809,635,5,.3,2],
 [1200,205,1219,205,5,2,2],[1224,267,1249,267,6,2,2],
 [1148,340,1171,340,7,2,2],[1295,339,1319,339,8,2,2],
 [1091,424,1113,424,8,2,2],[1221,424,1244,424,8,2,2],
 [1268,475,1288,475,12,3,2],[1241,535,1261,535,21,6,2],
 [1309,535,1330,535,21,5,2]
];
function selectWindow(pt,held){
 const candidates=[];
 for(let i=0;i<rooms.length;i++){
  const [x,y,X,Y,b,skew]=rooms[i];
  const u=xq((x+X+skew)/2880),v=yq(((y+Y)/2+b/2)/960);
  if(u<14||u>w-14||v<10||v>h-10)continue;
  const d=Math.hypot(pt.x-u,pt.y-v);
  const already=events.find(e=>e.type==='room'&&e.id===i);
  candidates.push({id:i,d:d+(already?Math.max(w,h)*1.5:0)});
 }
 candidates.sort((a,b)=>a.d-b.d);
 const selected=candidates[0];
 if(!selected)return;
 const id=selected.id;
 events=events.filter(e=>e.type!=='room'||e.id!==id);
 if(events.length>=9)events.shift();
 events.push({type:'room',id,at:time-(held?1200:0),d:5100+((id*637)%1600)});
}
function windowLight(c,id,a){
 const [x,y,X,Y,b,dx,n]=rooms[id];
 const fade=u=>{u=clamp(u);return u*u*(3-2*u)};
 const alpha=(.68+.22*night)*(.34+.66*fade(a/.045))*fade((1-a)/.29);
 c.save();c.translate(x0,y0);c.scale(tw/1440,th/960);
 c.transform(1,(Y-y)/(X-x),dx/b,1,x,y);
 const cw=X-x,step=cw/n;
 const wash=c.createLinearGradient(0,0,0,b);
 const amber=id%4!==1;
 wash.addColorStop(0,amber?'#c58749':'#8daba1');wash.addColorStop(.38,amber?'#ffda8f':'#deebc6');wash.addColorStop(1,amber?'#f9bb63':'#adcbba');
 for(let i=0;i<n;i++){
  c.globalAlpha=alpha*(i===0?1:.79);
  rect(c,wash,i*step+.5,0,step-1,b);
  if(b>14){rect(c,'#3b3235ab',i*step+.5,b*.38,step-1,1.4)}
 }
 c.restore()
}

function flicker(x,y,r,a){if(a>.01){air.save();air.globalAlpha=a;air.globalCompositeOperation='screen';glow(air,x,y,r,'#ffbb54bb');air.restore()}}

// Short, matte, tapered air currents. Follow the photographed curve; leaves
// drift behind, lift from the track, tumble and settle without a luminous head.
function breeze(c,e,progress,still){
 const start=clamp(arcAtLeft(),0,837);
 const stop=2*970-start*.92;
 const u=still?.49:progress;
 const center=start-120+(stop-start+240)*(u+sin(Math.PI*(u-.5))*.07);
 const wgt=still?.74:clamp(Math.min(1,u*5,(1-u)*4));
 if(wgt<=0)return;
 c.save();c.translate(x0,y0);c.scale(tw/1440,th/960);
 const r=e.k, deflect=[-8,6,18,-19][r];
 function point(s,offset,lift){
  const p=along(s,'arc'),scale=clamp((p.y-554)/124,.26,1.45);
  return [p.x+offset*p.nx*scale,p.y+(offset*p.ny-lift)*scale,scale];
 }
 const gust=(j)=>{
  const len=[242,161,119,75][j]*(.78+e.force*.12);
  const front=center+[0,34,-57,-138][j];
  const shift=deflect+[0,7,-6,14][j];
  let left=[],right=[];
  for(let i=0;i<=29;i++){
   const t=i/29,s=front+len*(.32-t);
   const p=point(s,shift+sin(t*5+r+u*9+j)*3,6+sin(t*TAU+r+4*u)*2.4);
   const b=clamp(Math.sin(t*Math.PI))**1.7*p[2]*(j===0?2.6:1.5);
   const a=along(s,'arc');
   left.push([p[0]+b*a.nx,p[1]+b*a.ny]);right.push([p[0]-b*a.nx,p[1]-b*a.ny])
  }
  c.beginPath();c.moveTo(...left[0]);for(const p of left.slice(1))c.lineTo(...p);
  for(const p of right.reverse())c.lineTo(...p);c.closePath();
  c.globalAlpha=wgt*[.31,.21,.17,.12][j];c.fillStyle=night>.45?'#d0dce1':'#fff2d8';c.fill()
 };
 for(let j=0;j<4;j++)gust(j);
 for(let j=0;j<5+Math.floor(e.force*.5);j++){
  const seed=j*1.766+r*39.19,d=2*Math.PI*u*1.82+seed;
  const s=center-37-j*25+47*cos(seed)+9*sin(d);
  const p=point(s,deflect+19*cos(seed*6)+8*sin(d),0);
  const rise=(5+26*Math.pow(.5+.5*cos(d),1.7))*(.88+.32*sin(seed));
  const size=p[2]*(.69+.38*cos(j*4.17));
  c.save();c.translate(p[0],p[1]);c.globalAlpha=wgt*.32;
  dot(c,0,1,6*size,1.5*size,'#381c1b');
  c.translate(0,-p[2]*rise);c.rotate((d+sin(d*.8))*.83);c.scale(size,size*(.35+.65*Math.abs(cos(d*1.5))));
  c.globalAlpha=wgt*.91;c.fillStyle=['#b89c54','#956039','#d7b977','#ab7948','#747246'][j%5];
  c.beginPath();c.moveTo(-7,1);c.quadraticCurveTo(-1,-6,7,-1);c.quadraticCurveTo(1,4,-7,1);c.fill();
  line(c,-8,1,4,-.5,'#5839239e',.75);c.restore()
 }
 c.restore()
}
function arcAtLeft(){
 const edge=-x0*1440/tw;
 return route.find(p=>p.x>=edge)?.arc||0;
}
function releaseWind(held){
 const old=events.filter(e=>e.type==='wind');
 const latest=old.at(-1);
 if(latest&&time-latest.at<220){latest.force=Math.min(4,latest.force+1);return}
 if(old.length>=3)events.splice(events.indexOf(old[0]),1);
 const duration=1650-energy*63;
 events.push({type:'wind',at:time,d:duration,k:step%4,force:Math.min(4,energy)})
}

function frameWorld(t,fixed=false){
 let c=air;c.clearRect(0,0,c.canvas.width,c.canvas.height);c.save();c.scale(c.canvas.width/w,c.canvas.height/h);
 if(!fixed){
 if(scene===0||scene===2){
  for(let i=0;i<40;i++){
   const y=scene===0?.69+(i*.087%1)*.24:.527+(i*.137%1)*.094,x=scene===0?.548+(i*.0781%1)*.44:.11+(i*.0187%1)*.81;
   let xx=xq(x)+3*sin(t*.0008+i),yy=yq(y);
   const z=clamp(.3+.7*sin(i*2.58+t*.0012));
   line(c,xx,yy,xx+z*(i%7+2),yy,'rgba(255,246,213,'+(.4*z)+')',1.2)
  }
  if(scene===0&&showers())for(let i=0;i<4;i++){let f=(t*.0004+i*.42)%1;ripple(c,xq(.53+i*.092),yq(.76+i*.043),3+f*15,.44*(1-f))}
  if(scene===2){for(let i=0;i<9;i++){let a=t*.0008+i*2.3,xx=xq(.19+i*.094)+13*cos(a*.37),yy=yq(.81-.09*sin(i*2))+16*sin(a*.39);mote(c,xx,yy,(.32+.55*night)*(.57+.43*sin(a)),1.5)}
    flicker(xq(.901),yq(.48),12,night*(.5+sin(t*.0005)*.2))}
 }
 if(scene===1)car(c,t);
 if(scene===3){drawAthlete(c,trackMs);}
 let count=seas()==='hot'?8:4;
 if(scene!==3&&scene!==1&&!showers())for(let i=0;i<count;i++){const z=(t/16000+i*.187)%1;let x=w*(.08+.87*((i*.3721)%1))+28*sin(t*.0005+i*4);let y=h*(.84-z*.73);mote(c,x,y,(.16+.36*warm)*sin(z*Math.PI),1.16)}
 }
 for(const e of events){
  let age=t-e.at;if(age<0)continue;let a=age/e.d;if(a>1)continue;
  const alpha=clamp(Math.min(1,(1-a)*2.2));
  if(e.type==='water'){let xx=xq(e.x),yy=yq(e.y);ripple(c,xx,yy,(3+Math.sqrt(a)*40)*e.k,alpha);if(a>.14)ripple(c,xx,yy,(3+Math.sqrt(a-.14)*26)*e.k,alpha*.66);if(a<.18)mote(c,xx,yy-8*sin(a/.18*Math.PI),1-a/.18,1.85)}
  if(e.type==='fly'){const xx=e.x*w+sin(e.q+5*a)*14+a*e.v,yy=h*e.y-92*a+25*sin(e.q+4*a);mote(c,xx,yy,alpha*(.7+.3*cos(e.q+8*a)),e.k)}
  if(e.type==='room')windowLight(c,e.id,a);
  if(e.type==='wind')breeze(c,e,a,fixed);

if(e.type==='tap'){const rt=5+Math.sqrt(a)*17;c.beginPath();c.arc(w*e.x,h*e.y,rt,0,TAU);c.strokeStyle='rgba(255,246,210,'+(1-a)*.72+')';c.lineWidth=1.35;c.stroke()}
 }c.restore()
}
function enqueue(e){

if(e.type==='tap'&&events.some(p=>p.type==='tap'&&Math.abs(e.at-p.at)<45))return;
 events.push(e);if(events.length>42)events.shift()
}
function tapAt(pt){
 let x=pt.x/w,y=pt.y/h;
 let paused=pausing();if(paused)events=[];
 energy=time-firstTap<420?Math.min(energy+1,6):0;firstTap=time;step++;
 const add=(e,delay=0)=>enqueue({...e,at:paused?time-e.d*.32:time+delay});
 if(!paused&&scene!==3&&scene!==1)add({type:'tap',x,y,d:420});
 if(scene===0){
  let ax=(pt.x-x0)/tw,ay=(pt.y-y0)/th;
  const safeX=clamp(ax,.50,Math.min(.94,(w-x0)/tw-.038)),safeY=clamp(ay,Math.max(.8-.16*safeX,.715),Math.min(.95,safeX*.92+.34));
  for(let i=0;i<(paused?1:Math.min(3,1+Math.floor(energy/2)));i++)add({type:'water',x:safeX+i*.021+(rand()-.5)*.028,y:safeY-.024*i,k:(.83+rand()*.4)*(1-.17*i),d:1650},i*164);
 }else if(scene===1){selectWindow(pt,paused)
}else if(scene===2){for(let i=0;i<3+(energy>2);i++)add({type:'fly',x:clamp(x+rand()*.13-.06,.03,.97),y:clamp(y*.34+.53+rand()*.15,.65,.93),q:rand()*TAU,v:rand()*110-55,k:1.5+rand()*1.3,d:2400+rand()*2200},i*48)}
 else releaseWind(paused);

if(paused){frameWorld(time,true);say('ภาพหยุดอยู่ · แตะ ▶ เพื่อดูการเคลื่อนไหว')}else frameWorld(time)
}

document.querySelector('.places').innerHTML=places.map((p,i)=>'<button data-place="'+i+'">'+p+'</button>').join('');
let painting=false,prevPoint,activeFinger=null,pendingSize=0,cachedDay='',lastDate='';
function fit(){
 if(!$('chan').open||!imgDay)return;let R=$('pane').getBoundingClientRect();w=R.width;h=R.height;if(w<=5||h<=5)return;
 const px=clamp(window.devicePixelRatio||1,1,1.7),factor=Math.min(px,1440/w,1120/h),lite=Math.min(px,950/w,730/h);
 for(const [c,k] of [[model,factor],[mist,lite],[beads,lite],[air,lite],[drip,lite]])resizeCtx(c,w*k,h*k);

 base();fogBank(regrowAt<0);drops();render(true);
}
function render(force=false){
 if(!w||!h||!imgDay||!$('chan').open)return;
 let frozen=pausing();
 if(force||!frozen){
  frameWorld(time,frozen);rainFrame(time);
  if(force||Math.abs(fogLevel-fogTarget)>.003||regrowAt>0&&time>regrowAt){
    if(!frozen){fogLevel+=(fogTarget-fogLevel)*(fogTarget>fogLevel?.125:.067);
      if(regrowAt>0&&time>regrowAt&&!painting&&time-fogTick>160){
       wiper.save();wiper.globalCompositeOperation='destination-out';rect(wiper,'#0000000e',0,0,wiper.canvas.width,wiper.canvas.height);wiper.restore();fogTick=time;
       if(time-regrowAt>11700){wiper.clearRect(0,0,wiper.canvas.width,wiper.canvas.height);regrowAt=-1;fogTarget=gentle()}
      }}
    drawFog()
  }
 }
}
function startLoop(){
 if(!$('chan').open||!imgDay||!w||raf||pausing()||document.hidden||$('panel').open)return;
 last=performance.now();
 function tick(now){
  if(!$('chan').open||pausing()||document.hidden||$('panel').open){raf=0;return}
  raf=requestAnimationFrame(tick);
  const fps=scene===3&&(trackMs<passage||events.length)?30:(events.length?24:17);
  if(now-last<1000/fps-.6)return;
  let dt=Math.min(105,now-last);last=now;time+=dt;if(scene===3)trackMs=(trackMs+dt)%(passage+5900);puff=Math.max(0,puff-dt/3600);
  if(events.length)events=events.filter(e=>time<e.at+e.d);
  if(!painting&&time-trailTime>6400&&regrowAt<0&&fogTarget>gentle())fogTarget=gentle();
  render();
 }
 raf=requestAnimationFrame(tick)
}
function halt(){if(raf)cancelAnimationFrame(raf);raf=0}
function resetFog(){fogLevel=fogTarget=gentle();trailTime=-99999;regrowAt=-1;puff=0;events=[];firstTap=-9000;energy=0;step=0}
async function choose(id){
 if(id===3)trackMs=3530;halt();scene=id;let t=++token;imgDay=imgNight=null;resetFog();updateLabels();
 try{const [a,b]=await Promise.all([picture(ART[id][0]),nite()>0&&ART[id][1]?picture(ART[id][1]):null]);if(t!==token)return;
 imgDay=a;imgNight=b;fit();startLoop();
 notify('ready', id);
 }catch{if(t===token)notify('error')}
}
function relight(clean=true){
 if(clean)resetFog();updateLabels();if(!imgDay||!$('chan').open)return;
 base();drops();fogBank(clean);render(true);
 if(nite()>0&&ART[scene][1]&&!imgNight){
  const snap=token;picture(ART[scene][1]).then(n=>{if(token!==snap)return;imgNight=n;base();fogBank(false);render(true)}).catch(()=>{})
 }
}
function switchMode(val){
 tapping=val==='tap';fogMode=val==='fog';resetFog();updateLabels();fogBank(true);render(true);
}
function menuGone(val){
 hidden=val;$('chan').classList.toggle('clean',val);$('restore').hidden=!val;
 (val?$('restore'):$('immerse')).focus({preventScroll:true});fit()
}
all('[data-place]').forEach(b=>b.onclick=()=>choose(+b.dataset.place));
$('taps').onclick=()=>switchMode('tap');$('idle').onclick=()=>switchMode('idle');
$('weather').onclick=()=>{rainOverride=!showers();relight(false);if(fogTarget<.6)fogTarget=gentle();if(pausing()){fogLevel=fogTarget;drawFog()}};
$('still').onclick=()=>{if(pausing()){reduced=false;hold=false;events=[];startLoop()}else{hold=true;halt()}updateLabels()};
$('immerse').onclick=()=>menuGone(true);$('restore').onclick=()=>menuGone(false);
$('when').onclick=()=>{halt();$('panel').showModal()};
$('done').onclick=$('accept').onclick=()=>$('panel').close();
$('panel').addEventListener('close',()=>{startLoop();$('when').focus({preventScroll:true})});
$('panel').addEventListener('click',e=>{if(e.target!==$('panel'))return;let b=e.target.getBoundingClientRect();if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)$('panel').close()});
$('hours').oninput=e=>{mins=+e.target.value;live=false;updateLabels();if(pendingSize)return;pendingSize=requestAnimationFrame(()=>{pendingSize=0;relight()})};
$('live').onchange=e=>{live=e.target.checked;if(live)mins=minNow();relight()};
all('[data-hour]').forEach(b=>b.onclick=()=>{mins=+b.dataset.hour;live=false;relight()});
all('[data-season]').forEach(b=>b.onclick=()=>{season=b.dataset.season;rainOverride=null;relight()});
$('fog').onclick=()=>switchMode('fog');
function point(e){const r=$('pane').getBoundingClientRect();return{x:clamp(e.clientX-r.left,0,w),y:clamp(e.clientY-r.top,0,h)}}
const glass=$('pane');
glass.onpointerdown=e=>{
 if(e.button!==0)return;e.preventDefault();if(!imgDay||!w||!h)return;let p=point(e);
 if(tapping){tapAt(p);return}if(!fogMode){menuGone(!hidden);return}
 if(activeFinger!==null)return;
 if(fogLevel<.44){fogTarget=.72;fogLevel=.62}painting=true;activeFinger=e.pointerId;glass.setPointerCapture(e.pointerId);prevPoint=p;wipeAlong(p,p)
};
glass.onpointermove=e=>{if(!painting||activeFinger!==e.pointerId)return;
 const events=e.getCoalescedEvents?.();let list=events&&events.length?events:[e];for(let a of list){let p=point(a);wipeAlong(prevPoint,p);prevPoint=p}};
function release(e){if(e.pointerId!==activeFinger)return;painting=false;activeFinger=null}
glass.onpointerup=glass.onpointercancel=glass.onlostpointercapture=release;
glass.addEventListener('keydown',e=>{
 if(e.key!=='Enter'&&e.key!==' ')return;e.preventDefault();
 if(tapping)tapAt({x:w*.59,y:h*.75});else if(!fogMode)menuGone(!hidden);else{wipeAlong({x:w*.29,y:h*.62},{x:w*.66,y:h*.35})}
});
document.addEventListener('keydown',e=>{if(!$('chan').open||$('panel').open||e.metaKey||e.ctrlKey||e.altKey)return;if(e.key==='Escape'){e.preventDefault();if(hidden)menuGone(false);else $('chan').close();return}if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();choose((scene+(e.key==='ArrowLeft'?3:1))%4)}});
mq.addEventListener('change',()=>{reduced=mq.matches;if(reduced){halt();events=[];render(true)}else startLoop();updateLabels()});
function refreshNow(){if(document.hidden||hold||!$('chan').open)return;let v=minNow(),ss=seasonNow();const changed=live&&v!==mins||season==='auto'&&ss!==lastDate;
 if(live)mins=v;lastDate=ss;if(changed)relight(false)}
document.addEventListener('visibilitychange',()=>{if(document.hidden){halt();activeFinger=null;painting=false}else{refreshNow();startLoop()}});
window.addEventListener('pagehide',halt);window.addEventListener('pageshow',startLoop);
lastDate=seasonNow();
let observer=new ResizeObserver(()=>{let b=glass.getBoundingClientRect();if(Math.abs(b.width-w)>.5||Math.abs(b.height-h)>.5)fit()});observer.observe(glass);


const stage = $('chan');
$('back').onclick = () => stage.close();
stage.addEventListener('close', () => {
  halt();
  token++;
  notify('close');
});
stage.showModal();
$('back').focus({ preventScroll: true });
choose(ART[initialPlace] ? initialPlace : 0);
setInterval(refreshNow, 20000);
