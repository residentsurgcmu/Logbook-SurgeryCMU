import * as T from 'three';
import {tones} from './live.js';
import {chairs} from './model.js';
// Abstract figures built from three instanced shapes. No photos or identifying features.
export function crowd(scene){
 const groups=[new T.SphereGeometry(1,12,9), new T.CylinderGeometry(.82,1,1,12), new T.BoxGeometry()].map(g=>{
  const mesh=new T.InstancedMesh(g,new T.MeshStandardMaterial({roughness:.83}),64*14);
  mesh.frustumCulled=false;mesh.castShadow=true;mesh.count=0;scene.add(mesh);return mesh
 });
 const obj=new T.Object3D();
 return function place(occ,layer,active){
  groups.forEach(o=>o.count=0);
  for(const [k,p] of Object.entries(occ)){
   const {x,z,angle:r}=chairs[k], staff=p.level==='Staff';
   const coat=layer==='academic'?(tones[p.level]||tones.unknown):layer==='clock'?tones[p.clock]:layer==='roles'&&p.role?tones[p.role]:k===active?'#eb7544':staff?'#f9f7ed':['#215660','#226f69','#488f92','#26566a'][p.id%4];
   const pants=staff?'#2a3546':'#25525a',skin=['#d59874','#e4ae87','#c18d74','#e7bf94'][p.id%4],hair=['#34221e','#211d22','#49362d'][p.id%3];
   function part(group,a,b,c,u,v,w,color,rx=0,rz=0){
    const mesh=groups[group],i=mesh.count++;
    obj.position.set(x+a*Math.cos(r)+c*Math.sin(r),b,z-a*Math.sin(r)+c*Math.cos(r));
    obj.rotation.set(rx,r,rz,'YXZ');obj.scale.set(u,v,w);obj.updateMatrix();
    mesh.setMatrixAt(i,obj.matrix);mesh.setColorAt(i,new T.Color(color));
   }
   part(0,0,.724,0,.213,.274,.139,coat);
   part(1,0,.68,0,.157,.27,.135,coat);
   part(1,0,.974,0,.054,.12,.053,skin);
   part(0,0,1.104,-.02,.13,.151,.134,skin);
   part(0,0,1.181,.004,.139,.097,.15,hair);
   part(0,0,1.115,.073,.125,.126,.084,hair);
   if(p.id%3===0)part(0,0,1.134,.166,.074,.077,.07,hair);
   for(const side of [-1,1]){
    part(0,side*.093,.524,-.152,.094,.085,.23,pants);
    part(1,side*.101,.261,-.31,.065,.405,.078,pants,-.08);
    part(0,side*.098,.063,-.35,.078,.055,.139,'#242125');
    part(0,side*.197,.803,-.037,.071,.143,.082,coat,-.55,-side*.14);
    part(0,side*.196,.763,-.193,.052,.055,.141,staff?coat:skin,.13);
    part(0,side*.185,.777,-.324,.051,.034,.071,skin);
    part(0,side*.054,.917,-.098,.009,.071,.01,staff?'#2b7971':'#e8eeed',.35,-side*.66)
   }
   part(2,.089,.853,-.12,.043,.059,.015,staff?'#548883':'#e8efea');
  }
  for(const mesh of groups){
   mesh.instanceMatrix.needsUpdate=true;if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
  }
 }
}
