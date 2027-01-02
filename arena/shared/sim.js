// 1試合の規則。DOM・通信・時計を参照せず、同じ入力から同じ結果になる。
import {hypot,sin,cos,atan2} from './math.js';
import {armOf,TICK,DT,ticks,RADIUS,SPEED,AMMO,COMBAT,RULES,CHARS,MAPS,RULE_VERSION,BALL,MODES,TEAMS,ruleOf} from './config.js';
import {clamp,dist,inRect,circleHitsRect,resolveCircle,segCircle,segRect,distToSegment,lineClear,triangle,random,connected,turf,packCut} from './geometry.js';

const EPS=1e-9;
/** 倒れたときとキックオフで消える、技の途中の状態。 */
const FRESH=()=>({alt:0,movedAt:-999,level:0,levelUntil:0,rootUntil:0,hitBy:{},diamondUntil:0,slumpUntil:0,awayUntil:0,home:null,cloakUntil:0,guardUntil:0,mealUntil:0,grit:0,gritUntil:0,tile:0,kind:null,mark:null,stunUntil:0,stunFree:0,warmUntil:0,mockUntil:0,mock:1,dive:null,taunt:null});
export const NO_INPUT=Object.freeze({mx:0,my:0,ax:0,ay:0,fire:0,sup:0,gad:0});
const finite=(v,m)=>Number.isFinite(v)?clamp(v,-m,m):0;
/** 端末から来た値を安全な範囲に揃える。fire/sup は 0=なし 1=照準あり 2=自動照準。 */
export function cleanInput(i){
 i??={};let mx=finite(i.mx,1),my=finite(i.my,1);const m=hypot(mx,my);if(m>1){mx/=m;my/=m;}
 const mode=v=>v===1||v===2?v:0;
 return {mx,my,ax:finite(i.ax,30),ay:finite(i.ay,30),fire:mode(i.fire),sup:mode(i.sup),gad:i.gad?1:0};
}

