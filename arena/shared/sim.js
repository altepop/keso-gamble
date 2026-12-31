// 1試合の規則。DOM・通信・時計を参照せず、同じ入力から同じ結果になる。
import {TICK,DT,ticks,RADIUS,SPEED,AMMO,COMBAT,SLIP,WINDOW,BELL,OVERTIME,RULES,CHARS,MAPS,RULE_VERSION,BALL,MODES,ruleOf} from './config.js';
import {clamp,dist,inRect,circleHitsRect,resolveCircle,segCircle,segRect,distToSegment,lineClear,triangle,random,connected} from './geometry.js';

const EPS=1e-9;
const HOLD=ticks(WINDOW.hold),BELL_HOLD=ticks(BELL.hold),BELL_OPEN=ticks(BELL.open),CYCLE=ticks(WINDOW.cycle);
export const NO_INPUT=Object.freeze({mx:0,my:0,ax:0,ay:0,fire:0,sup:0,use:0,gad:0});
const finite=(v,m)=>Number.isFinite(v)?clamp(v,-m,m):0;
/** 端末から来た値を安全な範囲に揃える。fire/sup は 0=なし 1=照準あり 2=自動照準。 */
export function cleanInput(i){
 i??={};let mx=finite(i.mx,1),my=finite(i.my,1);const m=Math.hypot(mx,my);if(m>1){mx/=m;my/=m;}
 const mode=v=>v===1||v===2?v:0;
 return {mx,my,ax:finite(i.ax,30),ay:finite(i.ay,30),fire:mode(i.fire),sup:mode(i.sup),use:i.use?1:0,gad:i.gad?1:0};
}

