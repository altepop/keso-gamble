// 仮モデル。基本図形だけで3人の見分けがつく形にする。
import * as T from '../vendor/three.module.min.js';
import {CHARS} from '../shared/config.js';
// 体格 [横, 高さ]。遠目の影だけで役割が分かるよう大げさに変える。当たり判定は全員同じ。
const SIZE={vdk:[1,1],ishihara:[1.12,1.02],chiba:[.95,1.02],matsumoto:[.95,1.14],fujimura:[.82,1.24],kobe:[1.3,1.04],mechael:[1.06,1.08],nagoya:[.92,.86],sasaki:[1.38,1.2]};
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
 const LOOK=CHARS[char].color;
 const g=new T.Group(),body=new T.Group(),c=TEAM_COLORS[team];let tank=null,arms=null;g.add(body);const add=(...a)=>{const m=part(...a);body.add(m);return m;};
 const legs=[-1,1].map(s=>{const l=part('box',[.16,.3,.16],'#33241c',[0,.15,s*.13]);body.add(l);return l;});
 if(char==='vdk'){
  add('cap',[.25,.24],LOOK,[0,.55,0]);add('box',[.12,.34,.42],'#5cc3d6',[.17,.55,0]);
  add('ball',[.25],'#f0c49c',[0,1.02,0]);add('tube',[.27,.27,.12],'#2f2a3a',[0,1.15,0]);
  add('gem',[.2],'#7fe6f5',[0,1.42,0],[0,.4,0],{emissive:'#1f8fa8'});add('box',[.42,.1,.1],'#4a4458',[.35,.6,.2]);
 }else if(char==='ishihara'){
  add('cap',[.34,.2],LOOK,[0,.58,0]);for(const z of [-.18,0,.18])add('box',[.7,.12,.09],'#2d8a57',[0,.6,z]);
  add('ball',[.27],'#e8b58c',[0,1.08,0]);add('ball',[.285],'#ffd23f',[-.03,1.16,0]);add('box',[.26,.04,.34],'#ffd23f',[.27,1.12,0]);
  for(const z of [-.1,.1])add('box',[.03,.1,.14],'#1f1a18',[.26,1.07,z]);
  // 近接はグローブ、銃に替えると銃。
  arms=[new T.Group(),new T.Group()];for(const z of [-.27,.27])arms[0].add(part('ball',[.17],'#d93a24',[.4,.6,z]));arms[1].add(part('box',[.7,.11,.1],'#2d8a57',[.5,.62,.22]),part('box',[.1,.2,.09],'#1f1a18',[.32,.52,.22]));arms[1].visible=false;body.add(...arms);
 }else if(char==='matsumoto'){
  add('cap',[.27,.24],LOOK,[0,.56,0]);add('box',[.06,.3,.34],'#fffdf4',[.25,.6,0]);for(const y of [.54,.66])add('box',[.03,.04,.2],'#2a1a12',[.29,y,0]);
  add('ball',[.26],'#eebd95',[0,1.05,0]);add('ball',[.27],'#5a3a24',[-.06,1.12,0]);for(const z of [-.29,.29])add('tube',[.1,.1,.08],'#ffd23f',[0,1.05,z],[Math.PI/2,0,0]);add('ring',[.28,.035],'#ffd23f',[0,1.08,0],[0,Math.PI/2,0]);
  add('tube',[.17,.06,.34],'#ffd23f',[.42,.62,.2],[0,0,-1.57]);
 }else if(char==='fujimura'){
  add('cap',[.26,.26],LOOK,[0,.57,0]);add('ring',[.2,.035],'#ffd23f',[.13,.7,0],[0,Math.PI/2,0]);
  for(const [size,y,z] of [[[.03,.04,.26],.66,0],[[.03,.04,.26],.44,0],[[.03,.26,.04],.55,.12],[[.03,.26,.04],.55,-.12]])add('box',size,'#fffdf4',[.27,y,z]);
  add('ball',[.25],'#e6b48a',[0,1.05,0]);add('ball',[.27],'#e53a24',[-.03,1.13,0]);add('box',[.24,.04,.34],'#e53a24',[-.3,1.12,0]);
  add('box',[.34,.12,.2],'#fffdf4',[.42,.56,.22]);add('box',[.38,.08,.22],'#ff8a5c',[.42,.65,.22]);
 }else if(char==='kobe'){
  // 銀髪とルーレット盤
  add('cap',[.27,.24],LOOK,[0,.56,0]);add('box',[.05,.34,.12],'#ffd23f',[.26,.58,0]);add('ball',[.25],'#eebd95',[0,1.04,0]);add('ball',[.265],'#d5dbe0',[-.06,1.12,0]);
  for(const z of [-.09,.09])add('ring',[.065,.018],'#2a1a12',[.25,1.05,z],[0,Math.PI/2,0]);
  add('box',[1.1,.09,.09],'#3a4a35',[.55,.66,-.24]);add('box',[.26,.1,.08],'#1f1a18',[.4,.78,-.24]);add('tube',[.23,.23,.07],'#1f1a18',[.4,.6,.22],[0,0,Math.PI/2]);add('ring',[.2,.03],'#d93a24',[.44,.6,.22],[0,Math.PI/2,0]);add('ball',[.07],'#ffd23f',[.45,.6,.22]);
 }else if(char==='mechael'){
  // 背負った金庫と札束
  add('cap',[.28,.24],LOOK,[0,.56,0]);add('box',[.28,.5,.46],'#8d97a3',[-.34,.68,0]);add('ring',[.12,.03],'#ffd23f',[-.49,.7,0],[0,Math.PI/2,0]);
  add('ball',[.25],'#f0c49c',[0,1.04,0]);add('ball',[.262],'#3b2a20',[-.05,1.11,0]);add('tube',[.17,.17,.24],'#1f1a18',[-.02,1.4,0]);add('tube',[.3,.3,.04],'#1f1a18',[-.02,1.29,0]);
  for(const [y,z] of [[.54,.2],[.63,.24]])add('box',[.34,.08,.2],'#8fd19a',[.42,y,z]);add('box',[.07,.18,.22],'#fffdf4',[.42,.585,.22]);
 }else if(char==='nagoya'){
  // 拡声器と舌
  add('cap',[.25,.26],LOOK,[0,.56,0]);add('box',[.05,.14,.3],'#fffdf4',[.25,.62,0]);add('ball',[.25],'#f0c49c',[0,1.04,0]);add('ball',[.262],'#6b3fa0',[-.05,1.11,0]);
  for(let i=0;i<4;i++)add('box',[.09,.18,.05],'#6b3fa0',[-.16+i*.1,1.38,0],[0,0,-.3]);add('box',[.03,.12,.08],'#ff6f7d',[.25,.9,0]);
  add('tube',[.17,.13,.2],'#c98a4b',[.36,.5,-.26]);add('tube',[.2,.06,.3],'#fffdf4',[.44,.64,.22],[0,0,Math.PI/2]);add('tube',[.21,.21,.05],'#d93a24',[.6,.64,.22],[0,0,Math.PI/2]);
 }else if(char==='sasaki'){
  // 額の大きい、素手で殴るレスラー
  add('cap',[.33,.22],LOOK,[0,.57,0]);add('box',[.05,.26,.24],'#1f1a18',[.31,.6,0]);add('box',[.12,.14,.5],'#ffd23f',[-.34,.56,0]);
  add('ball',[.32],'#e8b58c',[0,1.12,0]);add('ball',[.29],'#1f1a18',[-.1,1.16,0]);add('ring',[.3,.04],'#fffdf4',[0,1.24,0],[Math.PI/2,0,0]);
  for(const z of [-.36,.36])add('ball',[.17],'#e8b58c',[.34,.58,z]);
  // 必殺の間だけ出る戦車
  tank=new T.Group();tank.add(part('box',[1.3,.34,.95],'#5d6b3a',[0,.34,0]),part('box',[1.4,.26,.22],'#2f3426',[0,.2,.45]),part('box',[1.4,.26,.22],'#2f3426',[0,.2,-.45]),part('tube',[.34,.38,.26],'#6f7f46',[0,.62,0]),part('tube',[.07,.07,.9],'#3f4a2a',[.7,.64,0],[0,0,Math.PI/2]));tank.visible=false;body.add(tank);
 }else{
  add('cap',[.24,.26],LOOK,[0,.56,0]);add('box',[.16,.5,.38],'#fffdf4',[-.3,.66,0]);add('box',[.05,.5,.38],'#2f8f57',[-.4,.66,0]);
  add('ball',[.25],'#f0c49c',[0,1.04,0]);add('ball',[.265],'#1f1a18',[-.05,1.11,0]);
  add('box',[.05,.09,.4],'#1f1a18',[.23,1.05,0]);add('box',[.12,.2,.15],'#fffdf4',[.34,.62,.2]);
 }
 for(const z of [-.09,.09])if(char!=='chiba')add('ball',[.035],'#1c1412',[char==='sasaki'?.31:.235,1.05,z]);
 // 頭と手に持つ物を大きめにして、見下ろした時の区別をつける。
 for(const m of body.children)if(m.position.y>.86){m.scale.multiplyScalar(1.2);m.position.y=.86+(m.position.y-.86)*1.2;m.position.x*=1.2;m.position.z*=1.2;}else if(m.position.x>.3)m.scale.multiplyScalar(1.2);
 const scarf=add('ring',[.23,.07],c,[0,.84,0],[Math.PI/2,0,0]);scarf.castShadow=false;
 const [w,h]=SIZE[char];body.scale.set(w,h,w);g.userData={body,legs,tank,arms,w,h,phase:0};return g;
}
export function horse(){
 const g=new T.Group(),a=(...x)=>g.add(part(...x));
 a('box',[1.3,.5,.5],'#8a4f2a',[0,.95,0]);a('box',[.35,.7,.28],'#8a4f2a',[.65,1.35,0],[0,0,-.5]);a('box',[.5,.26,.26],'#9c5c33',[.95,1.6,0]);a('box',[.4,.6,.1],'#2b1a12',[.5,1.5,0],[0,0,-.5]);
 for(const [x,z] of [[.45,.17],[.45,-.17],[-.45,.17],[-.45,-.17]])a('box',[.13,.75,.13],'#6d3c1e',[x,.37,z]);
 a('box',[.5,.1,.54],'#d93a24',[-.05,1.22,0]);a('box',[.1,.5,.1],'#2b1a12',[-.72,.95,0],[0,0,-.5]);return g;
}
/** 選択画面の絵。1つの描画器を使い回して画像だけ写す。 */
/** キャラの絵をまとめて描く。hero は、ロビーと結果で使う縦長の全身。 */
export function portraits(targets,hero=false){
 const W=400,H=hero?460:320;
 let r;try{r=new T.WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:true});}catch{return;}
 r.setSize(W,H);const s=new T.Scene();s.add(new T.HemisphereLight('#fff','#c98b52',2.2));const d=new T.DirectionalLight('#fff3d6',2.6);d.position.set(3,5,2);s.add(d);
 const cam=new T.PerspectiveCamera(hero?23:22,W/H,.1,20);cam.position.set(...hero?[5.6,1.7,2.4]:[4.9,1.9,2.1]);cam.lookAt(0,hero?1.08:.98,0);
 for(const [char,canvas] of targets){const m=character(char,0);s.add(m);r.render(s,cam);s.remove(m);canvas.width=W;canvas.height=H;canvas.getContext('2d').drawImage(r.domElement,0,0);}
 r.dispose();r.forceContextLoss();
}
