import * as T from '../vendor/three.module.min.js';
import {armOf,CHARS,TICK,TEAMS,AMMO,BALL,ticks,ruleOf} from '../shared/config.js';
import {triangle,turf,isCut} from '../shared/geometry.js';
import {frameSpots,sharePlan} from '../shared/sim.js';
import {part,character,horse,TEAM_COLORS} from './models.js';

const LIFT=1.02,FOV=Math.PI/6; // 見下ろす角度
const P=(x,y,h=0)=>[x,h,-y];
function floorTexture(map){
 const u=64,c=document.createElement('canvas');c.width=map.w*u;c.height=map.h*u;const g=c.getContext('2d'),Y=y=>(map.h-y)*u;
 const q=map.grass;for(let x=0;x<map.w;x++)for(let y=0;y<map.h;y++){g.fillStyle=q[(y%2?0:2)+(x+y)%2];g.fillRect(x*u,y*u,u,u);}
 // 真ん中の線と、金庫のまわりの組の色。
 g.fillStyle='#ffffff66';g.fillRect(0,Y(map.h/2)-4,c.width,8);
 map.safes?.forEach((r,t)=>{const x=(r.x+r.w/2)*u,y=Y(r.y+r.h/2);g.fillStyle=TEAM_COLORS[t]+'38';g.beginPath();g.arc(x,y,3.4*u,0,7);g.fill();g.strokeStyle=TEAM_COLORS[t]+'cc';g.lineWidth=7;g.setLineDash([26,16]);g.stroke();g.setLineDash([]);});
 return texture(c);
}
const texture=c=>{const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.anisotropy=4;return t;};
// 刈り込みの縞と白線の芝。
function pitchTexture(map){
 const u=48,c=document.createElement('canvas');c.width=map.w*u;c.height=map.h*u;const g=c.getContext('2d'),Y=y=>(map.h-y)*u,cx=map.w/2*u;
 for(let y=0;y<map.h;y++)for(let x=0;x<map.w;x++){const q=map.grass??['#7fbf4d','#78b847','#8ccb57','#85c451'];g.fillStyle=q[(y%2?0:2)+(x+y)%2];g.fillRect(x*u,y*u,u,u);}
 g.strokeStyle='#ffffffd9';g.lineWidth=6;g.strokeRect(5,Y(map.h-2.1),c.width-10,(map.h-4.2)*u);g.beginPath();g.moveTo(0,Y(map.h/2));g.lineTo(c.width,Y(map.h/2));g.stroke();g.beginPath();g.arc(cx,Y(map.h/2),3*u,0,7);g.stroke();
 map.goals.forEach((o,t)=>{const y=o.y?31.8:0;g.fillStyle=TEAM_COLORS[t]+'b0';g.fillRect(o.x*u,Y(y+1.2),o.w*u,1.2*u);g.beginPath();g.moveTo(o.x*u,Y(o.line));g.lineTo((o.x+o.w)*u,Y(o.line));g.stroke();g.strokeRect((o.x-2)*u,o.y?Y(map.h-2.1):Y(5.4),(o.w+4)*u,3.3*u);});return texture(c);
}
function hatch(){const c=document.createElement('canvas');c.width=c.height=32;const g=c.getContext('2d');g.fillStyle='#fff6';g.fillRect(0,0,32,32);g.strokeStyle='#fff';g.lineWidth=9;for(const o of [-32,0,32]){g.beginPath();g.moveTo(o,32);g.lineTo(o+32,0);g.stroke();}const t=new T.CanvasTexture(c);t.wrapS=t.wrapT=T.RepeatWrapping;return t;}