/** seats: [{id,name,team,char,cpu}] */
export function createMatch({seats,size=3,seed=1,mode='vault',map:chosen,id='local'}){
 const drill=chosen==='drill';
 const mapId=drill?'drill':MODES[mode]?.maps.includes(chosen)?chosen:MODES[mode]?.maps[0],map=MAPS[mapId],rule=RULES[size];if(!map||!rule)throw Error('Unknown arena rule');
 const s={v:RULE_VERSION,id,size,mode,mapId,hold:0,stopped:0,ball:null,seed,rng:seed|0,tick:0,phase:'play',winner:null,score:[0,0],
  walls:[],zones:[],plates:[],piles:[],melee:[],volleys:new Map(),nextId:1,players:[],shots:[],hazards:[],events:[],log:[],
  wood:map.wood.map(r=>({...r,hp:map.woodHp})),cut:[],overtimeAt:null,drill,safes:mode==='vault'&&!drill?map.safes.map((r,team)=>({...r,team,safe:1,hp:rule.hp,max:rule.hp})):[]};
 if(s.safes.length)s.score=[100,100];
 const counts=[0,0];
 for(const seat of seats){
  if(!CHARS[seat.char]||(seat.team!==0&&seat.team!==1))throw Error('Invalid arena seat');
  const c=CHARS[seat.char],n=counts[seat.team]++,o=[0,-2,2][n]??0,at=map.spawn[seat.team];
  s.players.push({id:seat.id,name:seat.name,team:seat.team,char:seat.char,cpu:!!seat.cpu,x:at.x+o,y:at.y,face:seat.team?-Math.PI/2:Math.PI/2,
   hp:c.hp,ammo:AMMO,cool:0,charge:0,alive:true,respawnAt:0,invulnUntil:0,revealUntil:0,combatAt:-999,
   burst:null,dash:null,push:null,want:null,...FRESH(),gadgetAt:0,rollAt:0,spd:c.speed,attacked:false,hurt:false,threatAt:-999,
   stats:{safe:0,guard:0,goal:0,assist:0,steal:0,damage:0,heal:0,kills:0,deaths:0}});
 }
 if(counts[0]>size||counts[1]>size||!counts[0]||!counts[1])throw Error('Invalid arena teams');
 if(mode==='ball')kickoff(s,BALL.start);else s.hold=ticks(BALL.start);
 return s;
}
const emit=(s,type,data={})=>s.events.push({type,...data});
/** 通れない物。サッカーの延長ではゴール脇だけが残る。金庫も通れない。 */
export const solidOf=(mapId,cleared)=>[...MAPS[mapId].posts??[],...cleared?[]:MAPS[mapId].stone,...MAPS[mapId].safes??[]];
const stoneOf=s=>[...MAPS[s.mapId].posts??[],...s.mode==='ball'&&s.overtimeAt!==null?[]:MAPS[s.mapId].stone];
const standing=s=>[...s.wood.filter(w=>w.hp>0),...s.walls];
export const wallsOf=s=>[...stoneOf(s),...standing(s),...s.safes];
/** 攻撃が当たる物。壁・くにがまえ・金庫。 */
const breakables=s=>[...standing(s),...s.safes];
export const matchTicks=s=>ticks(ruleOf(s).time);
export const carrying=(s,p)=>s.ball?.owner===p.id;
/** 自機予測と共有する移動。p: {x,y,dash,push}（この関数だけが位置を連続的に変える）。速さは p.spd */
export function moveStep(p,input,rects,map){
 const forced=p.push??p.dash;let dx,dy;
 if(forced){dx=forced.vx*DT;dy=forced.vy*DT;if(--forced.left<=0){if(p.push)p.push=null;else p.dash=null;}}
 else{const v=p.spd??SPEED;dx=input.mx*v*DT;dy=input.my*v*DT;}
 // 1回の移動を半径未満に分割し、突進でも壁を抜けない。
 const n=Math.max(1,Math.ceil(hypot(dx,dy)/.2));
 for(let i=0;i<n;i++){p.x+=dx/n;p.y+=dy/n;resolveCircle(p,RADIUS,rects,map);}
}
/** 遅れて届いた移動を1回ぶん進める。突進や突き飛ばしの間と、止まっている時は進めない。 */
export function lateMove(s,p,i){if(!p.alive||p.dash||p.push||s.phase==='end'||s.tick<=s.hold||s.tick<p.rootUntil||s.tick<p.stunUntil||isAway(s,p))return;moveStep(p,i,wallsOf(s),MAPS[s.mapId]);}
export const isAway=(s,p)=>s.tick<p.awayUntil;
export function isHidden(s,p){
 if(isAway(s,p))return true;
 if(s.ball?.owner===p.id)return false; // ボールを持つと隠れられない
 if(p.alive&&s.tick<p.cloakUntil&&s.tick>=p.revealUntil)return !s.players.some(e=>e.team!==p.team&&e.alive&&dist(e,p)<=COMBAT.bushReveal);
 if(!p.alive||s.tick<p.revealUntil||!turf(MAPS[s.mapId]).some((b,i)=>inRect(p,b)&&!s.cut.includes(i)))return false;
 return !s.players.some(e=>e.team!==p.team&&e.alive&&dist(e,p)<=(CHARS[e.char].trait.type==='geo'?CHARS[e.char].trait.radius:COMBAT.bushReveal));
}
/** 四角のうち、いちばん近い点。 */
export const edgeOf=(p,r)=>({x:clamp(p.x,r.x,r.x+r.w),y:clamp(p.y,r.y,r.y+r.h)});
function autoTarget(s,p,range,walls,arc){
 let best=null,near=range+RADIUS;
 for(const e of s.players)if(e.team!==p.team&&e.alive&&!isHidden(s,e)){
  const d=dist(e,p);if(d<=near&&(arc||lineClear(p,e,walls))){near=d;best=e;}
 }
 return best;
}
function aimOf(s,p,input,mode,range,walls,arc){
 let x=input.ax,y=input.ay;
 if(mode===2){const e=autoTarget(s,p,range,walls,arc);if(e){x=e.x-p.x;y=e.y-p.y;}else{const b=s.safes[1-p.team],q=b&&edgeOf(p,b);if(q&&dist(p,q)<=range&&(arc||lineClear(p,q,walls.filter(w=>w!==b)))){x=b.x+b.w/2-p.x;y=b.y+b.h/2-p.y;}else{x=cos(p.face)*range;y=sin(p.face)*range;}}}
 const len=hypot(x,y);if(len<EPS){x=cos(p.face);y=sin(p.face);return {ang:p.face,len:arc?0:range,x,y};}
 return {ang:atan2(y,x),len:Math.min(len,range),x:x/len,y:y/len};
}
function acted(s,p,attack=true){
 p.invulnUntil=0;if(!attack)return;
 p.attacked=true;p.combatAt=s.tick;p.revealUntil=s.tick+ticks(COMBAT.revealFor);
}
function bullet(s,p,ang,a,range,volley,extra={}){
 s.shots.push({...extra,id:s.nextId++,team:p.team,by:p.id,x:p.x,y:p.y,vx:cos(ang)*a.speed,vy:sin(ang)*a.speed,left:range,range,r:a.radius,damage:a.damage,volley});
}
/** 連射の1回ぶん。扇撃ちは1回で複数枚になる。 */
function volleyShot(s,p,ang,volley,walls){
 const c=armOf(p.char,p.alt),a=c.attack,n=a.fan??1;if(a.type==='slash')return strike(s,p,ang+(a.count?(random(s)*2-1)*a.wobble:0),volley,walls);
 for(let i=0;i<n;i++)bullet(s,p,ang+(n>1?(i/(n-1)-.5)*a.arc:0),p.kind===0?{...a,damage:a.damage*(1+c.trait.bonus)}:a,c.range,volley,p.kind===null?{}:{kind:p.kind});
}
/** 近接。目の前の扇形にいる敵と木柵をまとめて殴る。 */
function strike(s,p,ang,volley,walls){
 const c=armOf(p.char,p.alt),a=c.attack;emit(s,'swing',{id:p.id,x:p.x,y:p.y,a:r2(ang)});
 const inArc=q=>{const t=atan2(q.y-p.y,q.x-p.x)-ang;return hypot(q.x-p.x,q.y-p.y)<.6||Math.abs(atan2(sin(t),cos(t)))<=a.arc/2;};
 for(const e of s.players)if(e.alive&&e.team!==p.team&&dist(e,p)<=c.range+RADIUS&&inArc(e)&&lineClear(p,e,walls))s.melee.push({target:e,by:p.id,damage:a.damage,volley,fist:1});
 for(const w of breakables(s)){const q={x:clamp(p.x,w.x,w.x+w.w),y:clamp(p.y,w.y,w.y+w.h)};if(w.team!==p.team&&dist(p,q)<=c.range&&inArc(q)&&(!w.safe||lineClear(p,q,walls.filter(r=>r!==w))))chip(s,w,p,a.damage,0,volley);}
}
/** 狙撃。止まっていればまっすぐ。横に動いていれば弧を描き、狙った距離でねらいの線へ戻る。 */
function snipe(s,p,input,aim,a,range,volley){
 const side=-input.mx*sin(aim.ang)+input.my*cos(aim.ang);
 if(!p.dash&&!p.push&&Math.abs(side)>.5){
  const k=Math.sign(side),cross=Math.max(a.cross,aim.len),turn=-k*2*sin(a.open)*a.speed/cross;
  // 1刻みごとに折れ線で曲がるので、最初だけ半刻み戻すと弦の長さが合う。
  return bullet(s,p,aim.ang+k*a.open-turn*DT/2,a,cross*a.open/sin(a.open)+.8,volley,{turn});
 }
 bullet(s,p,aim.ang,{...a,damage:a.damage*(steady(s,p)?1:a.moving)},range,volley);
}
const steady=(s,p)=>s.tick-p.movedAt>=ticks(CHARS[p.char].attack.still);
function fire(s,p,input,mode,walls){
 const c=armOf(p.char,p.alt),a=c.attack,aim=aimOf(s,p,input,mode,c.range,walls,a.type==='lob'),volley=s.nextId++;
 p.ammo-=1;if(CHARS[p.char].trait.type==='tiles'){p.kind=p.tile;p.tile=(p.tile+1)%3;}p.cool=ticks(COMBAT.interval);p.face=aim.ang;acted(s,p);const full=!!a.spend&&p.level>=CHARS[p.char].trait.max;emit(s,'fire',{id:p.id,x:p.x,y:p.y,a:r2(aim.ang),...(full&&{z:1})});
 if(a.type==='burst'){const n=s.tick<p.diamondUntil?c.super.count:a.count;p.burst={left:n-1,ang:aim.ang,next:s.tick+ticks(a.gap),volley};p.cool=Math.max(p.cool,ticks(a.gap)*n);volleyShot(s,p,aim.ang,volley);}
 else if(a.type==='slash'){if(a.count){p.burst={left:a.count-1,ang:aim.ang,next:s.tick+ticks(a.gap),volley};p.cool=Math.max(p.cool,ticks(a.gap)*a.count);}volleyShot(s,p,aim.ang,volley,walls);}
 else if(a.type==='spread'){
  const n=a.count;for(let i=0;i<n;i++)bullet(s,p,aim.ang+(i/(n-1)-.5)*a.arc,a,c.range,volley);
 }
 else if(a.type==='wave')bullet(s,p,aim.ang,a,c.range,volley,{mend:a.mend,bounce:a.bounce,leap:a.leap,seen:[]});
 else if(a.type==='single'){const use=a.spend&&p.level>0;bullet(s,p,aim.ang,use?{...a,damage:a.damage*(1+a.spend)}:a,c.range,volley,a.plate?{plate:a.plate,pierce:[]}:full?{pierce:[],smash:true}:{});if(use)p.level--;}
 else if(a.type==='blast')bullet(s,p,aim.ang,a,aim.len,volley,{blast:a.blast});
 else if(a.type==='snipe')snipe(s,p,input,aim,a,c.range,volley);
 else s.hazards.push({id:s.nextId++,type:'lob',team:p.team,by:p.id,fx:p.x,fy:p.y,x:p.x+aim.x*aim.len,y:p.y+aim.y*aim.len,r:a.radius,damage:a.damage,start:s.tick,at:s.tick+ticks(a.delay),volley});
}
/** 誰も持っていない球を戦車で押し飛ばす。ゲージも弾も余分に使わない。 */
function shunt(s,p,aim,speed){
 const b=s.ball;if(!b||b.owner!==null)return;if(b.last!==p.id){b.prev=b.team===p.team?b.last:null;b.last=p.id;}if(b.team!==null&&b.team!==p.team)p.stats.steal++;
 Object.assign(b,{vx:aim.x*speed,vy:aim.y*speed,slow:speed,team:p.team,barred:p.id,until:s.tick+ticks(BALL.regrab)});emit(s,'kick',{id:p.id,x:b.x,y:b.y,power:false});
}
/** ウルトが通った所の草を刈る。hit は、その四角に当たったかどうか。 */
function mow(s,hit){turf(MAPS[s.mapId]).forEach((b,i)=>{if(!s.cut.includes(i)&&hit(b))s.cut.push(i);});}
/** ウルトが当たった所の壁と草を、まとめて消す。 */
function raze(s,by,hit){mow(s,hit);for(const w of standing(s))if(w.team!==by.team&&hit(w))chip(s,w,by,0,1);}
/** 壁や金庫を削る。hard の壁は必殺（smash）だけで一度に壊れる。金庫はどの攻撃でも、その攻撃のダメージぶんだけ減る。 */
function chip(s,w,by,damage,smash,volley){
 if(w.safe)return crack(s,w,by,damage,volley);if(w.hard&&!smash)return;w.hp-=smash?w.hp:damage;if(w.hp<=0){if(w.id)s.walls=s.walls.filter(x=>x!==w);emit(s,'break',{x:w.x+w.w/2,y:w.y+w.h/2});}
}
function crack(s,w,by,damage,volley){
 if(w.team===by.team||w.hp<=0)return;const was=w.hp/w.max,real=Math.min(w.hp,Math.round(damage));w.hp-=real;by.stats.safe+=real;by.stats.damage+=real;if(volley!==undefined)credit(s,by,volley);
 const now=w.hp/w.max,at={id:by.id,team:w.team,x:w.x+w.w/2,y:w.y+w.h/2};emit(s,'safe',{...at,damage:real});
 for(const k of [.5,.25])if(was>k&&now<=k&&now>0){s.log.push({t:s.tick-s.stopped,type:'safe',id:by.id,team:w.team,left:k*100});emit(s,'alarm',{...at,left:k*100});}
 if(!w.hp){s.log.push({t:s.tick-s.stopped,type:'open',id:by.id,team:w.team});emit(s,'open',at);}
}
/** くにがまえの4辺。置けない辺は抜き、2辺も残らないか通路が完全にふさがるなら null。 */
export function frameSpots(s,p,aim){
 const u=CHARS.fujimura.super,map=MAPS[s.mapId],x=p.x+aim.x*aim.len-u.side/2,y=p.y+aim.y*aim.len-u.side/2,t=u.thick,L=u.side;
 const sides=[{x,y,w:L,h:t},{x,y:y+L-t,w:L,h:t},{x,y:y+t,w:t,h:L-2*t},{x:x+L-t,y:y+t,w:t,h:L-2*t}].filter(r=>{
  const hit=(o,rad)=>circleHitsRect(o.x,o.y,rad,r),lap=q=>r.x<q.x+q.w&&r.x+r.w>q.x&&r.y<q.y+q.h&&r.y+r.h>q.y;
  if(r.x<0||r.y<0||r.x+r.w>map.w||r.y+r.h>map.h||s.players.some(q=>q.alive&&hit(q,RADIUS+.02))||s.ball&&hit(s.ball,BALL.radius))return false;
  if([...map.exits.flat(),...map.spawn].some(q=>hit(q,1))||(map.safes??[]).some(q=>lap({x:q.x-1,y:q.y-1,w:q.w+2,h:q.h+2})))return false;
  return !map.goals?.some(g=>lap({x:g.x,y:g.y?map.h-3:0,w:g.w,h:3}));
 });
 if(sides.length<2)return null;
 return connected(map,[...wallsOf(s),...sides],[...map.exits.flat(),...map.spawn,...(map.goals??[]).map(g=>({x:g.x+g.w/2,y:g.y?map.h-.6:.6}))],RADIUS)?sides:null;
}
const allies=(s,p,r)=>s.players.filter(q=>q.alive&&q.team===p.team&&dist(p,q)<=r);
/** 均等配分の結果を先に計算する。画面の予測表示と発動で同じ式を使う。 */
export function sharePlan(list){const total=list.reduce((n,q)=>n+q.hp,0),max=list.reduce((n,q)=>n+q.max,0);return list.map(q=>Math.max(1,total*q.max/max));}
function heal(s,p,n){const h=Math.min(CHARS[p.char].hp-p.hp,n);if(h<=0)return;p.hp+=h;p.stats.heal+=h;emit(s,'heal',{id:p.id,x:p.x,y:p.y,n:Math.round(h)});}
function useGadget(s,p){
 const c=CHARS[p.char],g=c.gadget;if(s.tick<p.gadgetAt||p.dash||p.push)return;
 if(g.type==='relist'){if(p.ammo<1||p.hp>=c.hp)return emit(s,'empty',{id:p.id});p.ammo=0;p.slumpUntil=0;heal(s,p,c.hp*g.heal);}
 else if(g.type==='shove'){for(const e of s.players)if(e.alive&&e.team!==p.team&&dist(e,p)<=g.radius+RADIUS){const d=dist(e,p)||1;s.melee.push({target:e,by:p.id,damage:g.damage,push:{x:(e.x-p.x)/d,y:(e.y-p.y)/d,distance:Math.max(.6,g.keep-d)}});}}
 else if(g.type==='reroll'){
  p.alt=p.alt?0:1;p.want=null;p.gadgetAt=s.tick+ticks(g.cool);const to=p.alt?c.alt.weapon:'近接';
  if(s.tick<p.rollAt)return emit(s,'gadget',{id:p.id,x:p.x,y:p.y,name:to,r:0});
  p.rollAt=s.tick+ticks(g.every);const k=['ammo','hp','charge','miss'][Math.floor(random(s)*4)];
  if(k==='ammo')p.ammo=AMMO;else if(k==='hp')heal(s,p,c.hp*g.heal);else if(k==='charge'){const was=p.charge;p.charge=Math.min(c.charge,was+g.charge);if(was<c.charge&&p.charge===c.charge)emit(s,'charged',{id:p.id});}
  acted(s,p,false);emit(s,'gadget',{id:p.id,x:p.x,y:p.y,name:to+'　'+{ammo:'当たり！ 弾',hp:'当たり！ 回復',charge:'当たり！ ウルト',miss:'抽選ははずれ'}[k],r:0});return;
 }
 else if(g.type==='retire'){p.awayUntil=s.tick+ticks(g.time);p.want=null;}
 else if(g.type==='pile'){if(p.hp<=c.hp*g.cost+1)return emit(s,'empty',{id:p.id});p.hp-=c.hp*g.cost;const mine=s.piles.filter(q=>q.by===p.id&&!q.chain);if(mine.length>=g.max)s.piles.splice(s.piles.indexOf(mine[0]),1);s.piles.push({id:s.nextId++,by:p.id,team:p.team,x:p.x,y:p.y,until:s.tick+ticks(g.time),chain:null,at:0});}
 else if(g.type==='guard')p.guardUntil=s.tick+ticks(g.time);
 else if(g.type==='cloak'){p.cloakUntil=s.tick+ticks(g.time);p.revealUntil=0;p.gadgetAt=s.tick+ticks(g.cool);p.invulnUntil=0;emit(s,'gadget',{id:p.id,x:p.x,y:p.y,name:g.name,r:0});return;}
 else if(g.type==='meal'){if(p.hp>=c.hp)return emit(s,'empty',{id:p.id});p.mealUntil=s.tick+ticks(g.time);}
 else if(g.type==='recall'){const mine=s.plates.filter(q=>q.by===p.id&&!q.back);if(!mine.length)return emit(s,'empty',{id:p.id});const back={volley:s.nextId++,n:{}};for(const q of mine)Object.assign(q,{back,hit:[],until:s.tick+ticks(3)});}
 p.gadgetAt=s.tick+ticks(g.cool);acted(s,p,['shove','recall'].includes(g.type));p.revealUntil=Math.max(p.revealUntil,s.tick+ticks(COMBAT.revealFor));emit(s,'gadget',{id:p.id,x:p.x,y:p.y,name:g.name,r:g.radius??0});
}
/** 予約した帰還。持ち物があるとき、印の上に壁があるときは帰れない。 */
function comeHome(s,p,walls){
 const h=p.home;p.home=null;if(carrying(s,p)||walls.some(w=>circleHitsRect(h.x,h.y,RADIUS,w))){emit(s,'stay',{id:p.id,x:p.x,y:p.y});return;}
 emit(s,'home',{id:p.id,x:p.x,y:p.y,tx:h.x,ty:h.y});p.x=h.x;p.y=h.y;p.dash=p.push=null;
}
/** いまの足の速さ。加速は重ねず大きい方、減速も最も重いものだけ。隠れた敵の人数は数えない（位置が漏れるため）。 */
function pace(s,p){
 const c=CHARS[p.char],t=c.trait,u=c.super;let up=1,down=1;
 if(s.tick<p.diamondUntil)up=u.haste;else if(s.tick<p.slumpUntil)down=u.slow;
 if(t.type==='escalate')up=1+t.speed*p.level;
 if(s.tick<p.warmUntil)up=Math.max(up,t.bath.haste);
 if(s.tick<p.mealUntil)down=Math.min(down,c.gadget.slow);
 for(const e of s.players){const q=CHARS[e.char].trait;if(q.type==='scary'&&e.alive&&e.team!==p.team&&dist(e,p)<=q.radius&&!isHidden(s,e))down=Math.min(down,q.slow);}
 if(s.tick<p.mockUntil)down=Math.min(down,p.mock);
 if(s.tick<Math.max(p.guardUntil,p.rootUntil,p.stunUntil))down=0; // 幽閉中と足止め中は動けない
 return c.speed*up*down;
}
/** 技の途中に毎回進めるもの：食事・温泉・寿司の回復、戦車、煽りの着地。 */
function stepMoves(s,p){
 const c=CHARS[p.char],u=c.super,g=c.gadget,t=c.trait,eat=n=>{const h=Math.min(c.hp-p.hp,n);p.hp+=h;p.stats.heal+=h;};
 // 隠れている間の回復で居場所がばれないよう、出来事は送らない。
 if(s.tick<=Math.max(p.mealUntil,g.type==='cloak'?p.cloakUntil:0))eat(c.hp*g.heal/ticks(g.time));
 if(p.grit&&s.tick>=Math.max(p.gritUntil,p.guardUntil))p.grit=0;
 // 幽閉明け：腹にためた分を、まわりの敵と金庫へ返す。
 if(g.type==='guard'&&s.tick===p.guardUntil-1){
  const n=g.damage+p.grit;p.grit=0;emit(s,'vent',{id:p.id,x:p.x,y:p.y,r:g.radius,n:Math.round(n)});
  for(const e of s.players)if(e.alive&&e.team!==p.team&&dist(e,p)<=g.radius+RADIUS){const d=dist(e,p)||1;s.melee.push({target:e,by:p.id,damage:n,push:{x:(e.x-p.x)/d,y:(e.y-p.y)/d,distance:g.push}});}
  for(const w of s.safes)if(circleHitsRect(p.x,p.y,g.radius,w))chip(s,w,p,n);
 }
 if(p.dive){
  for(const e of s.players)if(e.alive&&e.team!==p.team&&!p.dive.hit.includes(e.id)&&dist(e,p)<=u.width+RADIUS){p.dive.hit.push(e.id);s.melee.push({target:e,by:p.id,damage:u.damage,push:{x:p.dive.x,y:p.dive.y,distance:u.push}});}
  for(const w of breakables(s))if(w.team!==p.team&&circleHitsRect(p.x,p.y,u.width,w)){if(w.safe){if(p.dive.hit.includes('safe'))continue;p.dive.hit.push('safe');}chip(s,w,p,u.damage,1);}
  mow(s,b=>circleHitsRect(p.x,p.y,u.width,b));
  if(s.ball&&dist(s.ball,p)<=u.width+BALL.radius)shunt(s,p,p.dive,BALL.power.speed*.8);if(!p.dash)p.dive=null;
 }
 if(p.taunt&&!p.dash){p.taunt=null;emit(s,'taunt',{id:p.id,x:p.x,y:p.y,r:u.radius});for(const e of s.players)if(e.alive&&e.team!==p.team&&dist(e,p)<=u.radius+RADIUS)s.melee.push({target:e,by:p.id,damage:u.damage,mock:u});for(const w of s.safes)if(circleHitsRect(p.x,p.y,u.radius,w))chip(s,w,p,u.damage);raze(s,p,b=>circleHitsRect(p.x,p.y,u.radius,b));puddle(s,p,p);}
}
function dash(s,p,aim,c){const n=ticks(c.time),v=c.distance/(n*DT);p.dash={vx:aim.x*v,vy:aim.y*v,left:n};p.face=aim.ang;p.invulnUntil=0;emit(s,'dash',{id:p.id,x:p.x,y:p.y});}
function useSuper(s,p,input,mode,walls){
 const c=CHARS[p.char],u=c.super,aim=aimOf(s,p,input,mode,u.range,walls,['triangle','frame','cash','rail'].includes(u.type));if(p.charge<c.charge)return false;
 let spots=null;if(u.type==='frame'&&!(spots=frameSpots(s,p,aim))){emit(s,'deny',{id:p.id,x:p.x,y:p.y});return false;}
 // 自動照準の踏み込みは敵ではなく進行方向へ。
 if(['diamond','dive'].includes(u.type)&&mode===2){const m=hypot(input.mx,input.my),a=m>.1?atan2(input.my,input.mx):p.face;Object.assign(aim,{x:cos(a),y:sin(a),ang:a});}
 p.charge=0;p.face=aim.ang;acted(s,p,!['share','diamond','frame'].includes(u.type));emit(s,'super',{id:p.id,x:p.x,y:p.y,name:u.name});
 if(u.type==='share'){const list=allies(s,p,u.radius),plan=sharePlan(list.map(q=>({hp:q.hp,max:CHARS[q.char].hp})));list.forEach((q,i)=>{const to=Math.min(CHARS[q.char].hp,plan[i]+u.heal),d=to-q.hp;if(d>0)p.stats.heal+=d;q.hp=to;emit(s,'share',{id:q.id,x:q.x,y:q.y});});return true;}
 if(u.type==='diamond'){p.diamondUntil=s.tick+ticks(u.last);p.slumpUntil=p.diamondUntil+ticks(u.after);p.ammo=AMMO;dash(s,p,aim,u);return true;}
 if(u.type==='frame'){const box={x:p.x+aim.x*aim.len-u.side/2,y:p.y+aim.y*aim.len-u.side/2,w:u.side,h:u.side};raze(s,p,b=>b.x<box.x+box.w&&b.x+b.w>box.x&&b.y<box.y+box.h&&b.y+b.h>box.y);for(const r of spots)s.walls.push({...r,id:s.nextId++,team:p.team,hp:u.hp,until:s.tick+ticks(u.time)});const x=p.x+aim.x*aim.len,y=p.y+aim.y*aim.len;for(const e of s.players)if(e.alive&&e.team!==p.team&&!isAway(s,e)&&Math.abs(e.x-x)<u.side/2&&Math.abs(e.y-y)<u.side/2)s.melee.push({target:e,by:p.id,damage:u.damage});return true;}
 if(u.type==='dive'){p.dive={x:aim.x,y:aim.y,hit:[]};dash(s,p,aim,u);return true;}
 if(u.type==='taunt'){p.home={x:p.x,y:p.y,at:s.tick+ticks(u.time+u.stay)};p.taunt=true;dash(s,p,aim,{...u,distance:Math.max(1.5,aim.len)});return true;}
 if(u.type==='cash'){for(let i=0;i<u.count;i++){const a=i*2.4,d=i?u.spread*(.55+.45*(i%2)):0,at=s.tick+ticks(u.delay+u.gap*i);s.hazards.push({id:s.nextId++,type:'lob',team:p.team,by:p.id,fx:p.x,fy:p.y,x:p.x+aim.x*aim.len+cos(a)*d,y:p.y+aim.y*aim.len+sin(a)*d,r:u.radius,damage:u.damage,smash:1,start:s.tick+ticks(u.gap*i),at});}return true;}
 const base={id:s.nextId++,team:p.team,by:p.id,damage:u.damage,start:s.tick,at:s.tick+ticks(u.delay)};
 if(u.type==='horse'){base.damage*=1+u.rise*p.level;p.level=0;s.hazards.push({...base,type:'horse',x:p.x,y:p.y,fx:p.x,fy:p.y,dx:aim.x,dy:aim.y,r:u.width/2,left:u.distance,hit:[]});}
 else if(u.type==='rail')s.hazards.push({...base,type:'rail',x:p.x,y:p.y,dx:aim.x,dy:aim.y,r:u.width/2,left:u.range});
 else s.hazards.push({...base,type:'triangle',x:p.x+aim.x*aim.len,y:p.y+aim.y*aim.len,r:u.size});
 return true;
}
/** VDKの印。VDKが付け、味方の攻撃でも1回の攻撃につき1つ増える。たまるとはじける。 */
function stamp(s,by,p,h,extra){
 const t=CHARS.vdk.trait;if(h.volley===undefined)return;if(p.mark&&(s.tick>=p.mark.until||p.mark.team!==by.team))p.mark=null;
 if(!p.mark){if(by.char!=='vdk')return;p.mark={team:by.team,by:by.id,n:0,until:0,seen:[]};}
 if(p.mark.seen.includes(h.volley))return;p.mark.seen.push(h.volley);p.mark.until=s.tick+ticks(t.last);if(++p.mark.n<t.need)return;
 extra.push({target:p,by:p.mark.by,damage:t.damage,pop:1});p.mark.n=0;
}
function stun(s,p,time,guard){if(s.tick<p.stunFree)return;p.stunUntil=s.tick+ticks(time);p.stunFree=s.tick+ticks(guard);p.want=p.burst=p.dash=null;if(s.ball?.owner===p.id)loose(s,p);emit(s,'stun',{id:p.id,x:p.x,y:p.y});}
/** 攻めた側の特性による倍率。 */
function edge(by){
 const t=CHARS[by.char].trait;
 if(t.type==='escalate')return 1+t.damage*by.level;
 return 1;
}
/** 良かったこの距離で：離れた敵からの攻撃を減らす。そばの味方にも効き、何人いても重ならない。 */
function farGuard(s,by,p){const t=CHARS.matsumoto.trait;return dist(by,p)>=t.far&&s.players.some(q=>q.alive&&q.team===p.team&&q.char==='matsumoto'&&dist(q,p)<=t.radius)?1-t.cut:1;}
function rise(s,p,n){const t=CHARS[p.char].trait;if(t.type!=='escalate'||!p.alive)return;const was=p.level;p.level=Math.min(t.max,was+n);p.levelUntil=s.tick+ticks(t.last);if(p.level>was)emit(s,'rise',{id:p.id,x:p.x,y:p.y,n:p.level});}
/** 1回の攻撃につき1回だけ必殺ゲージを増やす。回復も命中に数える。 */
function credit(s,by,volley){
 const v=s.volleys.get(volley)??{n:0,t:s.tick};s.volleys.set(volley,v);if(++v.n>1)return false;
 const need=CHARS[by.char].charge;if(by.charge<need&&++by.charge===need)emit(s,'charged',{id:by.id});return true;
}
function applyDamage(s,list){
 const extra=[];
 const deal=h=>{
  const p=h.target,by=s.players.find(x=>x.id===h.by);if(!p.alive||s.tick<p.invulnUntil||isAway(s,p))return;
  const c=CHARS[p.char],guard=farGuard(s,by,p),mul=edge(by)*guard*(s.tick<p.guardUntil?1-c.gadget.cut:1)*(1-(c.trait.type==='escalate'?c.trait.cut*p.level:0)),damage=Math.round(h.damage*mul),real=Math.min(Math.max(0,p.hp),damage);p.hp-=damage;p.hurt=true;p.combatAt=s.tick;p.revealUntil=s.tick+ticks(COMBAT.revealFor);p.killer=by;p.hitBy[by.id]=s.tick;if(c.trait.type==='grit'){p.grit=Math.min(c.trait.max,p.grit+real*c.trait.store);p.gritUntil=s.tick+ticks(c.trait.last);}
  emit(s,'hit',{id:p.id,by:h.by,x:p.x,y:p.y,damage,...(guard<1&&{far:1}),...(h.pop&&{pop:1})});
  by.stats.damage+=real;
  if(s.tick-p.threatAt<=ticks(3)){by.stats.guard++;p.threatAt=-999;}
  if(carrying(s,p))by.threatAt=s.tick;
  if(h.volley!==undefined&&credit(s,by,h.volley)&&h.fist)rise(s,by,1);
  if(h.kind===1&&by.alive){const n=Math.min(CHARS[by.char].hp-by.hp,real*CHARS.chiba.trait.heal);by.hp+=n;by.stats.heal+=n;}
  if(h.kind===2)h.mock=CHARS.chiba.trait;
  if(h.stun)stun(s,p,h.stun.stun,h.stun.guard);stamp(s,by,p,h,extra);
  if(h.mock){p.mockUntil=s.tick+ticks(h.mock.last);p.mock=h.mock.slow;}
  if(h.plate&&++h.plate[p.id]===CHARS[by.char].trait.need){p.rootUntil=s.tick+ticks(CHARS[by.char].trait.root);emit(s,'root',{id:p.id,x:p.x,y:p.y});}
  if(h.push){const v=h.push.distance/.2;p.push={vx:h.push.x*v,vy:h.push.y*v,left:ticks(.2)};p.dash=null;if(s.ball?.owner===p.id)loose(s,p);}
 };
 for(const h of list)deal(h);while(extra.length)deal(extra.shift());
 // HP は全弾を適用してから判定するので相打ちが成立する。
 for(const p of s.players)if(p.alive&&p.hp<=0){
  const help=Object.keys(p.hitBy).map(Number).filter(id=>id!==p.killer.id&&s.tick-p.hitBy[id]<=ticks(5));
  p.alive=false;p.hp=0;p.respawnAt=s.tick+ticks(s.mode==='ball'?BALL.respawn:COMBAT.respawn);p.stats.deaths++;p.killer.stats.kills++;rise(s,p.killer,CHARS[p.killer.char].trait.kill);
  Object.assign(p,{...FRESH(),burst:null,dash:null,push:null,want:null});
  emit(s,'down',{id:p.id,by:p.killer.id,help,x:p.x,y:p.y});if(s.ball?.owner===p.id)loose(s,p);
 }
 for(const p of s.players)delete p.killer;
}
function pop(s,b,x,y,hits){for(const p of s.players)if(p.alive&&p.team!==b.team&&hypot(p.x-x,p.y-y)<=b.blast+RADIUS)hits.push({target:p,by:b.by,damage:b.damage,volley:b.volley});emit(s,'boom',{x,y,r:b.blast});ignite(s,b.by,x,y,b.blast);}
/** メカエルの札束の山。自分の爆発が触れると火が付き、近くの自分の山へ順に燃え移る。1回の連鎖で同じ敵に当たるのは1度だけ。 */
function ignite(s,by,x,y,r,chain,wait=0){for(const q of s.piles)if(q.by===by&&!q.chain&&hypot(q.x-x,q.y-y)<=r){q.chain=chain??={hit:[],volley:s.nextId++};q.at=s.tick+wait;q.until=s.tick+99;}}
function stepPiles(s,hits){
 const g=CHARS.mechael.gadget;
 for(const q of s.piles.filter(q=>q.chain&&s.tick>=q.at)){
  for(const e of s.players)if(e.alive&&e.team!==q.team&&!q.chain.hit.includes(e.id)&&dist(e,q)<=g.radius+RADIUS){q.chain.hit.push(e.id);hits.push({target:e,by:q.by,damage:g.damage,volley:q.chain.volley});}
  for(const w of s.safes)if(!q.chain.hit.includes('safe')&&w.team!==q.team&&circleHitsRect(q.x,q.y,g.radius,w)){q.chain.hit.push('safe');chip(s,w,s.players.find(p=>p.id===q.by),g.damage,0,q.chain.volley);}
  q.done=1;emit(s,'boom',{x:q.x,y:q.y,r:g.radius});ignite(s,q.by,q.x,q.y,g.link,q.chain,4);
 }
 s.piles=s.piles.filter(q=>!q.done&&s.tick<q.until);
}
/** 松本の声が p に届いた時。味方は回復、敵はダメージ。まだ当たっていない反対側の人へ跳ね返る。 */
function echo(s,b,p,hits,stone){
 const by=s.players.find(q=>q.id===b.by);b.seen.push(p.id);
 if(p.team!==b.team)hits.push({target:p,by:b.by,damage:b.damage,volley:b.volley});
 else{const n=Math.min(CHARS[p.char].hp-p.hp,b.mend);if(n>0){p.hp+=n;by.stats.heal+=n;credit(s,by,b.volley);emit(s,'heal',{id:p.id,x:p.x,y:p.y,n:Math.round(n)});}}
 if(b.bounce--<=0)return false;
 const to=s.players.filter(q=>q.alive&&q.team!==p.team&&!b.seen.includes(q.id)&&!isAway(s,q)&&!(q.team!==b.team&&isHidden(s,q))&&dist(p,q)<=b.leap&&lineClear(p,q,stone)).sort((x,y)=>dist(p,x)-dist(p,y))[0];
 if(!to)return false;const v=hypot(b.vx,b.vy),d=dist(p,to)||1;Object.assign(b,{to:to.id,x:p.x,y:p.y,left:d,vx:(to.x-p.x)/d*v,vy:(to.y-p.y)/d*v});return true;
}
function stepShots(s,walls,hits){
 const stone=stoneOf(s),map=MAPS[s.mapId];
 s.shots=s.shots.filter(b=>{
  if(b.turn){const w=b.turn*DT,x=b.vx,y=b.vy;b.vx=x*cos(w)-y*sin(w);b.vy=x*sin(w)+y*cos(w);}
  const len=Math.min(b.left,hypot(b.vx,b.vy)*DT),v=hypot(b.vx,b.vy),nx=b.x+b.vx/v*len,ny=b.y+b.vy/v*len;
  let t=Infinity,who=null,wood=null;const by=()=>s.players.find(q=>q.id===b.by);
  // 太い音波でも壁に対しては細い弾として扱い、通路を抜けられるようにする。
  const pad=Math.min(b.r,.14);
  for(const r of stone){const q=segRect(b.x,b.y,nx,ny,r,pad);t=Math.min(t,q);}
  // 石原の最大段階の1発は、壊せる壁と敵の囲いを割って進む。金庫、味方の囲い、壊れない壁では止まる。
  const thru=r=>b.smash&&!r.safe&&r.team!==b.team;
  for(const r of breakables(s))if(!thru(r)){const q=segRect(b.x,b.y,nx,ny,r,pad);if(q<t){t=q;wood=r;}}
  if(b.smash)for(const r of standing(s))if(thru(r)&&segRect(b.x,b.y,nx,ny,r,pad)<=Math.min(t,1))chip(s,r,by(),0,1);
  if(b.to){const p=s.players.find(q=>q.id===b.to);if(!p.alive||isAway(s,p))return false;const d=dist(b,p)||1,m=v*DT;if(d<=m+RADIUS)return echo(s,b,p,hits,stone);b.vx=(p.x-b.x)/d*v;b.vy=(p.y-b.y)/d*v;b.x+=b.vx*DT;b.y+=b.vy*DT;b.left=d-m;return true;}
  // 山のある所を通った札束は、そこで破裂する。撃った直後の足元の山だけは越える。
  if(b.blast)for(const q of s.piles)if(q.by===b.by&&!q.chain&&b.range-b.left>.9){const k=segCircle(b.x,b.y,nx,ny,q.x,q.y,.5);if(k<t){t=k;wood=null;}}
  if(b.pierce){for(const p of s.players)if(p.alive&&p.team!==b.team&&!b.pierce.includes(p.id)&&!isAway(s,p)){
   const q=segCircle(b.x,b.y,nx,ny,p.x,p.y,RADIUS+b.r);if(q>Math.min(t,1))continue;
   // 距離は撃った場所から当たった相手まで。撃った後に自分が動いても変わらない。
   b.pierce.push(p.id);hits.push({target:p,by:b.by,damage:b.damage,volley:b.volley});}}
  else for(const p of s.players)if(p.alive&&(p.team!==b.team||b.mend&&p.id!==b.by)&&!isAway(s,p)){const q=segCircle(b.x,b.y,nx,ny,p.x,p.y,RADIUS+b.r);if(q<t){t=q;who=p;wood=null;}}
  if(t<=1){
   if(b.blast){if(wood&&!who&&wood.team!==b.team)chip(s,wood,by(),b.damage,0,b.volley);const k=Math.max(0,t-.02);pop(s,b,b.x+(nx-b.x)*k,b.y+(ny-b.y)*k,hits);}
   else if(who&&b.mend)return echo(s,b,who,hits,stone);
   else if(who)hits.push({target:who,by:b.by,damage:b.damage,volley:b.volley,kind:b.kind});
   else if(wood&&wood.team!==b.team)chip(s,wood,by(),b.damage,0,b.volley);
   if(b.plate)dish(s,b,b.x+(nx-b.x)*Math.max(0,t-.15),b.y+(ny-b.y)*Math.max(0,t-.15));
   return false;
  }
  b.x=nx;b.y=ny;b.left-=len;const fly=b.left>EPS&&nx>0&&ny>0&&nx<map.w&&ny<map.h;if(!fly&&b.blast)pop(s,b,nx,ny,hits);if(!fly&&b.plate)dish(s,b,nx,ny);return fly;
 });
}
/** 藤村の皿。届いた所に残り、呼ばれると壁を越えて持ち主へ帰る。 */
function dish(s,b,x,y){s.plates.push({id:s.nextId++,by:b.by,team:b.team,x,y,until:s.tick+ticks(b.plate),back:null});}
function stepPlates(s,hits){
 s.plates=s.plates.filter(q=>{
  const p=s.players.find(x=>x.id===q.by);if(!p.alive||s.tick>=q.until)return false;if(!q.back)return true;
  const g=CHARS.fujimura.gadget,d=dist(q,p),len=Math.min(d,g.speed*DT),nx=d?q.x+(p.x-q.x)/d*len:q.x,ny=d?q.y+(p.y-q.y)/d*len:q.y;
  for(const e of s.players)if(e.alive&&e.team!==q.team&&!q.hit.includes(e.id)&&!isAway(s,e)&&segCircle(q.x,q.y,nx,ny,e.x,e.y,RADIUS+g.radius)<=1){q.hit.push(e.id);q.back.n[e.id]??=0;hits.push({target:e,by:q.by,damage:g.damage,volley:q.back.volley,plate:q.back.n});}
  for(const w of s.safes)if(w.team!==q.team&&!q.hit.includes('safe')&&segRect(q.x,q.y,nx,ny,w,.1)<=1){q.hit.push('safe');chip(s,w,p,g.damage,0,q.back.volley);}
  q.x=nx;q.y=ny;return d-len>.05;
 });
}
/** 名古屋のお湯を足元にためる。 */
function puddle(s,p,at){const a=CHARS[p.char].attack;if(a.linger)s.zones.push({id:s.nextId++,by:p.id,damage:a.burn,every:ticks(a.every),next:s.tick+ticks(a.every),x:at.x,y:at.y,r:at.r??a.radius,team:p.team,until:s.tick+ticks(a.linger)});}
function stepHazards(s,hits){
 const map=MAPS[s.mapId];
 // たまったお湯。入っている敵だけを一定間隔で傷つけ、必殺ゲージは増えない。
 for(const p of s.players){const b=p.alive&&CHARS[p.char].trait.bath;if(b&&s.zones.some(z=>z.team!==p.team&&dist(p,z)<=z.r))p.warmUntil=s.tick+ticks(b.last);}
 for(const z of s.zones)if(s.tick>=z.next){z.next+=z.every;for(const p of s.players)if(p.alive&&p.team!==z.team&&!CHARS[p.char].trait.bath&&dist(p,z)<=z.r)hits.push({target:p,by:z.by,damage:z.damage});}
 s.hazards=s.hazards.filter(h=>{
  if(s.tick<h.at)return true;
  const foes=s.players.filter(p=>p.alive&&p.team!==h.team),by=s.players.find(p=>p.id===h.by);
  if(h.type==='lob'){
   for(const p of foes)if(dist(p,h)<=h.r+EPS)hits.push({target:p,by:h.by,damage:h.damage*(by.char==='nagoya'&&CHARS[p.char].trait.bath?CHARS[p.char].trait.bath.hit:1),volley:h.volley,...(by.char==='nagoya'&&!CHARS[p.char].trait.bath&&s.zones.some(z=>z.by===h.by&&dist(p,z)<=z.r)&&{stun:CHARS.nagoya.trait})});
   if(h.smash){ignite(s,h.by,h.x,h.y,h.r+.3);mow(s,b=>circleHitsRect(h.x,h.y,h.r,b));}
   for(const w of h.smash?breakables(s):s.safes)if(w.team!==h.team&&circleHitsRect(h.x,h.y,h.r,w))chip(s,w,by,h.damage,1,h.volley);
   puddle(s,s.players.find(p=>p.id===h.by),h);emit(s,'boom',{x:h.x,y:h.y,r:h.r});return false;
  }
  if(h.type==='triangle'){
   const v=triangle(h.x,h.y,h.r),edge=CHARS.chiba.super.edge+RADIUS;
   for(const p of foes)if(v.some((a,i)=>distToSegment(p,a,v[(i+1)%3])<=edge))hits.push({target:p,by:h.by,damage:h.damage});
   for(const w of s.safes)if(circleHitsRect(h.x,h.y,h.r,w))chip(s,w,by,h.damage);
   raze(s,by,b=>{const c={x:b.x+b.w/2,y:b.y+b.h/2},side=v.map((a,i)=>{const e=v[(i+1)%3];return (e.x-a.x)*(c.y-a.y)-(e.y-a.y)*(c.x-a.x)>0;});return side[0]===side[1]&&side[1]===side[2]||v.some((a,i)=>distToSegment(c,a,v[(i+1)%3])<=.6);});
   emit(s,'tri',{x:h.x,y:h.y,r:h.r});return false;
  }
  if(h.type==='rail'){
   // 賭けの一発。壁を無視して線の上を全部貫く。撃つ前に倒されたら不発。
   if(!by.alive)return false;const X=h.x+h.dx*h.left,Y=h.y+h.dy*h.left,hit=foes.filter(p=>!isAway(s,p)&&segCircle(h.x,h.y,X,Y,p.x,p.y,h.r+RADIUS)<=1);
   for(const p of hit)hits.push({target:p,by:h.by,damage:h.damage});if(hit.length)by.ammo=Math.min(AMMO,by.ammo+CHARS[by.char].super.refund);
   for(const w of breakables(s))if(w.team!==h.team&&segRect(h.x,h.y,X,Y,w,h.r)<=1)chip(s,w,by,h.damage,1);
   mow(s,b=>segRect(h.x,h.y,X,Y,b,h.r)<=1);
   emit(s,'rail',{x:h.x,y:h.y,dx:r3(h.dx),dy:r3(h.dy),l:h.left,id:h.by,n:hit.length});return false;
  }
  const u=CHARS.ishihara.super,len=Math.min(h.left,u.speed*DT),nx=h.x+h.dx*len,ny=h.y+h.dy*len;
  for(const w of breakables(s))if(w.team!==h.team&&circleHitsRect(nx,ny,h.r,w)){chip(s,w,by,h.damage,1);if(w.safe)return false;}
  mow(s,b=>circleHitsRect(nx,ny,h.r,b));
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
const finish=(s,winner,reason)=>{s.phase='end';s.winner=winner;s.reason=reason;emit(s,'end',{winner});};
function judge(s){
 if(s.drill)return;if(s.mode==='ball')return judgeBall(s);
 // 表示する%と勝敗が食い違わないよう、残りは%で比べる。
 s.score=s.safes.map(w=>Math.ceil(w.hp/w.max*100));const [a,b]=s.score,broken=!a||!b;if(!broken&&s.tick-s.stopped<matchTicks(s))return;
 finish(s,a===b?null:a>b?0:1,a===b?'draw':broken?'target':'time');
}
function kickoff(s,wait,raw=false){
 const map=MAPS[s.mapId],n=[0,0];if(!raw)s.hold=s.tick+ticks(wait);s.kickoffAt=null;s.shots=[];s.hazards=[];s.walls=[];s.zones=[];s.plates=[];s.piles=[];
 for(const p of s.players){
  Object.assign(p,{x:map.spawn[p.team].x+[0,-2,2][n[p.team]++],y:map.spawn[p.team].y,face:p.team?-Math.PI/2:Math.PI/2,hp:CHARS[p.char].hp,ammo:AMMO,cool:0,alive:true,respawnAt:0,invulnUntil:0,revealUntil:0,combatAt:-999,burst:null,dash:null,push:null,want:null,...FRESH()});
 }
 s.ball={...map.ball,vx:0,vy:0,slow:0,owner:null,last:null,team:null,prev:null,barred:null,until:0};emit(s,'kickoff');
}
function kick(s,p,input,mode,power,walls){
 const t=CHARS[p.char].trait,base=power?BALL.power:BALL.kick,k=t.kick?{distance:base.distance*t.kick,speed:base.speed*Math.sqrt(t.kick)}:base,b=s.ball,goal=MAPS[s.mapId].goals[1-p.team];let aim=aimOf(s,p,mode===1?input:{ax:cos(p.face),ay:sin(p.face)},1,k.distance,walls,false);
 // 短く押したとき：ゴールへ届く射線があればゴールへ、なければ向いている方向へ。
 if(mode===2){const g={x:clamp(p.x,goal.x+.5,goal.x+goal.w-.5),y:goal.line};if(!lineClear(p,g,walls,BALL.radius))g.x=goal.x+goal.w/2;if(dist(p,g)<k.distance-.5&&lineClear(p,g,walls,BALL.radius)){const d=dist(p,g)||1;aim={x:(g.x-p.x)/d,y:(g.y-p.y)/d,ang:atan2(g.y-p.y,g.x-p.x)};}}
 if(power)p.charge=0;else{p.ammo-=1;p.cool=ticks(COMBAT.interval);}
 p.face=aim.ang;acted(s,p);Object.assign(b,{x:p.x,y:p.y,vx:aim.x*k.speed,vy:aim.y*k.speed,slow:k.speed*k.speed/2/k.distance,owner:null,barred:p.id,until:s.tick+ticks(BALL.regrab)});
 emit(s,'kick',{id:p.id,x:p.x,y:p.y,power});
}
function loose(s,p){const a=random(s)*Math.PI*2;Object.assign(s.ball,{x:p.x,y:p.y,vx:cos(a)*2,vy:sin(a)*2,slow:4,owner:null,barred:p.id,until:s.tick+ticks(BALL.regrab)});emit(s,'loose',{x:p.x,y:p.y});}
const inGoal=(g,o)=>o.x>g.x&&o.x<g.x+g.w&&(g.y?o.y>=g.line:o.y<=g.line);
function stepBall(s){
 const b=s.ball,map=MAPS[s.mapId],owner=s.players.find(p=>p.id===b.owner);
 if(owner){b.x=owner.x;b.y=owner.y;b.vx=b.vy=0;}
 else{
  const walls=wallsOf(s),v=hypot(b.vx,b.vy);
  if(v>EPS){
   const n=Math.ceil(v*DT/.15);
   for(let i=0;i<n;i++){
    const x=b.x+b.vx*DT/n,y=b.y+b.vy*DT/n,own=b.team!==null&&map.goals[b.team];
    // 自分で蹴った球は自陣のゴール線で跳ね返る（自殺点なし）。
    if(own&&inGoal(own,{x,y})&&!inGoal(own,b)){b.vy=-b.vy*BALL.bounce;continue;}
    const q=resolveCircle({x,y},BALL.radius,walls,map),nx=q.x-x,ny=q.y-y,d=hypot(nx,ny);b.x=q.x;b.y=q.y;
    if(d>1e-6){const dot=(b.vx*nx+b.vy*ny)/d;if(dot<0){b.vx-=(1+BALL.bounce)*dot*nx/d;b.vy-=(1+BALL.bounce)*dot*ny/d;emit(s,'bounce',{x:b.x,y:b.y});}}
    if(inGoal(map.goals[0],b)||inGoal(map.goals[1],b))break;
   }
   const now=hypot(b.vx,b.vy),next=Math.max(0,now-b.slow*DT);if(now>EPS){b.vx*=next/now;b.vy*=next/now;}
  }
 }
 let team=owner?owner.team:b.team;
 const scored=[0,1].find(t=>t!==team&&team!==null&&inGoal(map.goals[t],b));
 if(scored!==undefined){goal(s,team);return;}
 if(owner)return;
 const near=s.players.filter(p=>p.alive&&!isAway(s,p)&&!(p.id===b.barred&&s.tick<b.until)&&dist(p,b)<=BALL.pick).sort((x,y)=>dist(x,b)-dist(y,b));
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
 s.phase='overtime';s.overtimeAt=played;for(const w of s.wood)w.hp=0;s.cut=turf(MAPS[s.mapId]).map((_,i)=>i);s.log.push({t:played,type:'overtime'});emit(s,'overtime');kickoff(s,BALL.pause);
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
  if(p.level&&s.tick>=p.levelUntil){p.level--;p.levelUntil=s.tick+ticks(c.trait.last);}if(p.dash||p.push||hypot(i.mx,i.my)>.15)p.movedAt=s.tick;p.spd=pace(s,p);const free=!p.dash&&!p.push;moveStep(p,i,walls,map);
  if(free&&hypot(i.mx,i.my)>.1&&s.tick-p.combatAt>ticks(.4))p.face=atan2(i.my,i.mx);
  stepMoves(s,p);
  if(p.home&&s.tick>=p.home.at)comeHome(s,p,walls);
  if(p.cool>0)p.cool--;
  if(p.ammo<AMMO)p.ammo=Math.min(AMMO,p.ammo+DT/armOf(p.char,p.alt).reload);
  if(isAway(s,p)){p.want=null;if(s.tick===p.awayUntil-1){p.ammo=Math.min(AMMO,p.ammo+c.gadget.ammo);emit(s,'back',{id:p.id,x:p.x,y:p.y});}continue;}
  if(s.tick<p.stunUntil){p.want=null;continue;}
  const holder=s.ball?.owner===p.id;
  if(holder){if(i.sup&&p.charge>=c.charge)kick(s,p,i,i.sup,true,walls);}
  else if(i.sup)useSuper(s,p,i,i.sup,walls);
  if(i.gad&&!holder)useGadget(s,p);
  // 押した瞬間に撃てなくても0.2秒は覚えておき、入力の取りこぼし感を防ぐ。
  if(i.fire)p.want={input:i,until:s.tick+6};
  if(p.want&&s.tick>p.want.until)p.want=null;
  if(p.want&&!p.burst&&p.cool<=0&&p.ammo>=1-1e-6){if(s.ball?.owner===p.id)kick(s,p,p.want.input,p.want.input.fire,false,walls);else fire(s,p,p.want.input,p.want.input.fire,walls);p.want=null;}
  else if(i.fire&&p.ammo<1&&p.cool<=0&&!p.burst)emit(s,'empty',{id:p.id});
  if(p.burst&&s.tick>=p.burst.next){acted(s,p);volleyShot(s,p,p.burst.ang,p.burst.volley,walls);p.burst.next+=ticks(c.attack.gap);if(--p.burst.left<=0)p.burst=null;}
  if(s.tick-p.combatAt>=ticks(COMBAT.regenDelay)&&p.hp<c.hp){const h=Math.min(c.hp-p.hp,c.hp*COMBAT.regenRate*DT);p.hp+=h;p.stats.heal+=h;}
 }
 hits.push(...s.melee);stepShots(s,walls,hits);stepPlates(s,hits);stepHazards(s,hits);stepPiles(s,hits);applyDamage(s,hits);
 if(s.ball)stepBall(s);judge(s);return s;
}
const r2=v=>Math.round(v*100)/100,r3=v=>Math.round(v*1000)/1000;
/** 1チームに見せてよい情報だけの写し。隠れた敵の座標・HP・残弾は含めない。 */
export function viewFor(s,team,me=null){
 return {k:s.tick,h:s.hold,st:s.stopped,...(s.ball&&{ball:{x:r2(s.ball.x),y:r2(s.ball.y),vx:r2(s.ball.vx),vy:r2(s.ball.vy),o:s.ball.owner,team:s.ball.team}}),ph:s.phase,sc:s.score,w:s.winner,ot:s.overtimeAt,safes:s.safes.map(w=>w.hp),wood:s.wood.map(w=>Math.max(0,w.hp)),...(s.cut.length&&{cut:packCut(s.cut,turf(MAPS[s.mapId]).length)}),walls:s.walls.map(w=>({id:w.id,x:w.x,y:w.y,w:w.w,h:w.h,hp:w.hp,t:w.team,u:w.until})),zones:s.zones.map(z=>({id:z.id,x:r2(z.x),y:r2(z.y),r:r2(z.r),t:z.team,u:z.until})),
  players:s.players.map(p=>{
   const base={id:p.id,alive:p.alive};if(!p.alive)return {...base,back:p.respawnAt};
   if(p.team!==team&&isHidden(s,p))return {...base,hidden:true};
   const q={...base,x:r3(p.x),y:r3(p.y),f:r2(p.face),hp:Math.ceil(p.hp),inv:s.tick<p.invulnUntil?1:0,dash:p.dash?1:0,fx:(s.tick<p.diamondUntil?1:0)|(p.spd<CHARS[p.char].speed?2:0)|(p.spd>CHARS[p.char].speed?4:0)|(isAway(s,p)?16:0)|(p.home?32:0)|(s.tick<p.rootUntil?64:0)|(s.tick<p.stunUntil?128:0)|(s.tick<p.guardUntil?256:0)|(s.tick<p.cloakUntil?512:0)|(p.dive?2048:0)|(s.tick<p.mealUntil?4096:0)|(p.alt?8192:0)};
   if(p.mark&&s.tick<p.mark.until)q.mk=p.mark.n;if(p.grit)q.gr=Math.round(p.grit);
   if(p.team===team)q.sup=p.charge;
   if(p.team===team&&isHidden(s,p))q.bush=1;
   if(p.id===me)Object.assign(q,{x:p.x,y:p.y,ammo:r2(p.ammo),cool:p.cool,mv:{dash:p.dash,push:p.push,spd:p.spd},g:p.gadgetAt,lv:p.level,tl:p.tile,sc:CHARS[p.char].attack.type==='snipe'&&steady(s,p)?1:0,rt:p.home,ro:p.rollAt});
   return q;
  }),
  piles:s.piles.map(q=>({id:q.id,t:q.team,by:q.by,x:r2(q.x),y:r2(q.y),u:q.until})),
  plates:s.plates.map(q=>({id:q.id,t:q.team,by:q.by,x:r2(q.x),y:r2(q.y),b:q.back?1:0,u:q.until})),
  shots:s.shots.map(b=>({id:b.id,t:b.team,by:b.by,x:r2(b.x),y:r2(b.y),vx:r2(b.vx),vy:r2(b.vy),l:r2(b.left),...(b.kind!==undefined&&{k:b.kind}),...(b.smash&&{z:1})})),
  haz:s.hazards.map(h=>({id:h.id,type:h.type,t:h.team,by:h.by,x:r2(h.x),y:r2(h.y),fx:r2(h.fx??h.x),fy:r2(h.fy??h.y),dx:r3(h.dx??0),dy:r3(h.dy??0),r:h.r,l:r2(h.left??0),s:h.start,at:h.at}))};
}
/** イベントも視点ごとに絞る。草むらに入った敵の動きを漏らさない。 */
export function eventsFor(s,team){
 return s.events.filter(e=>{const p=s.players.find(q=>q.id===e.id);
  if(!p||p.team===team)return true;
  if(['dash','gadget'].includes(e.type))return !isHidden(s,p);
  return !['empty','deny','rise'].includes(e.type)&&e.type!=='charged';});
}
export function resultOf(s){
 const names=Object.fromEntries(s.players.map(p=>[p.id,p.name])),end=matchTicks(s);
 const left=t=>t<=end?Math.max(0,(end-t)/TICK):Math.max(0,(s.overtimeAt+ticks(BALL.overtime)-t)/TICK);
 const clock=n=>`${Math.floor(Math.ceil(n)/60)}:${String(Math.ceil(n)%60).padStart(2,'0')}`;
 const at=t=>(t>end?'延長 ':'')+'残り'+clock(left(t)),moments=[];
 for(const e of s.log.filter(e=>e.type==='safe'||e.type==='open'))moments.push({t:e.t,text:`${at(e.t)}　${names[e.id]}が${TEAMS[e.team].name}の金庫を${e.type==='open'?'破った！':`残り${e.left}%まで削った`}`});
 for(const g of s.log.filter(e=>e.type==='goal'))moments.push({t:g.t,text:`${at(g.t)}　${names[g.id]}がゴール${g.help===null?'':`（${names[g.help]}のパス）`}　${g.score[0]}対${g.score[1]}`});
 moments.sort((a,b)=>a.t-b.t);
 const top=k=>{const m=Math.max(...s.players.map(p=>p.stats[k]));return m>0?s.players.filter(p=>p.stats[k]===m).map(p=>p.id):[];};
 return {matchId:s.id,rule:s.v,mode:s.mode,size:s.size,seed:s.seed,ticks:s.tick,reason:s.reason,winner:s.winner,score:s.score,moments:moments.map(m=>m.text),
  topSafe:top('safe'),topGoal:top('goal'),topSteal:top('steal'),
  players:s.players.map(p=>({id:p.id,name:p.name,team:p.team,char:p.char,cpu:p.cpu,...p.stats,damage:Math.round(p.stats.damage),heal:Math.round(p.stats.heal)}))};
}