/** seats: [{id,name,team,char,cpu}] */
export function createMatch({seats,size=3,seed=1,bell=true,mode='vault',id='local'}){
 const mapId=MODES[mode]?.map,map=MAPS[mapId],rule=RULES[size];if(!map||!rule)throw Error('Unknown arena rule');
 const s={v:RULE_VERSION,id,size,mode,mapId,hold:0,stopped:0,ball:null,seed,rng:seed|0,tick:0,phase:'play',winner:null,score:[0,0],bellOn:!!bell&&mode==='vault',
  first:0,bells:[0,0],bellUntil:0,slips:[],walls:[],zones:[],melee:[],volleys:new Map(),nextId:1,players:[],shots:[],hazards:[],events:[],log:[],
  wood:map.wood.map(r=>({...r,hp:map.woodHp})),overtimeAt:null};
 s.first=random(s)<.5?0:1;
 const counts=[0,0];
 for(const seat of seats){
  if(!CHARS[seat.char]||(seat.team!==0&&seat.team!==1))throw Error('Invalid arena seat');
  const c=CHARS[seat.char],n=counts[seat.team]++,o=[0,-2,2][n]??0,at=map.spawn[seat.team];
  s.players.push({id:seat.id,name:seat.name,team:seat.team,char:seat.char,cpu:!!seat.cpu,x:at.x+o,y:at.y,face:seat.team?-Math.PI/2:Math.PI/2,
   hp:c.hp,ammo:AMMO,cool:0,charge:0,slips:0,dep:0,bell:0,alive:true,respawnAt:0,invulnUntil:0,revealUntil:0,combatAt:-999,
   burst:null,dash:null,dash2:null,push:null,want:null,boost:null,gadgetAt:0,hasteUntil:0,rageUntil:0,spd:c.speed,attacked:false,hurt:false,threatAt:-999,
   stats:{deposit:0,block:0,guard:0,goal:0,assist:0,steal:0,damage:0,heal:0,kills:0,deaths:0,bell:0}});
 }
 if(counts[0]>size||counts[1]>size||!counts[0]||!counts[1])throw Error('Invalid arena teams');
 if(mode==='ball')kickoff(s,BALL.start);
 else for(const [x,y] of [[0,0],[-.8,0],[.8,0]])addSlip(s,map.slip.x+x,map.slip.y+y);
 return s;
}
const addSlip=(s,x,y,delay=0,gold=false)=>s.slips.push({id:s.nextId++,x,y,at:s.tick+delay,gold});
const emit=(s,type,data={})=>s.events.push({type,...data});
/** 壊れない壁。サッカーの延長ではゴール脇だけが残る。 */
export const solidOf=(mapId,cleared)=>[...MAPS[mapId].posts??[],...cleared?[]:MAPS[mapId].stone];
const stoneOf=s=>solidOf(s.mapId,s.mode==='ball'&&s.overtimeAt!==null);
export const wallsOf=s=>[...stoneOf(s),...s.wood.filter(w=>w.hp>0),...s.walls];
const breakables=s=>[...s.wood.filter(w=>w.hp>0),...s.walls];
export const matchTicks=s=>ticks(ruleOf(s).time);
export const carrying=(s,p)=>p.slips>0||s.ball?.owner===p.id;
export function openWindows(s,tick=s.tick){
 if(s.phase==='overtime'||tick<s.bellUntil)return [true,true];
 const i=(Math.floor(tick/CYCLE)+s.first)%2;return [i===0,i===1];
}
/** 自機予測と共有する移動。p: {x,y,dash,push}（この関数だけが位置を連続的に変える）。速さは p.spd */
export function moveStep(p,input,rects,map){
 const forced=p.push??p.dash;let dx,dy;
 if(forced){dx=forced.vx*DT;dy=forced.vy*DT;if(--forced.left<=0){if(p.push)p.push=null;else p.dash=null;}}
 else{const v=p.spd??SPEED;dx=input.mx*v*DT;dy=input.my*v*DT;}
 // 1回の移動を半径未満に分割し、突進でも壁を抜けない。
 const n=Math.max(1,Math.ceil(Math.hypot(dx,dy)/.2));
 for(let i=0;i<n;i++){p.x+=dx/n;p.y+=dy/n;resolveCircle(p,RADIUS,rects,map);}
}
export function isHidden(s,p){
 if(s.ball?.owner===p.id)return false; // ボールを持つと隠れられない
 if(!p.alive||s.tick<p.revealUntil||!MAPS[s.mapId].bush.some(b=>inRect(p,b)))return false;
 return !s.players.some(e=>e.team!==p.team&&e.alive&&dist(e,p)<=COMBAT.bushReveal);
}
function autoTarget(s,p,range,walls,arc){
 let best=null,near=range+RADIUS;
 for(const e of s.players)if(e.team!==p.team&&e.alive&&!isHidden(s,e)){
  const d=dist(e,p);if(d<=near&&(arc||lineClear(p,e,walls))){near=d;best=e;}
 }
 return best;
}
function aimOf(s,p,input,mode,range,walls,arc){
 let x=input.ax,y=input.ay;
 if(mode===2){const e=autoTarget(s,p,range,walls,arc);if(e){x=e.x-p.x;y=e.y-p.y;}else{x=Math.cos(p.face)*range;y=Math.sin(p.face)*range;}}
 const len=Math.hypot(x,y);if(len<EPS){x=Math.cos(p.face);y=Math.sin(p.face);return {ang:p.face,len:arc?0:range,x,y};}
 return {ang:Math.atan2(y,x),len:Math.min(len,range),x:x/len,y:y/len};
}
function acted(s,p,attack=true){
 p.invulnUntil=0;if(!attack)return;
 p.attacked=true;p.combatAt=s.tick;p.revealUntil=s.tick+ticks(COMBAT.revealFor);p.dep=0;p.bell=0;
}
function bullet(s,p,ang,a,range,volley,extra={}){
 s.shots.push({...extra,range,id:s.nextId++,team:p.team,by:p.id,x:p.x,y:p.y,vx:Math.cos(ang)*a.speed,vy:Math.sin(ang)*a.speed,left:range,r:a.radius,damage:a.damage,volley});
}
function fire(s,p,input,mode,walls){
 const c=CHARS[p.char],a=c.attack,aim=aimOf(s,p,input,mode,c.range,walls,a.type==='lob'),volley=s.nextId++;
 p.ammo-=1;p.cool=ticks(COMBAT.interval);p.face=aim.ang;acted(s,p);emit(s,'fire',{id:p.id,x:p.x,y:p.y,a:r2(aim.ang)});const boost=p.boost;p.boost=null;
 if(a.type==='burst'){p.burst={left:a.count-1,ang:aim.ang,next:s.tick+ticks(a.gap),volley};bullet(s,p,aim.ang,a,c.range,volley);}
 else if(a.type==='spread')for(let i=0;i<a.count;i++)bullet(s,p,aim.ang+(i/(a.count-1)-.5)*a.arc,a,c.range,volley);
 else if(a.type==='wave')bullet(s,p,aim.ang,a,c.range,volley,{pierce:[]});
 else if(a.type==='single')bullet(s,p,aim.ang,a,c.range,volley,boost==='bounce'?{bounce:c.gadget.extra}:{});
 else if(a.type==='slash'){
  const inArc=q=>{const d=Math.hypot(q.x-p.x,q.y-p.y),t=Math.atan2(q.y-p.y,q.x-p.x)-aim.ang;return d<.6||Math.abs(Math.atan2(Math.sin(t),Math.cos(t)))<=a.arc/2;};
  for(const e of s.players)if(e.alive&&e.team!==p.team&&dist(e,p)<=c.range+RADIUS&&inArc(e)&&lineClear(p,e,walls))s.melee.push({target:e,by:p.id,damage:a.damage,volley});
  for(const w of breakables(s)){const q={x:clamp(p.x,w.x,w.x+w.w),y:clamp(p.y,w.y,w.y+w.h)};if(w.team!==p.team&&dist(p,q)<=c.range&&inArc(q))chip(s,w,a.damage);}
 }
 else s.hazards.push({id:s.nextId++,type:'lob',team:p.team,by:p.id,fx:p.x,fy:p.y,x:p.x+aim.x*aim.len,y:p.y+aim.y*aim.len,r:a.radius*(boost==='big'?c.gadget.scale:1),damage:a.damage,start:s.tick,at:s.tick+ticks(a.delay),volley});
}
function chip(s,w,damage){w.hp-=damage;if(w.hp<=0){if(w.id)s.walls=s.walls.filter(x=>x!==w);emit(s,'break',{x:w.x+w.w/2,y:w.y+w.h/2});}}
/** 仮設壁。向きは狙った方向に垂直な縦か横。置けない場所なら null。 */
export function wallSpot(s,p,aim){
 const u=CHARS.fujimura.super,map=MAPS[s.mapId],x=p.x+aim.x*aim.len,y=p.y+aim.y*aim.len,flat=Math.abs(aim.y)>=Math.abs(aim.x),w=flat?u.length:u.thick,h=flat?u.thick:u.length;
 const r={x:x-w/2,y:y-h/2,w,h},hit=(o,rad)=>circleHitsRect(o.x,o.y,rad,r),lap=q=>r.x<q.x+q.w&&r.x+r.w>q.x&&r.y<q.y+q.h&&r.y+r.h>q.y;
 if(r.x<0||r.y<0||r.x+w>map.w||r.y+h>map.h||wallsOf(s).some(lap)||s.players.some(q=>q.alive&&hit(q,RADIUS))||s.ball&&hit(s.ball,BALL.radius))return null;
 if([...map.exits.flat(),...map.spawn].some(q=>hit(q,1))||map.windows.some(q=>hit(q,WINDOW.radius))||map.bells.some(q=>hit(q,BELL.radius)))return null;
 if(map.goals?.some(g=>lap({x:g.x,y:g.y?map.h-3:0,w:g.w,h:3})))return null;
 return connected(map,[...wallsOf(s),r],[...map.exits.flat(),...map.windows,...(map.goals??[]).map(g=>({x:g.x+g.w/2,y:g.y?map.h-.6:.6}))],RADIUS)?r:null;
}
const allies=(s,p,r)=>s.players.filter(q=>q.alive&&q.team===p.team&&dist(p,q)<=r);
/** 均等配分の結果を先に計算する。画面の予測表示と発動で同じ式を使う。 */
export function sharePlan(list){const total=list.reduce((n,q)=>n+q.hp,0),max=list.reduce((n,q)=>n+q.max,0);return list.map(q=>Math.max(1,total*q.max/max));}
function heal(s,p,n){const h=Math.min(CHARS[p.char].hp-p.hp,n);if(h<=0)return;p.hp+=h;p.stats.heal+=h;emit(s,'heal',{id:p.id,x:p.x,y:p.y,n:Math.round(h)});}
function useGadget(s,p,input){
 const c=CHARS[p.char],g=c.gadget;if(s.tick<p.gadgetAt||p.dash||p.push)return;
 if(g.type==='cash'){if(p.ammo>AMMO-.5||p.hp<=c.hp*g.cost)return;p.hp-=c.hp*g.cost;p.ammo=Math.min(AMMO,p.ammo+g.ammo);}
 else if(g.type==='shove'){for(const e of s.players)if(e.alive&&e.team!==p.team&&dist(e,p)<=g.radius+RADIUS){const d=dist(e,p)||1;s.melee.push({target:e,by:p.id,damage:g.damage,push:{x:(e.x-p.x)/d,y:(e.y-p.y)/d,distance:g.push}});}}
 else if(g.type==='big'||g.type==='bounce'){if(p.boost)return;p.boost=g.type;}
 else if(g.type==='heal')for(const q of allies(s,p,g.radius))heal(s,q,g.amount);
 else if(g.type==='lunge'){const m=Math.hypot(input.mx,input.my),a=m>.1?Math.atan2(input.my,input.mx):p.face;const n=ticks(g.time),v=g.distance/(n*DT);p.dash={vx:Math.cos(a)*v,vy:Math.sin(a)*v,left:n};p.face=a;}
 p.gadgetAt=s.tick+ticks(g.cool);acted(s,p,g.type==='shove');p.invulnUntil=0;p.revealUntil=Math.max(p.revealUntil,s.tick+ticks(COMBAT.revealFor));emit(s,'gadget',{id:p.id,x:p.x,y:p.y,name:g.name,r:g.radius??0});
}
/** いまの足の速さ。加速は重ねず大きい方、減速は敵の河に入っている間だけ。 */
function pace(s,p){
 const c=CHARS[p.char];let up=1;if(s.tick<p.hasteUntil)up=CHARS.vdk.trait.haste;
 if(s.tick<p.rageUntil)up=Math.max(up,1+CHARS.seira.super.haste*(1-p.hp/c.hp));
 const down=s.zones.some(z=>z.team!==p.team&&dist(p,z)<=z.r)?CHARS.chiba.trait.slow:1;return c.speed*up*down;
}
function dash(s,p,aim,c){const v=c.distance/c.time;p.dash={vx:aim.x*v,vy:aim.y*v,left:ticks(c.time)};p.face=aim.ang;p.invulnUntil=0;emit(s,'dash',{id:p.id,x:p.x,y:p.y});}
function useSuper(s,p,input,mode,walls){
 const c=CHARS[p.char],u=c.super,aim=aimOf(s,p,input,mode,u.range,walls,u.type==='triangle');
 if(u.type==='dash'){
  // 自動照準の突進は敵ではなく進行方向へ。
  if(mode===2&&Math.hypot(input.mx,input.my)>.1){const m=Math.hypot(input.mx,input.my);Object.assign(aim,{x:input.mx/m,y:input.my/m,ang:Math.atan2(input.my,input.mx)});}
  else if(mode===2)Object.assign(aim,{x:Math.cos(p.face),y:Math.sin(p.face),ang:p.face});
  if(p.dash2){if(s.tick<p.dash2.from)return false;p.dash2=null;dash(s,p,aim,u);return true;}
  if(p.charge<c.charge)return false;
  p.charge=0;p.dash2={from:s.tick+ticks(u.gap),until:s.tick+ticks(u.window)};dash(s,p,aim,u);return true;
 }
 if(p.charge<c.charge)return false;
 let spot=null;if(u.type==='wall'&&!(spot=wallSpot(s,p,aim))){emit(s,'deny',{id:p.id,x:p.x,y:p.y});return false;}
 p.charge=0;p.face=aim.ang;acted(s,p,u.type==='horse'||u.type==='triangle');emit(s,'super',{id:p.id,x:p.x,y:p.y,name:u.name});
 if(u.type==='share'){const list=allies(s,p,u.radius),plan=sharePlan(list.map(q=>({hp:q.hp,max:CHARS[q.char].hp})));list.forEach((q,i)=>{const d=plan[i]-q.hp;if(d>0)p.stats.heal+=d;q.hp=plan[i];emit(s,'share',{id:q.id,x:q.x,y:q.y});});return true;}
 if(u.type==='rage'){p.rageUntil=s.tick+ticks(u.time);return true;}
 if(u.type==='wall'){s.walls.push({...spot,id:s.nextId++,team:p.team,hp:u.hp,until:s.tick+ticks(u.time)});return true;}
 const base={id:s.nextId++,team:p.team,by:p.id,damage:u.damage,start:s.tick,at:s.tick+ticks(u.delay)};
 if(u.type==='horse')s.hazards.push({...base,type:'horse',x:p.x,y:p.y,fx:p.x,fy:p.y,dx:aim.x,dy:aim.y,r:u.width/2,left:u.distance,hit:[]});
 else s.hazards.push({...base,type:'triangle',x:p.x+aim.x*aim.len,y:p.y+aim.y*aim.len,r:u.size});
 return true;
}
function drop(s,p){
 const n=p.slips;for(let i=0;i<n;i++){const a=i/n*Math.PI*2,o=n>1?.3:0;addSlip(s,p.x+Math.cos(a)*o,p.y+Math.sin(a)*o,ticks(SLIP.dropDelay),s.phase==='overtime');}
 p.slips=0;
}
function applyDamage(s,list){
 for(const h of list){
  const p=h.target,by=s.players.find(x=>x.id===h.by);if(!p.alive||s.tick<p.invulnUntil)continue;
  const c=CHARS[p.char],bc=CHARS[by.char],cut=c.trait.type==='tough'&&p.hp<=c.hp*c.trait.below?1-c.trait.cut:1,damage=Math.round(h.damage*cut),real=Math.min(p.hp,damage);p.hp-=damage;p.hurt=true;p.combatAt=s.tick;p.revealUntil=s.tick+ticks(COMBAT.revealFor);p.killer=by;
  emit(s,'hit',{id:p.id,by:h.by,x:p.x,y:p.y,damage});
  if(p.dep>0){p.dep=0;by.stats.block++;s.log.push({t:s.tick,type:'block',id:by.id,target:p.id});emit(s,'block',{id:by.id,target:p.id,x:p.x,y:p.y});}
  p.bell=0;by.stats.damage+=real;
  if(s.tick-p.threatAt<=ticks(3)){by.stats.guard++;p.threatAt=-999;}
  if(carrying(s,p))by.threatAt=s.tick;
  if(h.volley!==undefined){
   const v=s.volleys.get(h.volley)??{n:0,who:new Set(),t:s.tick};s.volleys.set(h.volley,v);v.n++;const fresh=!v.who.has(p.id);v.who.add(p.id);
   if(v.n===1){if(by.charge<bc.charge&&++by.charge===bc.charge)emit(s,'charged',{id:by.id});if(by.alive&&s.tick<by.rageUntil)heal(s,by,bc.super.heal);}
   if(bc.trait.type==='streak'&&v.n===bc.attack.count){by.hasteUntil=s.tick+ticks(bc.trait.time);emit(s,'haste',{id:by.id,x:by.x,y:by.y});}
   if(bc.trait.type==='refund'&&fresh&&v.who.size===2)by.ammo=Math.min(AMMO,by.ammo+bc.trait.ammo);
  }
  if(h.push){const v=h.push.distance/.2;p.push={vx:h.push.x*v,vy:h.push.y*v,left:ticks(.2)};p.dash=null;if(s.ball?.owner===p.id)loose(s,p);}
 }
 // HP は全弾を適用してから判定するので相打ちが成立する。
 for(const p of s.players)if(p.alive&&p.hp<=0){
  p.alive=false;p.hp=0;p.respawnAt=s.tick+ticks(COMBAT.respawn);p.stats.deaths++;p.killer.stats.kills++;
  Object.assign(p,{boost:null,hasteUntil:0,rageUntil:0,burst:null,dash:null,dash2:null,push:null,want:null,dep:0,bell:0});
  emit(s,'down',{id:p.id,by:p.killer.id,x:p.x,y:p.y,slips:p.slips});drop(s,p);if(s.ball?.owner===p.id)loose(s,p);
 }
 for(const p of s.players){if(p.killer&&!p.alive&&p.respawnAt===s.tick+ticks(COMBAT.respawn)){const t=CHARS[p.killer.char].trait;if(t.type==='feast'&&p.killer.alive)heal(s,p.killer,CHARS[p.killer.char].hp*t.heal);}delete p.killer;}
}
function stepShots(s,walls,hits){
 const stone=stoneOf(s),map=MAPS[s.mapId];
 s.shots=s.shots.filter(b=>{
  const len=Math.min(b.left,Math.hypot(b.vx,b.vy)*DT),v=Math.hypot(b.vx,b.vy),nx=b.x+b.vx/v*len,ny=b.y+b.vy/v*len;
  let t=Infinity,who=null,wood=null,face=null;
  // 太い音波でも壁に対しては細い弾として扱い、通路を抜けられるようにする。
  const pad=Math.min(b.r,.14);
  for(const r of stone){const q=segRect(b.x,b.y,nx,ny,r,pad);if(q<t){t=q;face=r;}}
  for(const r of breakables(s)){const q=segRect(b.x,b.y,nx,ny,r,pad);if(q<t){t=q;wood=face=r;}}
  const boost=()=>{const c=CHARS[s.players.find(p=>p.id===b.by).char].trait;return c.type==='sniper'&&b.range-b.left+len*Math.min(t,1)>=c.from?1+c.bonus:1;};
  if(b.pierce){for(const p of s.players)if(p.alive&&p.team!==b.team&&!b.pierce.includes(p.id)&&segCircle(b.x,b.y,nx,ny,p.x,p.y,RADIUS+b.r)<=Math.min(t,1)){b.pierce.push(p.id);hits.push({target:p,by:b.by,damage:b.damage,volley:b.volley});}}
  else for(const p of s.players)if(p.alive&&p.team!==b.team){const q=segCircle(b.x,b.y,nx,ny,p.x,p.y,RADIUS+b.r);if(q<t){t=q;who=p;wood=null;}}
  if(t<=1){
   if(who)hits.push({target:who,by:b.by,damage:b.damage*boost(),volley:b.volley});
   else{
    if(wood&&wood.team!==b.team)chip(s,wood,b.damage);
    if(b.bounce){b.x+=(nx-b.x)*t*.98;b.y+=(ny-b.y)*t*.98;const dx=b.x-clamp(b.x,face.x,face.x+face.w),dy=b.y-clamp(b.y,face.y,face.y+face.h);if(Math.abs(dx)>Math.abs(dy))b.vx=-b.vx;else b.vy=-b.vy;b.left=Math.max(b.left,b.bounce);b.bounce=0;emit(s,'bounce',{x:b.x,y:b.y});return true;}
   }
   return false;
  }
  b.x=nx;b.y=ny;b.left-=len;return b.left>EPS&&nx>0&&ny>0&&nx<map.w&&ny<map.h;
 });
}
function stepHazards(s,hits){
 const map=MAPS[s.mapId];
 s.hazards=s.hazards.filter(h=>{
  if(s.tick<h.at)return true;
  const foes=s.players.filter(p=>p.alive&&p.team!==h.team);
  if(h.type==='lob'){
   for(const p of foes)if(dist(p,h)<=h.r+EPS)hits.push({target:p,by:h.by,damage:h.damage,volley:h.volley});
   s.zones.push({id:h.id,x:h.x,y:h.y,r:h.r,team:h.team,until:s.tick+ticks(CHARS.chiba.trait.time)});emit(s,'boom',{x:h.x,y:h.y,r:h.r});return false;
  }
  if(h.type==='triangle'){
   const v=triangle(h.x,h.y,h.r),edge=CHARS.chiba.super.edge+RADIUS;
   for(const p of foes)if(v.some((a,i)=>distToSegment(p,a,v[(i+1)%3])<=edge))hits.push({target:p,by:h.by,damage:h.damage});
   emit(s,'tri',{x:h.x,y:h.y,r:h.r});return false;
  }
  const u=CHARS.ishihara.super,len=Math.min(h.left,u.speed*DT),nx=h.x+h.dx*len,ny=h.y+h.dy*len;
  for(const w of breakables(s))if(w.team!==h.team&&circleHitsRect(nx,ny,h.r,w))chip(s,w,w.hp);
  if(stoneOf(s).some(r=>circleHitsRect(nx,ny,RADIUS,r))||nx<0||ny<0||nx>map.w||ny>map.h)return false;
  for(const p of foes)if(!h.hit.includes(p.id)&&segCircle(h.x,h.y,nx,ny,p.x,p.y,h.r+RADIUS)<=1){h.hit.push(p.id);hits.push({target:p,by:h.by,damage:h.damage,push:{x:h.dx,y:h.dy,distance:u.push}});}
  h.x=nx;h.y=ny;h.left-=len;return h.left>EPS;
 });
}
function respawn(s,p){
 const foes=s.players.filter(e=>e.team!==p.team&&e.alive),safety=e=>Math.min(...foes.map(f=>dist(f,e)),99);
 const [a,b]=MAPS[s.mapId].exits[p.team],at=safety(b)>safety(a)?b:a;
 Object.assign(p,{x:at.x,y:at.y,alive:true,hp:CHARS[p.char].hp,ammo:AMMO,cool:0,invulnUntil:s.tick+ticks(COMBAT.invuln),revealUntil:0,combatAt:-999,face:p.team?-Math.PI/2:Math.PI/2});
 emit(s,'spawn',{id:p.id,team:p.team});
}
function stepBells(s,inputs){
 if(!s.bellOn||s.phase!=='play'||s.tick<s.bellUntil){for(const p of s.players)p.bell=0;return;}
 const done=[];
 for(const p of s.players){
  const ok=p.alive&&!s.bells[p.team]&&inputs[p.id]?.use&&!p.hurt&&!p.attacked&&dist(p,MAPS[s.mapId].bells[p.team])<=BELL.radius;
  p.bell=ok?p.bell+1:0;if(ok)p.invulnUntil=0;if(p.bell>=BELL_HOLD)done.push(p);
 }
 // 同じ時刻に両軍が押し切ったら、両軍とも使用済みにする。
 for(const p of done)if(!s.bells[p.team]){
  s.bells[p.team]=s.tick;s.bellUntil=s.tick+BELL_OPEN;p.bell=0;p.stats.bell++;
  s.log.push({t:s.tick,type:'bell',id:p.id,team:p.team});emit(s,'bell',{id:p.id,team:p.team});
 }
}
function stepDeposits(s){
 const open=openWindows(s),win=MAPS[s.mapId].windows;
 for(const p of s.players){
  const i=win.findIndex((w,k)=>open[k]&&dist(p,w)<=WINDOW.radius);
  if(!p.alive||!p.slips||i<0||p.hurt||p.attacked){p.dep=0;continue;}
  if(s.players.some(e=>e.team!==p.team&&e.alive&&dist(e,win[i])<=WINDOW.radius))continue;
  if(++p.dep<HOLD)continue;
  const n=p.slips;s.score[p.team]+=n;p.slips=0;p.dep=0;p.stats.deposit+=n;
  s.log.push({t:s.tick,type:'deposit',id:p.id,team:p.team,n,score:[...s.score]});
  emit(s,'deposit',{id:p.id,team:p.team,n,x:win[i].x,y:win[i].y});
 }
 // 同じ時刻の入金は両軍を集計した得点で記録する。
 for(const e of s.log)if(e.t===s.tick&&e.type==='deposit')e.score=[...s.score];
}
function stepSlips(s){
 s.slips=s.slips.filter(o=>{
  if(s.tick<o.at)return true;
  const near=s.players.filter(p=>p.alive&&p.slips<SLIP.max&&dist(p,o)<=SLIP.pick).sort((a,b)=>dist(a,o)-dist(b,o));
  if(!near.length||(near[1]&&Math.abs(dist(near[0],o)-dist(near[1],o))<EPS))return true;
  const p=near[0];p.slips++;p.invulnUntil=0;emit(s,'pick',{id:p.id});return false;
 });
 const r=RULES[s.size];
 if(s.phase==='play'&&s.tick%ticks(r.spawn)===0&&s.slips.length+s.players.reduce((n,p)=>n+p.slips,0)<r.cap){
  const c=MAPS[s.mapId].slip,a=random(s)*Math.PI*2;addSlip(s,c.x+Math.cos(a)*.6,c.y+Math.sin(a)*.6);emit(s,'slip');
 }
}
const finish=(s,winner,reason)=>{s.phase='end';s.winner=winner;s.reason=reason;emit(s,'end',{winner});};
function judge(s){
 if(s.mode==='ball')return judgeBall(s);
 const [a,b]=s.score,lead=a>b?0:b>a?1:null;
 if(s.phase==='overtime'){
  if(lead!==null)finish(s,lead,'overtime');else if(s.tick>=s.overtimeAt+ticks(OVERTIME))finish(s,null,'draw');return;
 }
 const target=RULES[s.size].target,reached=Math.max(a,b)>=target,time=s.tick>=matchTicks(s);
 if(!reached&&!time)return;
 if(lead!==null){finish(s,lead,reached?'target':'time');return;}
 s.phase='overtime';s.overtimeAt=s.tick;s.slips=[];s.bellUntil=0;
 for(const p of s.players){p.slips=0;p.dep=0;p.bell=0;}
 const c=MAPS[s.mapId].slip;addSlip(s,c.x,c.y,0,true);s.log.push({t:s.tick,type:'overtime'});emit(s,'overtime');
}
function kickoff(s,wait,raw=false){
 const map=MAPS[s.mapId],n=[0,0];if(!raw)s.hold=s.tick+ticks(wait);s.kickoffAt=null;s.shots=[];s.hazards=[];s.walls=[];s.zones=[];
 for(const p of s.players){
  Object.assign(p,{x:map.spawn[p.team].x+[0,-2,2][n[p.team]++],y:map.spawn[p.team].y,face:p.team?-Math.PI/2:Math.PI/2,hp:CHARS[p.char].hp,ammo:AMMO,cool:0,alive:true,respawnAt:0,invulnUntil:0,revealUntil:0,combatAt:-999,burst:null,dash:null,dash2:null,push:null,want:null,boost:null,hasteUntil:0,rageUntil:0});
 }
 s.ball={...map.ball,vx:0,vy:0,slow:0,owner:null,last:null,team:null,prev:null,barred:null,until:0};emit(s,'kickoff');
}
function kick(s,p,input,mode,power,walls){
 const k=power?BALL.power:BALL.kick,b=s.ball,goal=MAPS[s.mapId].goals[1-p.team];let aim=aimOf(s,p,mode===1?input:{ax:Math.cos(p.face),ay:Math.sin(p.face)},1,k.distance,walls,false);
 // 短く押したとき：ゴールへ届く射線があればゴールへ、なければ向いている方向へ。
 if(mode===2){const g={x:clamp(p.x,goal.x+1,goal.x+goal.w-1),y:goal.line};if(dist(p,g)<k.distance-.5&&lineClear(p,g,walls,BALL.radius)){const d=dist(p,g)||1;aim={x:(g.x-p.x)/d,y:(g.y-p.y)/d,ang:Math.atan2(g.y-p.y,g.x-p.x)};}}
 if(power)p.charge=0;else{p.ammo-=1;p.cool=ticks(COMBAT.interval);}
 p.face=aim.ang;acted(s,p);Object.assign(b,{x:p.x,y:p.y,vx:aim.x*k.speed,vy:aim.y*k.speed,slow:k.speed**2/2/k.distance,owner:null,barred:p.id,until:s.tick+ticks(BALL.regrab)});
 emit(s,'kick',{id:p.id,x:p.x,y:p.y,power});
}
function loose(s,p){const a=random(s)*Math.PI*2;Object.assign(s.ball,{x:p.x,y:p.y,vx:Math.cos(a)*2,vy:Math.sin(a)*2,slow:4,owner:null,barred:p.id,until:s.tick+ticks(BALL.regrab)});emit(s,'loose',{x:p.x,y:p.y});}
const inGoal=(g,o)=>o.x>g.x&&o.x<g.x+g.w&&(g.y?o.y>=g.line:o.y<=g.line);
function stepBall(s){
 const b=s.ball,map=MAPS[s.mapId],owner=s.players.find(p=>p.id===b.owner);
 if(owner){b.x=owner.x;b.y=owner.y;b.vx=b.vy=0;}
 else{
  const walls=wallsOf(s),v=Math.hypot(b.vx,b.vy);
  if(v>EPS){
   const n=Math.ceil(v*DT/.15);
   for(let i=0;i<n;i++){
    const x=b.x+b.vx*DT/n,y=b.y+b.vy*DT/n,own=b.team!==null&&map.goals[b.team];
    // 自分で蹴った球は自陣のゴール線で跳ね返る（自殺点なし）。
    if(own&&inGoal(own,{x,y})&&!inGoal(own,b)){b.vy=-b.vy*BALL.bounce;continue;}
    const q=resolveCircle({x,y},BALL.radius,walls,map),nx=q.x-x,ny=q.y-y,d=Math.hypot(nx,ny);b.x=q.x;b.y=q.y;
    if(d>1e-6){const dot=(b.vx*nx+b.vy*ny)/d;if(dot<0){b.vx-=(1+BALL.bounce)*dot*nx/d;b.vy-=(1+BALL.bounce)*dot*ny/d;emit(s,'bounce',{x:b.x,y:b.y});}}
    if(inGoal(map.goals[0],b)||inGoal(map.goals[1],b))break;
   }
   const now=Math.hypot(b.vx,b.vy),next=Math.max(0,now-b.slow*DT);if(now>EPS){b.vx*=next/now;b.vy*=next/now;}
  }
 }
 let team=owner?owner.team:b.team;
 const scored=[0,1].find(t=>t!==team&&team!==null&&inGoal(map.goals[t],b));
 if(scored!==undefined){goal(s,team);return;}
 if(owner)return;
 const near=s.players.filter(p=>p.alive&&!(p.id===b.barred&&s.tick<b.until)&&dist(p,b)<=BALL.pick).sort((x,y)=>dist(x,b)-dist(y,b));
 if(!near.length||near[1]&&Math.abs(dist(near[0],b)-dist(near[1],b))<EPS)return;
 const p=near[0];if(b.team!==null&&b.team!==p.team)p.stats.steal++;
 if(b.last!==p.id){b.prev=b.team===p.team?b.last:null;b.last=p.id;}
 b.team=p.team;b.owner=p.id;b.vx=b.vy=0;p.burst=null;p.want=null;p.invulnUntil=0;emit(s,'grab',{id:p.id});
}
function goal(s,team){
 const b=s.ball,by=s.players.find(p=>p.id===b.last),help=s.players.find(p=>p.id===b.prev&&p!==by);s.score[team]++;by.stats.goal++;if(help)help.stats.assist++;
 s.log.push({t:s.tick-s.stopped,type:'goal',id:by.id,help:help?.id??null,team,score:[...s.score]});emit(s,'goal',{id:by.id,help:help?.id??null,team,x:b.x,y:b.y});
 if(s.score[team]>=BALL.target||s.phase==='overtime'){finish(s,team,s.phase==='overtime'?'overtime':'target');return;}
 b.owner=null;b.vx=b.vy=0;s.hold=s.tick+ticks(BALL.pause);s.kickoffAt=s.hold-ticks(1);
}
function judgeBall(s){
 if(s.phase==='end')return;const played=s.tick-s.stopped;
 if(s.phase==='overtime'){if(played>=s.overtimeAt+ticks(BALL.overtime))finish(s,null,'draw');return;}
 if(played<matchTicks(s))return;const [a,b]=s.score;
 if(a!==b){finish(s,a>b?0:1,'time');return;}
 s.phase='overtime';s.overtimeAt=played;for(const w of s.wood)w.hp=0;s.log.push({t:played,type:'overtime'});emit(s,'overtime');kickoff(s,BALL.pause);
}
/** inputs: {[playerId]: input}。events はこの1回分だけを保持する。 */
export function step(s,inputs={}){
 s.events=[];if(s.phase==='end')return s;
 s.tick++;if(s.tick<=s.hold){s.stopped++;if(s.tick===s.hold)emit(s,'go');else if(s.kickoffAt===s.tick)kickoff(s,s.hold-s.tick,true);return s;}
 const map=MAPS[s.mapId],hits=[];s.melee=[];s.walls=s.walls.filter(w=>s.tick<w.until);s.zones=s.zones.filter(z=>s.tick<z.until);if(s.volleys.size>300)for(const [k,v] of s.volleys)if(s.tick-v.t>90)s.volleys.delete(k);
 let walls=wallsOf(s);
 for(const p of s.players){p.attacked=false;p.hurt=false;if(!p.alive&&s.tick>=p.respawnAt)respawn(s,p);}
 for(const p of s.players)if(p.alive){
  const i=inputs[p.id]??NO_INPUT,c=CHARS[p.char];
  p.spd=pace(s,p);const free=!p.dash&&!p.push;moveStep(p,i,walls,map);
  if(free&&Math.hypot(i.mx,i.my)>.1&&s.tick-p.combatAt>ticks(.4))p.face=Math.atan2(i.my,i.mx);
  if(p.dash2&&s.tick>p.dash2.until)p.dash2=null;
  if(p.cool>0)p.cool--;
  if(p.ammo<AMMO)p.ammo=Math.min(AMMO,p.ammo+DT/c.reload);
  const holder=s.ball?.owner===p.id;
  if(holder){if(i.sup&&p.charge>=c.charge)kick(s,p,i,i.sup,true,walls);}
  else if(i.sup)useSuper(s,p,i,i.sup,walls);
  if(i.gad&&!holder)useGadget(s,p,i);
  // 押した瞬間に撃てなくても0.2秒は覚えておき、入力の取りこぼし感を防ぐ。
  if(i.fire)p.want={input:i,until:s.tick+6};
  if(p.want&&s.tick>p.want.until)p.want=null;
  if(p.want&&!p.burst&&p.cool<=0&&p.ammo>=1-1e-6){if(s.ball?.owner===p.id)kick(s,p,p.want.input,p.want.input.fire,false,walls);else fire(s,p,p.want.input,p.want.input.fire,walls);p.want=null;}
  else if(i.fire&&p.ammo<1&&p.cool<=0&&!p.burst)emit(s,'empty',{id:p.id});
  if(p.burst&&s.tick>=p.burst.next){acted(s,p);bullet(s,p,p.burst.ang,c.attack,c.range,p.burst.volley);p.burst.next+=ticks(c.attack.gap);if(--p.burst.left<=0)p.burst=null;}
  if(s.tick-p.combatAt>=ticks(COMBAT.regenDelay)&&p.hp<c.hp){const h=Math.min(c.hp-p.hp,c.hp*COMBAT.regenRate*DT);p.hp+=h;p.stats.heal+=h;}
 }
 hits.push(...s.melee);stepShots(s,walls,hits);stepHazards(s,hits);applyDamage(s,hits);
 stepBells(s,inputs);
 const open=openWindows(s),was=openWindows(s,s.tick-1);if(open[0]!==was[0]||open[1]!==was[1])emit(s,'window',{open});
 if(s.ball)stepBall(s);else{stepDeposits(s);stepSlips(s);}judge(s);return s;
}
const r2=v=>Math.round(v*100)/100,r3=v=>Math.round(v*1000)/1000;
/** 1チームに見せてよい情報だけの写し。隠れた敵の座標・HP・残弾は含めない。 */
export function viewFor(s,team,me=null){
 return {k:s.tick,h:s.hold,st:s.stopped,...(s.ball&&{ball:{x:r2(s.ball.x),y:r2(s.ball.y),vx:r2(s.ball.vx),vy:r2(s.ball.vy),o:s.ball.owner}}),ph:s.phase,sc:s.score,w:s.winner,ot:s.overtimeAt,bu:s.bellUntil,be:s.bells,wood:s.wood.map(w=>Math.max(0,w.hp)),walls:s.walls.map(w=>({id:w.id,x:w.x,y:w.y,w:w.w,h:w.h,hp:w.hp,t:w.team,u:w.until})),zones:s.zones.map(z=>({id:z.id,x:r2(z.x),y:r2(z.y),r:r2(z.r),t:z.team,u:z.until})),
  slips:s.slips.map(o=>({id:o.id,x:r2(o.x),y:r2(o.y),g:o.gold?1:0})),
  players:s.players.map(p=>{
   const base={id:p.id,alive:p.alive};if(!p.alive)return {...base,back:p.respawnAt};
   if(p.team!==team&&isHidden(s,p))return {...base,hidden:true};
   const q={...base,x:r3(p.x),y:r3(p.y),f:r2(p.face),hp:Math.ceil(p.hp),n:p.slips,d:p.dep,b:p.bell,inv:s.tick<p.invulnUntil?1:0,dash:p.dash?1:0,fx:(s.tick<p.rageUntil?1:0)|(p.spd<CHARS[p.char].speed?2:0)|(s.tick<p.hasteUntil?4:0)|(p.boost?8:0)};
   if(p.team===team)q.sup=p.charge;
   if(p.team===team&&isHidden(s,p))q.bush=1;
   if(p.id===me)Object.assign(q,{x:p.x,y:p.y,ammo:r2(p.ammo),cool:p.cool,mv:{dash:p.dash,push:p.push,spd:p.spd},g:p.gadgetAt,d2:p.dash2});
   return q;
  }),
  shots:s.shots.map(b=>({id:b.id,t:b.team,by:b.by,x:r2(b.x),y:r2(b.y),vx:r2(b.vx),vy:r2(b.vy),l:r2(b.left)})),
  haz:s.hazards.map(h=>({id:h.id,type:h.type,t:h.team,x:r2(h.x),y:r2(h.y),fx:r2(h.fx??h.x),fy:r2(h.fy??h.y),dx:r3(h.dx??0),dy:r3(h.dy??0),r:h.r,l:r2(h.left??0),s:h.start,at:h.at}))};
}
/** イベントも視点ごとに絞る。草むらに入ったまま拾った敵などを漏らさない。 */
export function eventsFor(s,team){
 return s.events.filter(e=>{const p=s.players.find(q=>q.id===e.id);
  if(!p||p.team===team)return true;
  if(e.type==='pick'||e.type==='dash')return !isHidden(s,p);
  return !['empty','deny'].includes(e.type)&&e.type!=='charged';});
}
export function resultOf(s){
 const names=Object.fromEntries(s.players.map(p=>[p.id,p.name])),ball=s.mode==='ball',end=matchTicks(s);
 const left=t=>t<=end?Math.max(0,(end-t)/TICK):Math.max(0,(s.overtimeAt+ticks(ball?BALL.overtime:OVERTIME)-t)/TICK);
 const at=t=>(t>end?'延長 ':'')+'残り'+left(t).toFixed(1)+'秒',deps=s.log.filter(e=>e.type==='deposit'),moments=[];
 let lead=null,flip=null;
 for(const d of deps){const l=d.score[0]>d.score[1]?0:d.score[1]>d.score[0]?1:null;if(l!==null&&lead!==null&&l!==lead)flip=d;if(l!==null)lead=l;}
 const say=d=>`${names[d.id]}が${d.n}枚入金（${d.score[0]}対${d.score[1]}）`;
 if(flip)moments.push({t:flip.t,text:`${at(flip.t)}　${say(flip)}で逆転`});
 const block=s.log.findLast(e=>e.type==='block');if(block)moments.push({t:block.t,text:`${at(block.t)}　${names[block.id]}が${names[block.target]}の入金を阻止`});
 for(const b of s.log.filter(e=>e.type==='bell')){const d=deps.find(x=>x.team===b.team&&x.t>=b.t&&x.t<=b.t+BELL_OPEN);if(d)moments.push({t:b.t,text:`${at(b.t)}　${names[b.id]}が開通 → ${at(d.t)}　${say(d)}`});}
 const last=deps.at(-1);if(last&&last!==flip)moments.push({t:last.t,text:`${at(last.t)}　${say(last)}`});
 for(const g of s.log.filter(e=>e.type==='goal'))moments.push({t:g.t,text:`${at(g.t)}　${names[g.id]}がゴール${g.help===null?'':`（${names[g.help]}のパス）`}　${g.score[0]}対${g.score[1]}`});
 moments.sort((a,b)=>a.t-b.t);
 const top=k=>{const m=Math.max(...s.players.map(p=>p.stats[k]));return m>0?s.players.filter(p=>p.stats[k]===m).map(p=>p.id):[];};
 return {matchId:s.id,rule:s.v,mode:s.mode,size:s.size,seed:s.seed,ticks:s.tick,reason:s.reason,winner:s.winner,score:s.score,moments:moments.map(m=>m.text),
  topDeposit:top('deposit'),topBlock:top('block'),topGoal:top('goal'),topSteal:top('steal'),
  players:s.players.map(p=>({id:p.id,name:p.name,team:p.team,char:p.char,cpu:p.cpu,...p.stats,damage:Math.round(p.stats.damage),heal:Math.round(p.stats.heal)}))};
}
