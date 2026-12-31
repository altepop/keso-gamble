// 仮モデル。基本図形だけで3人の見分けがつく形にする。
import * as T from '../vendor/three.module.min.js';
const mats=new Map();
export const mat=(color,extra={})=>{const k=color+JSON.stringify(extra);if(!mats.has(k))mats.set(k,new T.MeshLambertMaterial({color,...extra}));return mats.get(k);};
const geos=new Map();
const geo=(k,f)=>{if(!geos.has(k))geos.set(k,f());return geos.get(k);};
export function part(kind,size,color,at=[0,0,0],rot=[0,0,0],extra){
 const g=geo(kind+size.join(),()=>({box:()=>new T.BoxGeometry(...size),ball:()=>new T.SphereGeometry(size[0],16,12),tube:()=>new T.CylinderGeometry(size[0],size[1],size[2],size[3]??14),cap:()=>new T.CapsuleGeometry(size[0],size[1],4,12),gem:()=>new T.OctahedronGeometry(size[0]),ring:()=>new T.TorusGeometry(size[0],size[1],8,20)})[kind]());
 const m=new T.Mesh(g,mat(color,extra));m.position.set(...at);m.rotation.set(...rot);m.castShadow=true;return m;
}
export const TEAM_COLORS=['#d93a24','#1d4fa8'];
/** 正面は +X。 */
export function character(char,team){
 const g=new T.Group(),body=new T.Group(),c=TEAM_COLORS[team];g.add(body);const add=(...a)=>{const m=part(...a);body.add(m);return m;};
 const legs=[-1,1].map(s=>{const l=part('box',[.16,.3,.16],'#33241c',[0,.15,s*.13]);body.add(l);return l;});
 if(char==='vdk'){
  add('cap',[.25,.24],'#e9eef2',[0,.55,0]);add('box',[.12,.34,.42],'#5cc3d6',[.17,.55,0]);
  add('ball',[.25],'#f0c49c',[0,1.02,0]);add('tube',[.27,.27,.12],'#2f2a3a',[0,1.15,0]);
  add('gem',[.2],'#7fe6f5',[0,1.42,0],[0,.4,0],{emissive:'#1f8fa8'});add('box',[.42,.1,.1],'#4a4458',[.35,.6,.2]);
 }else if(char==='ishihara'){
  add('cap',[.34,.2],'#f7f3e6',[0,.58,0]);for(const z of [-.18,0,.18])add('box',[.7,.12,.09],'#2d8a57',[0,.6,z]);
  add('ball',[.27],'#e8b58c',[0,1.08,0]);add('ball',[.285],'#ffd23f',[-.03,1.16,0]);add('box',[.26,.04,.34],'#ffd23f',[.27,1.12,0]);
  add('tube',[.05,.09,.4],'#6b4a2f',[.38,.62,.22],[0,0,-1.57]);
 }else if(char==='matsumoto'){
  add('cap',[.27,.24],'#8a5bb0',[0,.56,0]);add('box',[.06,.3,.34],'#fffdf4',[.25,.6,0]);for(const y of [.54,.66])add('box',[.03,.04,.2],'#2a1a12',[.29,y,0]);
  add('ball',[.26],'#eebd95',[0,1.05,0]);add('ball',[.27],'#5a3a24',[-.06,1.12,0]);for(const z of [-.29,.29])add('tube',[.1,.1,.08],'#ffd23f',[0,1.05,z],[Math.PI/2,0,0]);add('ring',[.28,.035],'#ffd23f',[0,1.08,0],[0,Math.PI/2,0]);
  add('tube',[.17,.06,.34],'#ffd23f',[.42,.62,.2],[0,0,-1.57]);
 }else if(char==='seira'){
  add('cap',[.28,.24],'#e86a9a',[0,.56,0]);add('tube',[.22,.4,.26],'#f7a8c4',[0,.36,0]);
  add('ball',[.26],'#f3c8a2',[0,1.05,0]);add('ball',[.285],'#7a3b2e',[-.06,1.1,0]);for(const z of [-.3,.3])add('cap',[.1,.3],'#7a3b2e',[-.08,.9,z]);add('gem',[.1],'#ffd23f',[.05,1.36,.12]);
  add('box',[.12,.12,.12],'#4a4458',[.36,.6,.24]);add('box',[.85,.2,.05],'#dfe8ee',[.82,.62,.24]);add('box',[.06,.1,.3],'#ffd23f',[.42,.62,.24]);
 }else if(char==='fujimura'){
  add('cap',[.26,.26],'#1f4e79',[0,.57,0]);for(const z of [-.13,.13])add('box',[.54,.5,.07],'#ffb52e',[0,.6,z]);add('box',[.55,.08,.44],'#f4f7e8',[0,.52,0]);
  add('ball',[.25],'#e6b48a',[0,1.05,0]);add('ball',[.28],'#fffdf4',[-.02,1.14,0]);add('box',[.2,.05,.42],'#fffdf4',[.2,1.12,0]);add('box',[.05,.1,.56],'#2d8a57',[0,1.2,0]);
  add('tube',[.05,.05,.5],'#e53a24',[.44,.62,.2],[0,0,-1.57],{emissive:'#8a1408'});add('tube',[.06,.06,.16],'#2a1a12',[.18,.62,.2],[0,0,-1.57]);
 }else{
  add('cap',[.24,.26],'#2f6b57',[0,.56,0]);add('box',[.16,.5,.38],'#fffdf4',[-.3,.66,0]);add('box',[.05,.5,.38],'#2f8f57',[-.4,.66,0]);
  add('ball',[.25],'#f0c49c',[0,1.04,0]);add('ball',[.265],'#1f1a18',[-.05,1.11,0]);
  add('box',[.05,.09,.4],'#1f1a18',[.23,1.05,0]);add('box',[.12,.2,.15],'#fffdf4',[.34,.62,.2]);
 }
 for(const z of [-.09,.09])if(char!=='chiba')add('ball',[.035],'#1c1412',[.235,1.05,z]);
 const scarf=add('ring',[.23,.07],c,[0,.84,0],[Math.PI/2,0,0]);scarf.castShadow=false;
 g.userData={body,legs,phase:0};return g;
}
export function horse(){
 const g=new T.Group(),a=(...x)=>g.add(part(...x));
 a('box',[1.3,.5,.5],'#8a4f2a',[0,.95,0]);a('box',[.35,.7,.28],'#8a4f2a',[.65,1.35,0],[0,0,-.5]);a('box',[.5,.26,.26],'#9c5c33',[.95,1.6,0]);a('box',[.4,.6,.1],'#2b1a12',[.5,1.5,0],[0,0,-.5]);
 for(const [x,z] of [[.45,.17],[.45,-.17],[-.45,.17],[-.45,-.17]])a('box',[.13,.75,.13],'#6d3c1e',[x,.37,z]);
 a('box',[.5,.1,.54],'#d93a24',[-.05,1.22,0]);a('box',[.1,.5,.1],'#2b1a12',[-.72,.95,0],[0,0,-.5]);return g;
}
/** 選択画面の絵。1つの描画器を使い回して画像だけ写す。 */
export function portraits(targets){
 let r;try{r=new T.WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:true});}catch{return;}
 r.setSize(400,320);const s=new T.Scene();s.add(new T.HemisphereLight('#fff','#c98b52',2.2));const d=new T.DirectionalLight('#fff3d6',2.6);d.position.set(3,5,2);s.add(d);
 const cam=new T.PerspectiveCamera(28,1.25,.1,20);cam.position.set(3.7,1.5,1.6);cam.lookAt(0,.78,0);
 for(const [char,canvas] of targets){const m=character(char,0);s.add(m);r.render(s,cam);s.remove(m);canvas.width=400;canvas.height=320;canvas.getContext('2d').drawImage(r.domElement,0,0);}
 r.dispose();r.forceContextLoss();
}