// 藤村の弾。しゃりにサーモンを載せる。
const sushi=a=>{const q=part('box',[.46,.16,.24],'#fffdf4',[0,0,0],[0,a,0]);q.add(part('box',[.5,.1,.27],'#ff8a5c',[0,.12,0],[0,0,0],{emissive:'#a8401c'}));return q;};
export class Renderer{
 constructor(stage,canvas,over){
  Object.assign(this,{stage,canvas,over,ctx:over.getContext('2d'),shake:0,nums:[],bits:[],low:false});
  this.gl=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});this.gl.shadowMap.type=T.PCFShadowMap;
  this.cam=new T.PerspectiveCamera(30,16/9,1,80);this.ray=new T.Raycaster();this.plane=new T.Plane(new T.Vector3(0,1,0),0);this.v=new T.Vector3();
 }
 load(game,low){
  this.scene?.traverse(o=>{if(o.userData.own){o.geometry?.dispose();o.material?.map?.dispose();o.material?.dispose();}});
  this.game=game;this.low=low;const s=this.scene=new T.Scene(),map=game.map;s.background=new T.Color('#7fc0cf');this.flip=game.team===1;this.focus=null;this.nums=[];this.beams=[];
  s.add(new T.HemisphereLight('#fffaf0','#b77b4c',1.7));const sun=this.sun=new T.DirectionalLight('#fff0cf',2.4);sun.position.set(map.w/2-7,16,-map.h/2+(this.flip?-6:6));sun.target.position.set(...P(map.w/2,map.h/2));
  sun.castShadow=!low;sun.shadow.mapSize.set(1024,1024);Object.assign(sun.shadow.camera,{left:-15,right:15,top:13,bottom:-13,near:1,far:40});sun.shadow.bias=-.002;s.add(sun,sun.target);this.gl.shadowMap.enabled=!low;
  const own=m=>{m.userData.own=true;return m;};
  const ground=own(new T.Mesh(new T.PlaneGeometry(map.w,map.h),new T.MeshLambertMaterial({map:map.goals?pitchTexture(map):floorTexture(map)})));ground.rotation.x=-Math.PI/2;ground.position.set(...P(map.w/2,map.h/2));ground.receiveShadow=true;s.add(ground);
  const outer=part('box',[80,.2,70],'#b9875a',P(map.w/2,map.h/2,-.13));outer.castShadow=false;s.add(outer);
  this.town(s,map);
  const stone=r=>{const g=new T.Group();g.add(part('box',[r.w,.95,r.h],'#a9a29a',[0,.475,0]),part('box',[r.w,.14,r.h],'#d8d2c6',[0,1.02,0]));g.position.set(...P(r.x+r.w/2,r.y+r.h/2));g.children.forEach(m=>{m.receiveShadow=true;});return g;};
  // 場外：地面を一段上げ、コートとの境に白いふち、ゴールのくぼみに組の色のふちを付ける。
  (map.posts??[]).forEach(r=>{const c=TEAM_COLORS[r.y?1:0],g=new T.Group(),out=r.y?-1:1,mid=r.x?-1:1;g.add(part('box',[r.w,.34,r.h],'#b9875a',[0,.17,0]),part('box',[r.w,.62,.3],'#fffaf0',[0,.31,-out*(r.h/2-.15)]),part('box',[.34,.8,r.h],c,[mid*(r.w/2-.17),.4,0]),part('box',[.38,.12,r.h],'#fffdf6',[mid*(r.w/2-.17),.86,0]));for(let i=0;i<3;i++)g.add(part('ball',[.62],i%2?'#6aa844':'#4f8a35',[-mid*(r.w/2-1.3-i*2.3),.6,out*.35]));g.position.set(...P(r.x+r.w/2,r.y+r.h/2));s.add(g);});this.stones=map.stone.map(r=>{const m=stone(r);s.add(m);return m;});this.ball=null;
  if(map.goals){this.nets(s,map);const b=this.ball=new T.Group(),core=new T.Group();core.add(part('ball',[.34],'#fffdf6'));for(const [x,y,z] of [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]]){const d=part('ball',[.13],'#2a1a12',[x*.24,y*.24,z*.24]);d.castShadow=false;core.add(d);}const ring=this.flat(new T.RingGeometry(.5,.62,32),'#fff',.05,.95);b.add(core,ring);b.userData={core,ring};s.add(b);}
  this.wood=map.wood.map(r=>{const g=r.look==='stone'?stone(r):new T.Group();if(r.look==='crate')g.add(part('box',[.94,.8,.94],'#e39a3b',[0,.4,0]),part('box',[1,.12,1],'#f6bf62',[0,.84,0]),part('box',[1,.12,1],'#b96f22',[0,.08,0]));if(r.look){g.position.set(...P(r.x+r.w/2,r.y+r.h/2));s.add(g);return g;}for(let i=0;i<Math.round(r.w/.25);i++)g.add(part('box',[.21,.75+(i%2)*.08,r.h*.5],i%2?'#b5763d':'#a56834',[-r.w/2+.125+i*.25,.4,0]));g.add(part('box',[r.w,.12,r.h],'#8a5428',[0,.3,0]),part('box',[r.w,.12,r.h],'#8a5428',[0,.62,0]));g.position.set(...P(r.x+r.w/2,r.y+r.h/2));s.add(g);return g;});
  // 草むら
  const blades=[];this.turf=turf(map);this.turf.forEach((b,i)=>{b=this.turf[i];for(let x=b.x+.17;x<b.x+b.w;x+=.33)for(let y=b.y+.17;y<b.y+b.h;y+=.33)blades.push([x+Math.sin(x*37+y*11)*.08,y+Math.cos(x*13+y*29)*.08,.55+Math.abs(Math.sin(x*7+y*5))*.3,i]);});this.blades=blades;this.bald='';
  const bush=own(new T.InstancedMesh(new T.ConeGeometry(.24,1,5),new T.MeshLambertMaterial({color:'#5b9a3c',transparent:true,opacity:.88}),blades.length)),m4=new T.Matrix4();
  blades.forEach(([x,y,h],i)=>{m4.makeScale(1,h,1);m4.setPosition(...P(x,y,h/2));bush.setMatrixAt(i,m4);bush.setColorAt(i,new T.Color(i%3?'#6aa844':'#4f8a35'));});bush.castShadow=!low;this.bush=bush;s.add(bush);
  this.safes=(map.safes??[]).map((r,t)=>{const g=strongbox(t);g.position.set(...P(r.x+r.w/2,r.y+r.h/2));g.rotation.y=this.flip?Math.PI:0;s.add(g);return g;});
  this.actors={};for(const p of game.meta.players)this.dress(p);
  this.pool=new Map();this.hatch??=hatch();
  this.aimFan=this.flat(new T.CircleGeometry(1,24,-.6,1.2),'#fff',.05,.45);s.add(this.aimFan);this.aimLine=this.flat(new T.PlaneGeometry(1,1),'#fff',.05,.45);this.aimDot=this.flat(new T.RingGeometry(.92,1,40),'#fff',.05,.9);this.aimArc=Array.from({length:14},()=>this.flat(new T.PlaneGeometry(1,.14),'#ffd84a',.05,.8));s.add(...this.aimArc);this.aimFrame=[0,1,2,3].map(()=>this.flat(new T.PlaneGeometry(1,1),'#ffd84a',.05,.8));s.add(...this.aimFrame);this.aimTri=this.flatLines(CHARS.chiba.super.size,.3,'#fff',.7);s.add(this.aimLine,this.aimDot,this.aimTri);
  this.spark=own(new T.InstancedMesh(new T.BoxGeometry(.12,.12,.12),new T.MeshBasicMaterial(),320));this.spark.frustumCulled=false;s.add(this.spark);this.bits=[];this.rings=[];this.stamps=[];this.punch=0;this.white=new T.MeshBasicMaterial({color:'#fff'});
  this.resize();
 }
 nets(s,map){
  // 枠の中は歩けるので、柱と網だけを描く。
  map.goals.forEach((g,t)=>{const y=g.y?map.h-.1:.1,c=TEAM_COLORS[t],near=(t===1)===this.flip;s.add(part('box',[g.w,.14,.14],c,P(g.x+g.w/2,y,near?.5:1.7)));
   if(!near){for(let i=0;i<=14;i++)s.add(part('box',[.04,1.6,.04],'#fffdf6',P(g.x+g.w*i/14,y,.85)));for(let i=1;i<5;i++)s.add(part('box',[g.w,.04,.04],'#fffdf6',P(g.x+g.w/2,y,i*.33)));}});
 }
 town(s,map){
  // 場外だけに置くので、弾や移動の判定と紛れない。
  const cols=['#e8795a','#f3d27a','#f4ead6','#79a9b5','#d9925f'],signs=['#d93a24','#1d4fa8','#2d8a57'];
  const house=(x,y,i,w=3.2)=>{const h=1.6+(i*7%5)*.35,g=new T.Group();g.add(part('box',[w-.2,h,2.2],cols[i%5],[0,h/2,0]),part('box',[w,.18,2.5],'#5a3b2b',[0,h+.09,0]));
   const f=y>map.h/2?1:-1;g.add(part('box',[w-.5,.12,.7],signs[i%3],[0,1.05,f*1.35],[f*.35,0,0]),part('box',[w-.9,.8,.06],'#fff3cf',[0,.45,f*1.11]));g.position.set(...P(x,y));s.add(g);};
  for(let i=0;i<9;i++){house(-1+i*3.3,this.flip?-2.2:map.h+2.2,i);}
  for(let i=0;i<map.h/3;i++)for(const x of [-1.7,map.w+1.7]){const y=1.5+i*3;s.add(part('tube',[.12,.16,1.1],'#6b4a2f',P(x,y,.55)),part('ball',[.85],i%2?'#6aa844':'#4f8a35',P(x,y,1.6)));}
  for(const [x,y,w,h] of map.goals?[[map.w/2,-.15,3.6,.3],[map.w/2,map.h+.15,3.6,.3],[-.15,map.h/2,.3,map.h-3.4],[map.w+.15,map.h/2,.3,map.h-3.4]]:[[map.w/2,-.15,map.w+.6,.3],[map.w/2,map.h+.15,map.w+.6,.3],[-.15,map.h/2,.3,map.h],[map.w+.15,map.h/2,.3,map.h]])s.add(part('box',[w,.45,h],'#fffaf0',P(x,y,.22)));
 }
 /** 1人を組み立てて舞台に置く。スキンが後から届いた時は、その人だけ作り直す。 */
 dress(p){
  const old=this.actors[p.id],m=character(p.char,p.team,p.skin),ring=this.flat(p.team?new T.RingGeometry(.4,.5,28):new T.RingGeometry(.4,.52,3),p.id===(this.game.watch??this.game.me)?'#ffffff':TEAM_COLORS[p.team],.035);ring.material.depthTest=false;ring.renderOrder=2;m.scale.setScalar(1.18);m.add(ring);
  if(old){m.position.copy(old.position);m.rotation.copy(old.rotation);m.visible=old.visible;const {body,legs,tank,arms,white,lit,...keep}=old.userData;Object.assign(m.userData,keep);this.scene.remove(old);old.traverse(o=>{if(o.userData.own){o.geometry.dispose();o.material.dispose();}});}
  this.scene.add(m);this.actors[p.id]=m;
 }
 flat(g,color,h,opacity=1,map=null){g.rotateX(-Math.PI/2);const m=new T.Mesh(g,new T.MeshBasicMaterial({color,transparent:true,opacity,map,depthWrite:false}));m.position.y=h;m.userData.own=true;return m;}
 flatLines(size,width,color,opacity){const v=triangle(0,0,size),g=new T.Group();v.forEach((a,i)=>{const b=v[(i+1)%3],l=Math.hypot(b.x-a.x,b.y-a.y),m=this.flat(new T.PlaneGeometry(l+width,width),color,.05,opacity,null);m.position.set(...P((a.x+b.x)/2,(a.y+b.y)/2,.05));m.rotation.y=Math.atan2(b.y-a.y,b.x-a.x);g.add(m);});return g;}
 resize(){
  // 画面いっぱいに映す。戦場の横幅は常に全部見えるので、横長の端末でも有利にならない。
  const W=this.stage.parentElement.clientWidth,H=this.stage.parentElement.clientHeight,w=Math.min(W,H*2.4),h=Math.min(H,w*9/16);
  Object.assign(this.stage.style,{width:w+'px',height:h+'px',left:(W-w)/2+'px',top:(H-h)/2+'px'});this.w=w;this.h=h;this.cam.aspect=w/h;this.cam.updateProjectionMatrix();
  const dpr=Math.min(devicePixelRatio||1,this.low?1:2);this.gl.setPixelRatio(dpr);this.gl.setSize(w,h,false);this.over.width=w*dpr;this.over.height=h*dpr;this.ctx.setTransform(dpr,0,0,dpr,0,0);
 }
 camera(dt,aim){
  const {map}=this.game,p=this.shown?.find(x=>x.id===(this.game.watch??this.game.me)&&x.x!==undefined);let tx=map.w/2,ty=map.h/2;
  if(p){tx=p.x;ty=p.y;
   // 狙撃は射程が画面より長いので、狙った方向へ視点を寄せる。
   const far=!this.game.meta.demo&&aim?.key==='fire'&&CHARS[this.game.info[p.id].char].range>8&&this.game.view.ball?.o!==p.id;if(far)ty+=aim.y/(Math.hypot(aim.x,aim.y)||1)*4;}else if(this.focus&&(this.game.me!==null||!this.game.view?.ball)){tx=this.focus.x;ty=this.focus.y;}
  // 見ている人が倒れている間と、友だちの部屋で次を待っている間は、ボールを追う。
  else if(this.game.me===null&&this.game.view?.ball){tx=this.game.view.ball.x;ty=this.game.view.ball.y;}
  tx=map.w/2+Math.max(-1,Math.min(1,(tx-map.w/2)*.12));const lead=this.flip?-1.5:1.5;ty=Math.min(map.h-4.3,Math.max(4.3,ty+lead));
  if(!this.focus)this.focus={x:tx,y:ty};const k=1-Math.exp(-dt*(this.game.watch!==undefined?7:this.game.me===null?3.5:10));this.focus.x+=(tx-this.focus.x)*k;this.focus.y+=(ty-this.focus.y)*k;
  this.punch=(this.punch??0)*Math.exp(-dt*7);const d=(map.w+2)/2/Math.tan(FOV/2)*9/16*(1-.07*this.punch),a=LIFT,s=this.flip?-1:1;this.shake*=Math.exp(-dt*9);const j=()=>(Math.random()-.5)*this.shake;
  this.cam.position.set(this.focus.x+j(),Math.sin(a)*d,-this.focus.y+Math.cos(a)*d*s);this.cam.lookAt(this.focus.x+j()*.3,.3,-this.focus.y);this.cam.updateMatrixWorld();
 }
 pointer(cx,cy){const r=this.canvas.getBoundingClientRect();this.ray.setFromCamera(new T.Vector2((cx-r.left)/r.width*2-1,1-(cy-r.top)/r.height*2),this.cam);const hit=this.ray.ray.intersectPlane(this.plane,this.v);return hit?{x:hit.x,y:-hit.z}:null;}
 screen(x,y,h){this.v.set(x,h,-y).project(this.cam);return {x:(this.v.x+1)/2*this.w,y:(1-this.v.y)/2*this.h};}
 /** 賭けの一発。太い光の帯が一瞬だけ残る。 */
 beam(e){const g=new T.Group();for(const [w,c,o] of [[1.5,'#a3193f',.7],[.8,'#ffd84a',.95],[.3,'#ffffff',1]])g.add(this.flat(new T.PlaneGeometry(e.l,w),c,.5+w*-.05,o));g.rotation.y=Math.atan2(e.dy,e.dx);g.position.set(...P(e.x+e.dx*e.l/2,e.y+e.dy*e.l/2,.1));this.scene.add(g);(this.beams??=[]).push({g,t:0});for(let i=1;i<e.l;i++)this.burst(e.x+e.dx*i,e.y+e.dy*i,i%2?'#d93a24':'#2a1a12',3,4);}
 burst(x,y,color,n=8,speed=3){for(let i=0;i<n&&this.bits.length<320;i++){const a=Math.random()*7,v=speed*(.4+Math.random());this.bits.push({x,y,h:.6,vx:Math.cos(a)*v,vy:Math.sin(a)*v,vh:1+Math.random()*3,life:.45,color});}}
 number(x,y,text,color){this.nums.push({x:x+(Math.random()-.5)*.4,y,text,color,t:0});}
 /** 同じ相手に続けて当たったダメージは、1つの数字に足して大きくする。 */
 damage(id,x,y,n,color,note=''){const old=this.nums.find(q=>q.id===id&&q.color===color&&q.since<.45);if(old){Object.assign(old,{x,y,sum:old.sum+n,t:0,since:0});old.text=old.sum+note;}else this.nums.push({id,x,y,text:n+note,sum:n,color,t:0,since:0,big:1});}
 /** 地面を広がる輪。 */
 ring(x,y,color,size=1.6,time=.35){if(this.rings.length>24)return;const m=this.flat(new T.RingGeometry(.78,1,40),color,.07,.95);m.position.set(...P(x,y,.07));m.scale.setScalar(.2);this.scene.add(m);this.rings.push({m,size,time,t:0});}
 /** 自分が撃った瞬間の光と、弾が届くまでのつなぎの尾。 */
 shoot(p,a,color,speed){if(a===null){this.burst(p.x,p.y,color,5,3);return;}const x=p.x+Math.cos(a)*.5,y=p.y+Math.sin(a)*.5;this.burst(x,y,color,5,3);if(speed)(this.ghosts??=[]).push({x,y,a,color,speed,t:0});}
 /** 当たった瞬間だけ体を白く光らせて縮める。 */
 flash(id){const u=this.actors[id]?.userData;if(u)u.lit=.09;}
 /** 撃破：体が回りながら飛び、足元に衝撃波、頭上に判子。 */
 ko(e,from,color,strong){
  const m=this.actors[e.id],u=m.userData,a=from?.x===undefined?Math.random()*7:Math.atan2(e.y-from.y,e.x-from.x);u.ko={x:e.x,y:e.y,a,t:0};
  this.ring(e.x,e.y,'#ffffff',strong?3.4:2.3,.4);this.ring(e.x,e.y,color,strong?2.5:1.7,.55);this.burst(e.x,e.y,'#ffffff',strong?26:14,7);this.burst(e.x,e.y,CHARS[this.game.info[e.id].char].color,strong?34:18,5);this.stamps.push({x:e.x,y:e.y,color,strong,t:0});
 }
 lead(b,dt,lag){const k='a'+b.id,o=this.ages??=new Map();const t=(o.get(k)??0)+dt;o.set(k,t);if(o.size>200)o.delete(o.keys().next().value);return Math.max(0,lag*(1-t/.35));}
 keep(id,make){let m=this.pool.get(id);if(!m){m=make();this.scene.add(m);this.pool.set(id,m);}m.userData.used=this.frame;return m;}
 draw(dt,aim){
  const g=this.game,v=g.view;if(!v)return;this.frame=(this.frame??0)+1;this.shown=g.players();this.camera(dt,aim);const now=g.clock,lateAll=Math.max(0,now-v.k)/TICK,late=lateAll;
  if(g.meta.mode==='ball'&&v.ot!==null)for(const m of this.stones)m.visible=false;
  v.wood.forEach((h,i)=>{this.wood[i].visible=h>0;});
  // 刈られた草は、葉を散らして地面だけにする。
  if((v.cut??'')!==this.bald){const was=this.bald,m4=new T.Matrix4().makeScale(0,0,0);this.bald=v.cut??'';this.blades.forEach((b,i)=>{if(isCut(this.bald,b[3]))this.bush.setMatrixAt(i,m4);});this.bush.instanceMatrix.needsUpdate=true;this.turf.forEach((b,i)=>{if(isCut(this.bald,i)&&!isCut(was,i))this.burst(b.x+b.w/2,b.y+b.h/2,'#6aa844',3,3);});}
  for(const p of this.shown){
   const m=this.actors[p.id],u=m.userData;m.visible=p.alive&&p.x!==undefined;
   if(p.alive){if(u.ko||u.gone){u.born=0;u.ko=null;u.gone=false;m.rotation.set(0,0,0);m.scale.setScalar(1.18);}}else u.gone=true;
   if(u.ko&&(u.ko.t+=dt)<.55){const q=u.ko,t=q.t/.55;m.visible=true;m.position.set(...P(q.x+Math.cos(q.a)*t*2.4,q.y+Math.sin(q.a)*t*2.4,Math.sin(t*Math.PI)*1.9+.1));m.rotation.set(0,t*9,t*7);m.scale.setScalar(1.18*(1-t*t*.85));this.light(m,q.t<.1);continue;}
   if(!m.visible)continue;u.lit=Math.max(0,(u.lit??0)-dt);this.light(m,u.lit>0);u.born=Math.min(1,(u.born??1)+dt*3.2);const moved=u.x===undefined?0:Math.hypot(p.x-u.x,p.y-u.y);u.x=p.x;u.y=p.y;
   m.position.set(...P(p.x,p.y));u.phase+=moved*7;const walk=Math.min(1,moved/dt/2);u.legs.forEach((l,i)=>{l.position.x=Math.sin(u.phase+i*Math.PI)*.14*walk;});u.body.position.y=Math.abs(Math.sin(u.phase))*.06*walk;
   let d=p.f-(u.face??p.f);d=Math.atan2(Math.sin(d),Math.cos(d));u.face=(u.face??p.f)+d*Math.min(1,dt*18);if(u.tank)u.tank.visible=!!(p.fx&2048);if(u.arms)u.arms.forEach((q,i)=>{q.visible=!!(p.fx&8192)===(i===1);});u.body.rotation.y=u.face;
   const s=(u.born<1?1+Math.sin(u.born*Math.PI)*.45-(1-u.born)*.8:u.lit>0?.9:1)*(p.inv&&Math.floor(now/3)%2?.92:1)*(p.fx&(16|512)?.55:p.fx&1?1.14:1);u.body.scale.set(u.w*s*(p.dash?1.35:1),u.h*s*(p.dash?.85:1),u.w*s);
  }
  if(v.ball){
   const b=v.ball,o=b.o!==null&&this.shown.find(p=>p.id===b.o&&p.x!==undefined);let x=b.x+b.vx*Math.min(late,.1),y=b.y+b.vy*Math.min(late,.1);if(o){const f=this.actors[o.id].userData.face;x=o.x+Math.cos(f)*.6;y=o.y+Math.sin(f)*.6;}
   const u=this.ball.userData;u.x??=x;u.y??=y;const far=Math.hypot(x-u.x,y-u.y)>4,k=far?1:1-Math.exp(-dt*28),nx=u.x+(x-u.x)*k,ny=u.y+(y-u.y)*k,mx=nx-u.x,my=ny-u.y;
   u.core.rotateOnWorldAxis(this.v.set(-my||1e-6,0,-mx).normalize(),far?0:-Math.hypot(mx,my)/.34);u.x=nx;u.y=ny;this.ball.position.set(...P(nx,ny));u.core.position.y=.36;u.ring.material.color.set(o?TEAM_COLORS[g.info[o.id].team]:'#ffffff');
  }
  // 本物の弾が届いたら、つなぎの尾は消す。自分の弾は、尾のあった所から始めて本来の位置へなじませる。
  const own=v.shots.some(b=>b.by===g.me);this.ghosts=(this.ghosts??[]).filter(q=>{q.t+=dt;if(q.t>.3||own&&q.t>.03)return false;const m=this.keep('g'+(q.id??=this.frame+Math.random()),()=>this.flat(new T.PlaneGeometry(.9,.2),q.color,0,.8));m.rotation.y=q.a;m.position.set(...P(q.x+Math.cos(q.a)*q.speed*q.t,q.y+Math.sin(q.a)*q.speed*q.t,.5));return true;});
  for(const b of v.shots){const late=b.by===g.me&&!g.link.local?this.lead(b,dt,g.lag)+lateAll:lateAll;
   const c=g.info[b.by]?.char,m=this.keep('b'+b.id,()=>c==='matsumoto'?part('ring',[.36,.08],'#ffd23f',[0,0,0],[0,Math.atan2(b.vy,b.vx)+Math.PI/2,0],{emissive:'#9a5fd0'}):c==='fujimura'?sushi(Math.atan2(b.vy,b.vx)):c==='ishihara'?part('box',b.z?[1.1,.2,.2]:[.6,.09,.09],'#fff3d0',[0,0,0],[0,Math.atan2(b.vy,b.vx),0],{emissive:'#9a5a1e'}):c==='mechael'?bills():c==='chiba'?part('box',[.24,.12,.17],['#fffdf4','#59d98e','#ff6a4d'][b.k??0],[0,0,0],[0,Math.atan2(b.vy,b.vx),0],{emissive:['#8a8f99','#1f8a4c','#b3261a'][b.k??0]}):c==='nagoya'?part('tube',[.16,.05,.3],'#fffdf4',[0,0,0],[0,Math.atan2(b.vy,b.vx),Math.PI/2],{emissive:'#d9601a'}):c==='kobe'?part('box',[.9,.09,.09],'#fff6c9',[0,0,0],[0,Math.atan2(b.vy,b.vx),0],{emissive:'#d8a51e'}):part('gem',[.17],'#c9f7ff',[0,0,0],[0,0,0],{emissive:'#2aa6bf'}));
   if(c==='kobe')m.rotation.y=Math.atan2(b.vy,b.vx);if(c==='matsumoto')m.rotation.y=Math.atan2(b.vy,b.vx)+Math.PI/2;
   if(!m.userData.halo){
    // 弾の太さと尾はキャラの色、足元の影は組の色。
    const d=CHARS[c].attack.damage,len=c==='kobe'?2.4:c==='fujimura'?1.5:c==='ishihara'?b.z?3.2:1.3:.7,w=b.z?.6:Math.min(.42,.12+d/7000);m.scale.multiplyScalar(d>1100?1.45:1.25);m.userData.halo=this.flat(new T.CircleGeometry(.26,16),TEAM_COLORS[b.t],-.38,.6);m.add(m.userData.halo);
    if(c!=='matsumoto'){const q=m.userData.trail=this.flat(new T.PlaneGeometry(len,w),b.z?'#ffd84a':CHARS[c].color,0,.75);this.scene.add(q);this.pool.set('l'+b.id,q);}}
   if(m.userData.trail){const q=m.userData.trail,h=Math.atan2(b.vy,b.vx),v=Math.hypot(b.vx,b.vy),l=q.geometry.parameters.width/2+.1;q.userData.used=this.frame;q.rotation.y=h;q.position.set(...P(b.x+b.vx*late-b.vx/v*l,b.y+b.vy*late-b.vy/v*l,.5));}
   const t=Math.min(late,b.l/Math.hypot(b.vx,b.vy));m.position.set(...P(b.x+b.vx*t,b.y+b.vy*t,.55));
  }
  for(const w of v.walls){const m=this.keep('w'+w.id,()=>{const q=new T.Group();q.add(part('box',[w.w,.75,w.h],'#ffd23f',[0,.4,0]));const long=Math.max(w.w,w.h);for(let i=0;i<5;i++){const o=-long/2+long*(i+.5)/5;q.add(part('box',w.w>w.h?[.26,.77,w.h+.02]:[w.w+.02,.77,.26],'#2a1a12',w.w>w.h?[o,.4,0]:[0,.4,o]));}for(const o of [-1,1])q.add(part('ball',[.12],'#ff5a3c',w.w>w.h?[o*w.w/2.2,.9,0]:[0,.9,o*w.h/2.2],[0,0,0],{emissive:'#c42410'}));return q;});m.position.set(...P(w.x+w.w/2,w.y+w.h/2,w.u-now<20&&Math.floor(now/3)%2?-.08:0));}
  for(const z of v.zones){const m=this.keep('z'+z.id,()=>{const q=new T.Group();q.add(this.flat(new T.CircleGeometry(z.r,32),'#4fc3e6',.022,.45),this.flat(new T.RingGeometry(z.r-.07,z.r,32),TEAM_COLORS[z.t],.024,.9));return q;});m.position.set(...P(z.x,z.y));m.children[0].material.opacity=.45*Math.min(1,(z.u-now)/20);}
  // メカエルの札束の山。自分の山どうしがつながる時は線で見せる。
  for(const q of v.piles){const m=this.keep('m'+q.id,()=>{const o=new T.Group();for(const [x,y,z,a] of [[-.2,.1,0,.2],[.2,.1,.05,-.3],[0,.1,-.22,1.3],[0,.28,0,.6]]){const b=bills();b.position.set(x,y,z);b.rotation.y=a;o.add(b);}o.add(this.flat(new T.RingGeometry(.5,.62,28),TEAM_COLORS[q.t],.03));o.scale.setScalar(1.25);return o;});m.position.set(...P(q.x,q.y));m.visible=q.u-now>45||Math.floor(now/4)%2===0;
   if(q.by===g.me)for(const w of v.piles)if(w.by===g.me&&w.id>q.id){const d=Math.hypot(w.x-q.x,w.y-q.y);if(d>CHARS.mechael.gadget.link||d<.01)continue;const l=this.keep('ml'+q.id+'_'+w.id,()=>this.flat(new T.PlaneGeometry(1,.16),'#ffd84a',.03,.55));l.position.set(...P((q.x+w.x)/2,(q.y+w.y)/2,.03));l.rotation.y=Math.atan2(w.y-q.y,w.x-q.x);l.scale.x=d;}}
  // 藤村の皿：残っている間は組の色の輪。自分の皿には、帰ってくる道も描く。
  for(const q of v.plates){
   const m=this.keep('p'+q.id,()=>{const o=new T.Group();o.add(part('tube',[.34,.24,.1],'#fffdf4',[0,.06,0]),part('ring',[.3,.035],TEAM_COLORS[q.t],[0,.11,0],[Math.PI/2,0,0]));const u=sushi(.5);u.position.y=.2;o.add(u,this.flat(new T.RingGeometry(.44,.54,28),TEAM_COLORS[q.t],.03));return o;}),u=m.userData;
   u.x??=q.x;u.y??=q.y;const k=1-Math.exp(-dt*25);u.x+=(q.x-u.x)*k;u.y+=(q.y-u.y)*k;m.position.set(...P(u.x,u.y,q.b?.5:0));m.rotation.y=q.b?now*.5:0;m.visible=q.b||q.u-now>30||Math.floor(now/4)%2===0;
   const own=q.by===g.me&&this.shown.find(p=>p.id===g.me&&p.x!==undefined);if(own){const l=this.keep('pl'+q.id,()=>this.flat(new T.PlaneGeometry(1,CHARS.fujimura.gadget.radius*2),'#ff8a5c',.03,.3)),x=own.x-u.x,y=own.y-u.y;l.position.set(...P(u.x+x/2,u.y+y/2,.03));l.rotation.y=Math.atan2(y,x);l.scale.x=Math.hypot(x,y)||.01;l.material.opacity=now>=(v.players.find(p=>p.id===g.me)?.g??0)?.38:.1;}
  }
  // 帰還の印は本人だけに見せる。
  const home=v.players.find(p=>p.id===g.me)?.rt;if(home){const m=this.keep('home',()=>{const q=new T.Group();q.add(this.flat(new T.RingGeometry(.42,.55,32),'#ffd84a',.05,.95),this.flat(new T.CircleGeometry(.42,32),'#ffd84a',.045,.3));return q;});m.position.set(...P(home.x,home.y));m.children[1].scale.setScalar(Math.max(.01,1-(home.at-now)/ticks(CHARS.nagoya.super.time+CHARS.nagoya.super.stay)));}
  for(const h of v.haz){
   const foe=h.t!==g.team,col=TEAM_COLORS[h.t],p=Math.min(1,Math.max(0,(now-h.s)/(h.at-h.s)));
   if(h.type==='lob'){
    const z=this.keep('h'+h.id,()=>{const q=new T.Group(),tex=foe?this.hatch:null;if(tex)tex.repeat.set(3,3);q.add(this.flat(new T.CircleGeometry(h.r,36),col,.04,foe?.55:.25,tex),this.flat(new T.RingGeometry(h.r-.09,h.r,36),col,.045),this.flat(new T.CircleGeometry(h.r,36),col,.042,.35));return q;});z.position.set(...P(h.x,h.y));z.children[2].scale.setScalar(p||.01);
    const m=this.keep('t'+h.id,()=>{if(g.info[h.by]?.char==='nagoya'){const q=new T.Group();q.add(part('tube',[.24,.18,.26],'#c98a4b'),part('tube',[.2,.2,.05],'#bfe9f2',[0,.13,0],[0,0,0],{emissive:'#3f9ec4'}));return q;}if(g.info[h.by]?.char==='mechael'){const q=bills();q.scale.setScalar(1.7);return q;}const q=new T.Group();q.add(part('box',[.28,.4,.2],'#fffdf4'),part('box',[.28,.4,.08],'#2f8f57',[0,0,-.13]));return q;});m.position.set(...P(h.fx+(h.x-h.fx)*p,h.fy+(h.y-h.fy)*p,.7*(1-p)+Math.sin(p*Math.PI)*2.4));m.rotation.set(now*.3,now*.2,0);
   }else if(h.type==='triangle'){const z=this.keep('h'+h.id,()=>this.flatLines(h.r,.55,col,.35));z.position.set(...P(h.x,h.y));z.children.forEach(m=>{m.material.opacity=.3+.6*p*(Math.floor(now/3)%2?1:.7);});}
   else if(h.type==='rail'){const z=this.keep('h'+h.id,()=>{const q=new T.Group();for(const [w,o] of [[h.r*2,.28],[h.r*2,.6]])q.add(this.flat(new T.PlaneGeometry(1,w),foe?'#ff3b20':'#ffd84a',.045,o,foe?this.hatch:null));q.rotation.y=Math.atan2(h.dy,h.dx);return q;});z.position.set(...P(h.x+h.dx*h.l/2,h.y+h.dy*h.l/2,.02));z.children[0].scale.x=h.l;z.children[1].scale.set(h.l,1,Math.max(.02,p));}
   else{
    const lane=this.keep('h'+h.id,()=>{const tex=foe?this.hatch:null,q=this.flat(new T.PlaneGeometry(1,h.r*2),col,.04,.4,tex);q.rotation.y=Math.atan2(h.dy,h.dx);return q;});lane.scale.x=Math.max(.01,h.l);lane.position.set(...P(h.x+h.dx*h.l/2,h.y+h.dy*h.l/2,.04));
    const m=this.keep('t'+h.id,()=>{const q=horse();q.rotation.y=Math.atan2(h.dy,h.dx);return q;}),run=now>=h.at?Math.min(h.l,late*12):0;m.position.set(...P(h.x+h.dx*run,h.y+h.dy*run,now>=h.at?Math.abs(Math.sin(now*.6))*.25:0));if(now<h.at)m.position.x+=Math.sin(now*2)*.03;
   }
  }
  for(const [id,m] of this.pool)if(m.userData.used!==this.frame){this.scene.remove(m);m.traverse(o=>{if(o.userData.own){o.geometry.dispose();o.material.dispose();}});this.pool.delete(id);}
  // 金庫：当たると揺れて光り、減るほど傾いて煙が出る。0で扉が開く。
  this.safes.forEach((m,t)=>{const u=m.userData,hp=v.safes[t],k=hp/ruleOf(g.meta).hp;u.hit=Math.max(0,(u.hit??0)-dt);this.light(m,u.hit>.07);const j=u.hit>0?Math.sin(now*4)*.07*u.hit/.16:0;m.scale.set(1+j,1-j,1+j);u.body.rotation.z=k<.25?.09:k<.5?.04:0;
   u.open=Math.min(1,(u.open??0)+(hp<=0?dt*3:0));u.door.rotation.y=-u.open*2.1;if(k<.5&&hp>0&&Math.random()<dt*(k<.25?9:4)){const b=g.map.safes[t];this.bits.push({x:b.x+Math.random()*b.w,y:b.y+Math.random()*b.h,h:1.7,vx:0,vy:0,vh:2.4,life:.4,color:k<.25?'#ff7a3c':'#6b625c'});}});
  this.beams=(this.beams??[]).filter(b=>{b.t+=dt;b.g.children.forEach(m=>{m.scale.z=Math.max(.01,1-b.t/.4);});if(b.t<.4)return true;b.g.removeFromParent();b.g.children.forEach(m=>{m.geometry.dispose();m.material.dispose();});return false;});
  this.rings=this.rings.filter(r=>{r.t+=dt;const t=r.t/r.time;if(t<1){r.m.scale.setScalar(r.size*(1-(1-t)**3)+.2);r.m.material.opacity=.95*(1-t);return true;}r.m.removeFromParent();r.m.geometry.dispose();r.m.material.dispose();return false;});
  this.drawAim(aim);
  const mm=new T.Matrix4(),col=new T.Color();this.bits=this.bits.filter(b=>(b.life-=dt)>0);this.bits.forEach((b,i)=>{b.x+=b.vx*dt;b.y+=b.vy*dt;b.vh-=12*dt;b.h=Math.max(.05,b.h+b.vh*dt);const s=b.life*2.2;mm.makeScale(s,s,s);mm.setPosition(...P(b.x,b.y,b.h));this.spark.setMatrixAt(i,mm);this.spark.setColorAt(i,col.set(b.color));});this.spark.count=this.bits.length;this.spark.instanceMatrix.needsUpdate=true;if(this.spark.instanceColor)this.spark.instanceColor.needsUpdate=true;
  this.gl.render(this.scene,this.cam);this.overlay(dt,now);
 }
 light(m,on){if(!!m.userData.white===on)return;m.userData.white=on;m.userData.body.traverse(o=>{if(!o.isMesh)return;if(on){o.userData.skin=o.material;o.material=this.white;}else if(o.userData.skin)o.material=o.userData.skin;});}
 /** 球か、相手の金庫が画面外なら、方向を矢印で示す。 */
 drawHint(c,k){
  const g=this.game,r=g.map.safes?.[1-g.team],b=r?{x:r.x+r.w/2,y:r.y+r.h/2}:this.ball?.userData;if(b?.x===undefined)return;const p=this.screen(b.x,b.y,.4),m=26*k;if(p.x>m&&p.x<this.w-m&&p.y>m&&p.y<this.h-m)return;
  const x=Math.min(this.w-m*2,Math.max(m*2,p.x)),y=Math.min(this.h-m*2,Math.max(m*2.6,p.y)),a=Math.atan2(p.y-y,p.x-x);c.save();c.translate(x,y);c.fillStyle='#fffdf6';c.strokeStyle='#2a1a12';c.lineWidth=3;c.beginPath();if(r){c.fillStyle=TEAM_COLORS[1-g.team];c.roundRect(-13*k,-13*k,26*k,26*k,4*k);}else c.arc(0,0,13*k,0,7);c.fill();c.stroke();if(r){c.fillStyle='#ffd84a';c.beginPath();c.arc(0,0,6*k,0,7);c.fill();c.stroke();c.fillStyle='#fffdf6';}c.rotate(a);c.beginPath();c.moveTo(28*k,0);c.lineTo(17*k,-8*k);c.lineTo(17*k,8*k);c.closePath();c.fill();c.stroke();c.restore();
 }
 drawAim(aim){
  const me=this.shown.find(p=>p.id===this.game.me&&p.x!==undefined&&p.alive),show=aim&&me;this.aimLine.visible=this.aimDot.visible=this.aimTri.visible=this.aimFan.visible=false;for(const m of [...this.aimFrame,...this.aimArc])m.visible=false;this.aimDot.material.color.set('#fff');if(!show)return;
  const c=armOf(this.game.info[me.id].char,me.fx&8192),shot=this.game.view.ball?.o===me.id?(aim.key==='sup'?BALL.power:BALL.kick):null,kind=shot?{type:'kick'}:aim.key==='sup'?c.super:c.attack,range=shot?shot.distance:aim.key==='sup'?c.super.range:c.range,len=Math.min(range,Math.hypot(aim.x,aim.y)),a=Math.atan2(aim.y,aim.x);
  if(kind.type==='share'){this.aimDot.visible=true;this.aimDot.scale.setScalar(range);this.aimDot.position.set(...P(me.x,me.y,.05));return;}
  if(kind.type==='frame'){
   // サーバーと同じ条件で置ける辺を調べ、囲めないときは赤い輪で示す。
   const v=this.game.view,at={x:me.x+Math.cos(a)*len,y:me.y+Math.sin(a)*len},spots=frameSpots({safes:this.game.map.safes??[],mode:this.game.meta.mode,mapId:this.game.meta.mapId,overtimeAt:v.ot,wood:this.game.map.wood.map((w,i)=>({...w,hp:v.wood[i]})),walls:v.walls,ball:v.ball,players:this.shown.filter(p=>p.x!==undefined)},me,{x:Math.cos(a),y:Math.sin(a),len});
   if(!spots){this.aimDot.visible=true;this.aimDot.material.color.set('#ff3b20');this.aimDot.scale.setScalar(kind.side/2);this.aimDot.position.set(...P(at.x,at.y,.05));return;}
   spots.forEach((r,i)=>{const m=this.aimFrame[i];m.visible=true;m.scale.set(r.w,1,r.h);m.position.set(...P(r.x+r.w/2,r.y+r.h/2,.05));});return;}
  if(kind.type==='lob'||kind.type==='triangle'){const m=kind.type==='lob'?this.aimDot:this.aimTri;m.visible=true;if(kind.type==='lob')m.scale.setScalar(kind.radius);m.position.set(...P(me.x+Math.cos(a)*len,me.y+Math.sin(a)*len,.05));return;}
  if(kind.type==='slash'){this.aimFan.visible=true;this.aimFan.scale.set(range,1,range*Math.tan(kind.arc/2)/Math.tan(.6));this.aimFan.rotation.y=a;this.aimFan.position.set(...P(me.x,me.y,.05));return;}
  // カーブショット：サーバーと同じ弧を描いて、戻ってくる所を輪で示す。
  const side=kind.type==='snipe'&&me.sc===0?-aim.mx*Math.sin(a)+aim.my*Math.cos(a):0;
  if(Math.abs(side)>.5){
   const cross=Math.max(kind.cross,len),n=this.aimArc.length,R=cross/2/Math.sin(kind.open),k=Math.sign(side);
   this.aimArc.forEach((m,i)=>{const t=kind.open*(1-2*(i+.5)/n),along=cross/2-R*Math.sin(t),off=k*R*(Math.cos(t)-Math.cos(kind.open)),h=a+k*t;m.visible=true;m.scale.set(R*2*kind.open/n*.7,1,1);m.rotation.y=h;m.position.set(...P(me.x+Math.cos(a)*along-Math.sin(a)*off,me.y+Math.sin(a)*along+Math.cos(a)*off,.05));});
   this.aimDot.visible=true;this.aimDot.material.color.set('#ffd84a');this.aimDot.scale.setScalar(.45);this.aimDot.position.set(...P(me.x+Math.cos(a)*cross,me.y+Math.sin(a)*cross,.05));return;
  }
  const ring=(d,r)=>{this.aimDot.visible=true;this.aimDot.scale.setScalar(r);this.aimDot.position.set(...P(me.x+Math.cos(a)*d,me.y+Math.sin(a)*d,.05));};
  if(kind.type==='cash'){ring(len,kind.spread+kind.radius);return;}
  if(kind.type==='taunt')ring(Math.max(1.5,len),kind.radius);if(kind.type==='blast')ring(len,kind.blast);
  const width=kind.type==='dive'?kind.width*2:['horse','rail'].includes(kind.type)?kind.width:kind.type==='spread'?1.1:kind.fan?1.8:kind.type==='wave'?.84:kind.type==='diamond'?.7:kind.type==='kick'?.6:kind.plate?kind.radius*2:kind.spend&&me.lv===5?.7:.3;this.aimLine.material.color.set(aim.key==='sup'||kind.spend&&me.lv===5?'#ffd84a':kind.type==='snipe'?(me.sc?'#ffd84a':'#ff8a70'):'#fff');this.aimLine.visible=true;this.aimLine.scale.set(range,1,width);this.aimLine.rotation.y=a;this.aimLine.position.set(...P(me.x+Math.cos(a)*range/2,me.y+Math.sin(a)*range/2,.05));
 }
 overlay(dt,now){
  const c=this.ctx,g=this.game,v=g.view,k=Math.min(this.w,this.h*16/9)/900,font=n=>`800 ${Math.max(10,n*k)}px "Kaso Round","Hiragino Sans","BIZ UDPGothic","Noto Sans JP",sans-serif`;c.clearRect(0,0,this.w,this.h);c.textAlign='center';c.lineJoin='round';
  const text=(s,x,y,size,fill,line='#2a1a12')=>{c.font=font(size);c.lineWidth=Math.max(2.5,4*k);c.strokeStyle=line;c.strokeText(s,x,y);c.fillStyle=fill;c.fillText(s,x,y);};
  const mine0=p=>p.id===g.me;
  // 金庫の残り。
  g.map.safes?.forEach((b,t)=>{const u=this.safes[t].userData,hp=v.safes[t],max=ruleOf(g.meta).hp,s=this.screen(b.x+b.w/2,b.y+b.h/2,3.5),W=150*k,H=17*k,x=s.x-W/2,y=s.y;u.ghost=Math.max(hp,(u.ghost??hp)-max*.35*dt);if(hp<=0)return;
   c.fillStyle='#22160f';c.fillRect(x-3,y-3,W+6,H+6);c.fillStyle='#5b4a40';c.fillRect(x,y,W,H);c.fillStyle='#fff';c.fillRect(x,y,W*u.ghost/max,H);c.fillStyle=hp<max*.25&&Math.floor(now/4)%2?'#ffe14a':TEAM_COLORS[t];c.fillRect(x,y,W*hp/max,H);c.fillStyle='#ffffff55';c.fillRect(x,y,W*hp/max,H*.36);text(String(hp),s.x,y+H-2*k,17,'#fff','#22160f');text(t===g.team?'守る金庫':'壊す金庫',s.x,y-8*k,14,t===g.team?'#fff':'#ffd84a');});
  for(const p of this.shown)if(p.alive&&p.x!==undefined){
   const i=g.info[p.id],max=CHARS[i.char].hp,s=this.screen(p.x,p.y,2.05+.55*this.actors[p.id].userData.h),W=(mine0(p)?84:74)*k,H=13*k,x=s.x-W/2,y=s.y,mine=p.id===g.me;c.globalAlpha=p.bush?.6:1;
   text(TEAMS[i.team].mark+' '+i.name,s.x,y-7*k,11,mine?'#ffe98a':'#fff');
   // 始まってすぐは、全員の武器と役割を頭上に出す。
   if(v.k<ticks(6)&&!g.meta.drill)text(CHARS[i.char].attack.mend?'回復役':CHARS[i.char].weapon,s.x,y-25*k,13,CHARS[i.char].kind==='回復'?'#b8f59a':'#ffd84a');// 減った分は白く残り、少し遅れて削れる。残りが少ないと点滅する。
   const u=this.actors[p.id].userData;if(u.ghost===undefined||p.hp>u.ghost)u.ghost=p.hp;if(p.hp!==u.seen){if(p.hp<u.seen)u.wait=.28;u.seen=p.hp;}u.wait=Math.max(0,(u.wait??0)-dt);if(!u.wait)u.ghost=Math.max(p.hp,u.ghost-max*1.6*dt);const low=p.hp<max*.3;
   c.fillStyle='#22160f';c.fillRect(x-2.5,y-2.5,W+5,H+5);c.fillStyle='#5b4a40';c.fillRect(x,y,W,H);c.fillStyle='#fff';c.fillRect(x,y,W*Math.min(1,u.ghost/max),H);c.fillStyle=low&&Math.floor(now/4)%2?'#ffe14a':mine?'#5fd13f':i.team===g.team?'#4aa8ff':'#ff4b36';c.fillRect(x,y,W*Math.min(1,p.hp/max),H);c.fillStyle='#ffffff55';c.fillRect(x,y,W*Math.min(1,p.hp/max),H*.36);text(String(p.hp),s.x,y+H-1.5*k,15,'#fff','#22160f');
   if(mine)for(let a=0;a<AMMO;a++){const w=(W-4)/3;c.fillStyle='#2a1a12';c.fillRect(x+a*(w+2)-1,y+H+2,w+2,6*k);c.fillStyle='#ffb52e';c.fillRect(x+a*(w+2),y+H+3,w*Math.min(1,Math.max(0,p.ammo-a)),4*k);}
   const tags=[p.fx&1&&['ダイヤ','#7fe6f5'],p.fx&2&&!(p.fx&(64|128|256))&&['減速','#8fd3f0'],p.fx&4&&!(p.fx&1)&&['加速','#b8f59a'],p.fx&16&&['引退中','#ddd'],p.fx&32&&['帰還まち','#ffd84a'],p.fx&256&&['幽閉中','#8fc7ff'],p.fx&512&&['温泉中','#ddd'],p.fx&4096&&['食事中','#b8f59a'],p.fx&64&&['動けない','#ff9d7a'],p.fx&128&&['のぼせ','#ff9d7a'],p.mk&&['印'+p.mk,'#7fe6f5'],mine&&p.tl!==undefined&&CHARS[i.char].trait.type==='tiles'&&['次 '+'白發中'[p.tl],['#fffdf4','#59d98e','#ff8a70'][p.tl]]].filter(Boolean);tags.forEach(([t,f],i)=>text(t,s.x+(i-(tags.length-1)/2)*40*k,y-18*k,10,f));
   // 段階は使いどころを考えるものなので、数字ではなく目盛りで見せる。
   if(mine&&CHARS[i.char].trait.type==='escalate')for(let a=0;a<5;a++){c.fillStyle='#2a1a12';c.fillRect(x+a*W/5,y+H+10*k,W/5-1,8*k);c.fillStyle=a<p.lv?p.lv===5?'#ffd84a':'#ff5a3c':'#6b5443';c.fillRect(x+a*W/5+1,y+H+11*k,W/5-3,6*k);}
   if(p.gr){const q=p.gr/CHARS.sasaki.trait.max;c.fillStyle='#2a1a12';c.fillRect(x,y+H+(mine?10:3)*k,W,7*k);c.fillStyle=q>.95?'#fff':'#ffb01f';c.fillRect(x+1,y+H+(mine?11:4)*k,(W-2)*q,5*k);}
   if(mine&&p.sc)text('構えた',s.x,y+H+24*k,10,'#ffd84a');
   c.globalAlpha=1;
  }
  // 均等配分は発動前に、分け合った後のHPを示す。
  const me=this.shown.find(p=>p.id===g.me&&p.alive&&p.x!==undefined);if(me&&g.info[me.id].char==='matsumoto'&&me.sup>=CHARS.matsumoto.charge&&v.ball?.o!==me.id){
   const near=this.shown.filter(p=>p.alive&&p.x!==undefined&&g.info[p.id].team===g.team&&Math.hypot(p.x-me.x,p.y-me.y)<=CHARS.matsumoto.super.radius);sharePlan(near.map(p=>({hp:p.hp,max:CHARS[g.info[p.id].char].hp}))).forEach((h,i)=>{const p=near[i],s=this.screen(p.x,p.y,2.05+.55*this.actors[p.id].userData.h),d=Math.round(Math.min(CHARS[g.info[p.id].char].hp,h+CHARS.matsumoto.super.heal)-p.hp);if(d)text((d>0?'＋':'−')+Math.abs(d),s.x+50*k,s.y+8*k,12,d>0?'#b8f59a':'#ffc2b3');});}
  this.drawHint(c,k);
  this.nums=this.nums.filter(n=>{n.since+=dt;return (n.t+=dt)<(n.big?.85:.7);});for(const n of this.nums){const p=this.screen(n.x,n.y,1.3+n.t*1.6),end=n.big?.85:.7;c.globalAlpha=Math.min(1,(end-n.t)*4);text(n.text,p.x,p.y,n.big?(22+Math.min(12,n.sum/220))*(1+Math.max(0,.12-n.t)*5):19,n.color,n.big?'#22160f':undefined);}c.globalAlpha=1;
  // 倒した所に、判子が落ちてくる。
  this.stamps=this.stamps.filter(q=>(q.t+=dt)<1);for(const q of this.stamps){const p=this.screen(q.x,q.y,1.5+q.t*.7),z=(q.t<.12?2.4-q.t/.12*1.4:1)*(q.strong?1:.72),R=31*k*z;c.save();c.globalAlpha=Math.min(1,(1-q.t)*4,q.t/.05);c.translate(p.x,p.y);c.rotate(-.16);c.fillStyle='#fff8e8';c.strokeStyle='#22160f';c.lineWidth=4*k;c.beginPath();c.arc(0,0,R+5*k,0,7);c.fill();c.stroke();c.strokeStyle=q.color;c.lineWidth=4*k;c.beginPath();c.arc(0,0,R-1*k,0,7);c.stroke();c.fillStyle=q.color;c.textBaseline='middle';c.font=`900 ${24*k*z}px "Keso Kanban","Kaso Round",sans-serif`;c.fillText('撃破',0,1*k);c.restore();}
 }
}
/** 金庫。正面（+z）に丸い取っ手と扉。 */
function strongbox(t){
 const g=new T.Group(),body=new T.Group(),door=new T.Group(),c=TEAM_COLORS[t];
 body.add(part('box',[1.9,1.7,1.75],'#4c5663',[0,.95,-.05]),part('box',[2,.2,2],c,[0,.1,0]),part('box',[2,.2,1.95],c,[0,1.85,-.02]),part('box',[1.5,1.3,.06],'#1d1a22',[0,.95,.82]));
 for(const [x,y] of [[-.35,.6],[.1,.55],[.4,.65],[-.1,.85]])body.add(part('box',[.42,.2,.2],'#ffcf33',[x,y,.78],[0,0,0],{emissive:'#8a5a00'}));
 door.position.set(-.75,.95,.86);door.add(part('box',[1.5,1.32,.14],'#76828f',[.75,0,.03]),part('ring',[.3,.06],'#ffd84a',[.75,0,.16]),part('ball',[.13],'#ffd84a',[.75,0,.16]));for(const a of [0,1,2])door.add(part('box',[.62,.07,.07],'#ffd84a',[.75,0,.17],[0,0,a*Math.PI/3]));
 body.add(door,part('tube',[.62,.62,.08],'#ffd84a',[0,1.98,-.02]),part('tube',[.44,.44,.1],c,[0,1.99,-.02]),part('box',[.1,.12,.62],'#fffdf4',[0,2,-.02],[0,.6,0]));g.add(body);g.userData={body,door};return g;
}
function bills(){const q=new T.Group();q.add(part('box',[.36,.16,.22],'#8fd19a',[0,0,0],[0,0,0],{emissive:'#2d6b3c'}),part('box',[.08,.17,.23],'#fffdf4'));return q;}
