// CPU。viewFor が返す「そのチームに見えている情報」だけを使い、人間と同じ入力を返す。
import {armOf,CHARS,MAPS,DT,ticks,WINDOW,BELL,SLIP,BALL} from './config.js';
import {dist,lineClear,random,circleHitsRect} from './geometry.js';
import {openWindows,matchTicks,solidOf,NO_INPUT} from './sim.js';

export const LEVELS={easy:{react:.45,error:.22,rate:.45},normal:{react:.25,error:.1,rate:.8},hard:{react:.18,error:.045,rate:1}};
// 予告攻撃は一定割合で見落とす。同じ攻撃に対する判断は途中で変えない。
const notices=(cpu,h)=>{let n=Math.imul(h.id^cpu.salt,2654435761);n^=n>>>15;return (n>>>0)%100<cpu.rate*(h.type==='lob'?35:55);};
// 強さは名前のほか、0（やさしい）から1（強い）の数でも渡せる。
const tune=v=>typeof v==='number'?Object.fromEntries(Object.keys(LEVELS.easy).map(k=>[k,LEVELS.easy[k]+(LEVELS.hard[k]-LEVELS.easy[k])*Math.min(1,Math.max(0,v))])):LEVELS[v]??LEVELS.normal;
export const createCpu=(seed,level='normal')=>({rng:seed|0,salt:seed|0,...tune(level),seen:{},memory:[],strafe:1,strafeAt:0,wander:null,wanderAt:0});

const fields=new Map(),grids=new Map();
// 目的地からの歩数表。壁の並びが同じ間は使い回す。
function field(map,rects,key,tx,ty){
 const id=`${map.id}|${key}|${tx}|${ty}`;let f=fields.get(id);if(f)return f;
 const g=`${map.id}|${key}`;let grid=grids.get(g);
 if(!grid){grid=Uint8Array.from({length:map.w*map.h},(_,i)=>+rects.some(r=>circleHitsRect(i%map.w+.5,Math.floor(i/map.w)+.5,.35,r)));if(grids.size>300)grids.clear();grids.set(g,grid);}
 const solid=(x,y)=>x<0||y<0||x>=map.w||y>=map.h||grid[y*map.w+x]===1;
 f=new Float32Array(map.w*map.h).fill(Infinity);f[ty*map.w+tx]=0;const q=[[tx,ty]];
 // 距離は1と√2の2種だけなので、改善した升を入れ直す単純な探索で足りる。
 for(let i=0;i<q.length;i++){const [x,y]=q[i],d=f[y*map.w+x];
  for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++){
   if(!dx&&!dy||solid(x+dx,y+dy)||dx&&dy&&(solid(x+dx,y)||solid(x,y+dy)))continue;
   const n=d+(dx&&dy?1.4142:1),k=(y+dy)*map.w+x+dx;if(n<f[k]-1e-4){f[k]=n;q.push([x+dx,y+dy]);}
  }}
 if(fields.size>2000)fields.clear();fields.set(id,f);return f;
}
const cell=(v,max)=>Math.min(max-1,Math.max(0,Math.floor(v)));
function steer(map,rects,key,from,to){
 const d=dist(from,to);if(d<.12)return {x:0,y:0,d};
 if(lineClear(from,to,rects,.36))return {x:(to.x-from.x)/d,y:(to.y-from.y)/d,d};
 const f=field(map,rects,key,cell(to.x,map.w),cell(to.y,map.h)),cx=cell(from.x,map.w),cy=cell(from.y,map.h);
 let best=null,score=f[cy*map.w+cx];
 for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++){
  if(!dx&&!dy)continue;const x=cx+dx,y=cy+dy;if(x<0||y<0||x>=map.w||y>=map.h)continue;
  if(dx&&dy&&(f[cy*map.w+x]===Infinity||f[y*map.w+cx]===Infinity))continue;
  const n=f[y*map.w+x]+(dx&&dy?.0002:0);if(n<score){score=n;best={x:x+.5,y:y+.5};}
 }
 const goal=best??to,m=Math.hypot(goal.x-from.x,goal.y-from.y)||1;
 return {x:(goal.x-from.x)/m,y:(goal.y-from.y)/m,d:Number.isFinite(score)?score:d};
}
/** 作戦。x: -1左 0中央 1右（攻める向きから見て）、y: -1守り 0中盤 1前。job: 役目、gap: 間合い。 */
export const JOBS={ball:{name:'ボールを追う',text:'だれよりも先にボールへ行く'},hunt:{name:'敵をたおす',text:'近くの敵をねらい、道をあける'},aid:{name:'味方につく',text:'ボールを持つ味方か、弱った味方のそばにいる'}};
export const GAPS={near:{name:'つめる',k:.5},mid:{name:'ふつう',k:1},far:{name:'はなれる',k:1.45}};
const DEPTH=[6,11,16.5],FOLLOW=[.32,.4,.45],EAGER={ball:.65,hunt:1.5,aid:1.15};
/** 作戦があるCPUの、ボールを持っていない時の動き。持ち場はボールに合わせて前後する。 */
function planOrder(cpu,{b,map,me,foes,mates,char,home,dir}){
 const order=cpu.order,deep=b.y*dir+(dir>0?0:map.h),mid=map.h/2,land={x:b.x+b.vx*.4,y:b.y+b.vy*.4};
 const post={x:map.w/2+order.x*dir*6+(b.x-map.w/2)*.2,y:home.line+dir*Math.max(3,DEPTH[order.y+1]+(deep-mid)*FOLLOW[order.y+1])};post.y=Math.min(map.h-3,Math.max(3,post.y));
 // 守りは敵陣のボールを、前は自陣のボールを追いにくい。
 const cost=(p,o)=>dist(p,land)*EAGER[o.job]+(o.y<0?Math.max(0,deep-mid)*.8:o.y>0?Math.max(0,mid-deep)*.4:0);
 const mine=mates.every(m=>cost(m,cpu.orders[m.id])>=cost(me,order)-.01),near=foes[0],fight=!!near&&near.d<char.range*(order.y<0?.8:1),owner=mates.find(m=>m.id===b.o);
 if(!owner&&mine)return b.o===null?{to:land,fight:false}:{to:{x:b.x,y:b.y},fight:true};
 // 守りは、攻めてくる敵のボール持ちとゴールの間に入る。
 if(order.y<0&&b.o!==null&&!owner&&deep<mid+2)return {to:{x:b.x+(home.x+home.w/2-b.x)*.3,y:b.y+(home.line-b.y)*.3},fight:true};
 const prey=order.job==='hunt'?foes.find(f=>f.d<(order.y<0?6:7.5)):null;if(prey)return {to:prey,fight:true};
 if(order.job==='aid'){
  const weak=mates.filter(m=>m.hp<CHARS[cpu.chars[m.id]].hp*.6).sort((p,q)=>p.hp-q.hp)[0],pal=owner??weak;
  if(pal&&(order.y>=0||dist(pal,home)<14))return {to:{x:Math.min(map.w-2,Math.max(2,pal.x+(me.x<pal.x?-2:2))),y:Math.min(map.h-3,Math.max(3,pal.y-dir*1.2))},fight};
 }
 if(owner&&order.y>=0)post.y=Math.min(map.h-3,Math.max(3,Math.max(post.y*dir,(owner.y+dir*(order.y?5:1))*dir)*dir));
 return {to:post,fight};
}
/** サッカーの役割分担。持っていれば運ぶ・撃つ・渡す、いなければ追う・守る・開いた場所へ走る。 */
function planBall(cpu,{view,map,me,team,foes,mates,char,rects,now}){
 const b=view.ball,goal=map.goals[1-team],home=map.goals[team],dir=team?-1:1,mouth=g=>({x:g.x+g.w/2,y:g.y?g.y-.6:.6});
 if(b.o===me.id){
  const act={},threat=foes[0],spots=[.2,.5,.8].map(k=>({x:goal.x+goal.w*k,y:goal.line})).filter(p=>lineClear(me,p,rects,BALL.radius+.05))
   .map(p=>({p,d:dist(me,p),block:foes.filter(f=>{const d=dist(me,p),t=((f.x-me.x)*(p.x-me.x)+(f.y-me.y)*(p.y-me.y))/d;return t>0&&t<d&&Math.abs((f.x-me.x)*(p.y-me.y)-(f.y-me.y)*(p.x-me.x))/d<1;}).length})).sort((x,y)=>x.block-y.block||x.d-y.d);
  const shoot=(p,key)=>{const e=(random(cpu)-.5)*cpu.error*dist(me,p);act[key]=1;act.ax=p.x-me.x+e;act.ay=p.y-me.y+e;};
  if(spots[0]&&random(cpu)<cpu.rate*.2){if(me.ammo>=1&&spots[0].d<BALL.kick.distance-1&&(!spots[0].block||spots[0].d<2.5))shoot(spots[0].p,'fire');else if(me.sup>=char.charge&&spots[0].d<BALL.power.distance-1&&!spots[0].block)shoot(spots[0].p,'sup');}
  if(!act.fire&&!act.sup&&me.ammo>=1&&threat&&threat.d<3.5&&me.hp<char.hp*.6&&random(cpu)<cpu.rate*.15){
   const mate=mates.filter(m=>dist(m,me)<7&&dist(m,me)>2&&(m.y-me.y)*dir>-2&&lineClear(me,m,rects,BALL.radius)).sort((p,q)=>(q.y-p.y)*dir)[0];if(mate)shoot(mate,'fire');}
  return {own:true,act,to:mouth(goal),fight:false};
 }
 if(cpu.order)return planOrder(cpu,{b,map,me,foes,mates,char,home,dir});
 const side=[...mates,me].sort((p,q)=>p.id-q.id).findIndex(p=>p.id===me.id)%2?1:-1;
 const mateHas=mates.some(m=>m.id===b.o),land={x:b.x+b.vx*.4,y:b.y+b.vy*.4};
 const closest=mates.every(m=>dist(m,land)>=dist(me,land)-.01),last=mates.length>0&&mates.every(m=>(m.y-me.y)*dir>=-.01);
 if(mateHas)return {to:{x:Math.min(map.w-2,Math.max(2,b.x+side*4)),y:Math.min(map.h-3,Math.max(3,b.y+dir*2.5))},fight:!!foes[0]&&foes[0].d<char.range};
 if(b.o===null&&closest)return {to:land,fight:false};
 if(b.o!==null&&closest)return {to:{x:b.x,y:b.y},fight:true};
 if(last)return {to:{x:home.x+home.w/2+(b.x-map.w/2)*.35,y:home.line+dir*3.2},fight:!!foes[0]&&foes[0].d<char.range*.8};
 return {to:{x:Math.min(map.w-2,Math.max(2,b.x+side*2.5)),y:b.y-dir*2},fight:!!foes[0]&&foes[0].d<char.range};
}
/** meta: {size,bellOn,first,players:[{id,team,char}]}、view: viewFor(state,team,me) */
export function think(cpu,meta,view,meId){
 const me=view.players.find(p=>p.id===meId);if(!me?.alive||view.ph==='end'||view.k<view.h)return NO_INPUT;
 const map=MAPS[meta.mapId],soccer=!!view.ball,info=Object.fromEntries(meta.players.map(p=>[p.id,p])),team=info[meId].team,me0=view.players.find(p=>p.id===meId),char=armOf(info[meId].char,me0?.fx&8192);
 const wood=map.wood.filter((_,i)=>view.wood[i]>0),cleared=soccer&&view.ph==='overtime',rects=[...solidOf(meta.mapId,cleared),...wood,...view.walls],key=view.wood.map(h=>h>0?1:0).join('')+cleared+view.walls.map(w=>w.id).join();
 const now=view.k,go=to=>steer(map,rects,key,me,to);
 // 反応の遅れ：見えた敵の位置を遅らせて参照し、見え始めた直後は撃たない。
 const visible=view.players.filter(p=>info[p.id].team!==team&&p.alive&&!p.hidden);
 for(const id of Object.keys(cpu.seen))if(!visible.some(p=>String(p.id)===id))delete cpu.seen[id];
 for(const p of visible)cpu.seen[p.id]??=now;
 cpu.memory.push({t:now,at:Object.fromEntries(visible.map(p=>[p.id,{x:p.x,y:p.y}]))});
 const lag=ticks(cpu.react);while(cpu.memory.length>1&&cpu.memory[1].t<=now-lag)cpu.memory.shift();
 const old=cpu.memory[0],foes=visible.map(p=>{const o=old.at[p.id]??p,dt=Math.max(1,now-old.t)*DT;
  return {...p,vx:(p.x-o.x)/dt,vy:(p.y-o.y)/dt,ox:o.x,oy:o.y,d:dist(me,p),ready:now-cpu.seen[p.id]>=lag};}).sort((a,b)=>a.d-b.d);
 const out={...NO_INPUT};
 // 窓口：着くころに開いている所を選ぶ。
 const clock={phase:view.ph,bellUntil:view.bu,first:meta.first},open=openWindows(clock,now),cycle=ticks(WINDOW.cycle);
 const trips=map.windows.map((w,i)=>{const s=go(w),arrive=now+Math.ceil((s.d/char.speed+WINDOW.hold)/DT),swap=(Math.floor(now/cycle)+1)*cycle;
  const usable=openWindows(clock,arrive)[i],wait=usable?0:Math.max(0,(swap-arrive)*DT);return {w,i,s,cost:s.d/char.speed+(usable?0:wait+2),usable,arrive};}).sort((a,b)=>a.cost-b.cost);
 const trip=trips[0]??{w:null,usable:false,s:{d:0}},left=(matchTicks(meta)-now)*DT,gold=view.ph==='overtime';
 const fieldSlips=view.slips.map(o=>({...o,d:dist(me,o)})).sort((a,b)=>a.d-b.d);
 const threat=foes[0],hurt=me.hp<char.hp*.35;
 const enough=me.n>=SLIP.max||gold||me.n>0&&(!fieldSlips.length||fieldSlips[0].d>4||hurt||left<trip.s.d/char.speed+6||me.n===2&&fieldSlips[0].d>1.5);
 const inWindow=me.n>0&&map.windows.some((w,i)=>open[i]&&dist(me,w)<WINDOW.radius-.1);
 const carrier=foes.filter(f=>f.n>0).sort((a,b)=>b.n-a.n||a.d-b.d)[0];
 // 伝票ごとに一番近い味方が取りに行き、残りは護衛か妨害に回る。
 const mates=view.players.filter(p=>p.alive&&!p.hidden&&info[p.id].team===team&&p.id!==meId);
 const mine=fieldSlips.filter(o=>mates.every(m=>m.n>=SLIP.max||dist(m,o)>=o.d-.01));
 const bell=map.bells[team],canBell=meta.bellOn&&!view.be[team]&&view.ph==='play'&&now>=view.bu;
 const loaded=[me,...mates].reduce((n,p)=>n+(p.n??0),0);
 let target,charge=false;
 const plan=soccer&&planBall(cpu,{view,map,me,team,foes,mates,char,rects,now});
 if(plan){target=plan.to;charge=plan.fight;}
 else if(canBell&&me.n===0&&loaded>=2&&dist(me,bell)<5&&(!threat||threat.d>5)&&trips.every(t=>!t.usable||t.s.d>5))target=bell;
 else if(enough&&me.n)target=trip.w;
 else if(hurt&&threat&&threat.d<6&&!gold)target=map.spawn[team];
 else if(carrier&&(!mine.length||carrier.n>=2||carrier.d>0)&&carrier.d>0&&carrier.d<9){target=carrier;charge=true;}
 else if(mine.length)target=mine[0];
 else if(mates.some(m=>m.n))target=mates.find(m=>m.n);
 else{if(!cpu.wander||now>=cpu.wanderAt){cpu.wanderAt=now+60;cpu.wander={x:map.slip.x+(random(cpu)-.5)*5,y:map.slip.y+(team?1:-1)*(1+random(cpu)*1.5)};}target=cpu.wander;}
 let m=go(target);
 // 目標に近い敵とは適正距離を保って横に動く。入金・ベル中は動かない。
 const near=threat&&threat.d<char.range*.95;
 if(now>=cpu.strafeAt){cpu.strafe=random(cpu)<.5?-1:1;cpu.strafeAt=now+15+Math.floor(random(cpu)*20);}
 if(charge||target===cpu.wander){if(near&&lineClear(me,threat,rects)){const x=(threat.x-me.x)/threat.d,y=(threat.y-me.y)/threat.d,best=Math.min(char.range*.9,(char.trait.type==='distance'?4.6:char.range*.6)*(cpu.order?GAPS[cpu.order.gap].k:1)),keep=threat.d<best?-.5:.35;m={x:x*keep-y*cpu.strafe*.8,y:y*keep+x*cpu.strafe*.8,d:1};}}
 // 投擲役は詰められたら下がりながら投げる。
 if(char.attack.type==='lob'&&threat&&threat.d<4&&!me.n&&view.ball?.o!==me.id){const d=threat.d||1,back=go({x:Math.min(map.w-1,Math.max(1,me.x+(me.x-threat.x)/d*3)),y:Math.min(map.h-1,Math.max(1,me.y+(me.y-threat.y)/d*3))});m={x:back.x,y:back.y,d:1};}
 // 落下・着弾の予告は見えてから避ける。
 for(const h of view.haz)if(h.t!==team&&now-h.s>=lag&&notices(cpu,h)){
  if(h.type==='lob'&&dist(me,h)<h.r+.5){const d=dist(me,h)||1;m={x:(me.x-h.x)/d||1,y:(me.y-h.y)/d,d:1};}
  if(h.type==='triangle'&&dist(me,h)<h.r+.7){const d=dist(me,h)||1,inside=d<h.r*.45;m={x:(inside?h.x-me.x:me.x-h.x)/d,y:(inside?h.y-me.y:me.y-h.y)/d,d:1};}
  if(h.type==='horse'||h.type==='rail'){const along=(me.x-h.x)*h.dx+(me.y-h.y)*h.dy,side=(me.x-h.x)*-h.dy+(me.y-h.y)*h.dx;if(along>-1&&along<h.l+1&&Math.abs(side)<1.4){const k=side<0?-1:1;m={x:-h.dy*k,y:h.dx*k,d:1};}}
 }
 const pool=view.zones.find(z=>z.t!==team&&dist(me,z)<z.r+.2);if(pool&&notices(cpu,pool)){const d=dist(me,pool)||1;m={x:(me.x-pool.x)/d||1,y:(me.y-pool.y)/d,d:1};}
 const centered=inWindow&&map.windows.some(w=>dist(me,w)<WINDOW.radius-.4);
 if(inWindow){if(centered)m={x:0,y:0,d:0};}
 if(target===bell&&dist(me,bell)<BELL.radius-.2){m={x:0,y:0,d:0};out.use=1;}
 // 狙撃役は、射線が通った離れた敵を見つけたら足を止めて構える。
 if(char.attack.type==='snipe'&&me.ammo>=1&&view.ball?.o!==me.id&&!me.n&&foes.some(f=>f.ready&&f.d>3.5&&f.d<char.range*.95&&lineClear(me,f,rects,.1)))m={x:0,y:0,d:0};
 const len=Math.hypot(m.x,m.y);if(len>1){m.x/=len;m.y/=len;}
 out.mx=m.x;out.my=m.y;
 if(plan?.own){Object.assign(out,plan.act);return out;}
 const arc=char.attack.type==='lob',shot=foes.find(f=>f.ready&&f.d<char.range*.95&&(arc||lineClear(me,f,rects,.1)));
 // 入金中は撃つと進捗が消える。邪魔者が円内にいるときだけ撃つ。
 const blocked=inWindow&&foes.some(f=>map.windows.some(w=>dist(f,w)<=WINDOW.radius));
 if(shot&&!out.use&&(!inWindow||blocked)&&!(enough&&me.n&&shot.d>char.range*.7)){
  const travel=arc?char.attack.delay:shot.d/(char.attack.speed??99),e=()=>(random(cpu)-.5)*2*cpu.error*Math.max(1,shot.d);
  const lead=Math.min(cpu.rate,1)*.9;
  out.ax=shot.ox+shot.vx*(travel*lead+cpu.react)-me.x+e();out.ay=shot.oy+shot.vy*(travel*lead+cpu.react)-me.y+e();
  if(me.ammo>=1&&me.cool<=0&&(char.attack.type!=='snipe'||me.sc||shot.d<3.5)&&random(cpu)<cpu.rate*.35)out.fire=1;
  if(me.sup>=char.charge&&['horse','triangle','cash'].includes(char.super.type)&&random(cpu)<.12)out.sup=1;
 }
 // カーブショット：まっすぐ通らない敵へ、弧が壁に触れない側へ動きながら撃つ。上級だけが使う。
 if(char.attack.type==='snipe'&&!shot&&cpu.rate>=1&&me.ammo>=1&&me.cool<=0&&!out.use&&!inWindow&&!me.n&&view.ball?.o!==me.id){
  const a=char.attack,R=d=>d/2/Math.sin(a.open);
  find:for(const f of foes)if(f.ready&&f.d>a.cross&&f.d<char.range)for(const k of [cpu.strafe,-cpu.strafe]){
   const t=a.open*f.d/Math.sin(a.open)/a.speed,x=f.ox+f.vx*(t*.9+cpu.react)-me.x,y=f.oy+f.vy*(t*.9+cpu.react)-me.y,d=Math.hypot(x,y),h=Math.atan2(y,x);if(d<a.cross||d>char.range)continue;
   const at=i=>{const w=a.open*(1-i/4),u=d/2-R(d)*Math.sin(w),v=k*R(d)*(Math.cos(w)-Math.cos(a.open));return {x:me.x+Math.cos(h)*u-Math.sin(h)*v,y:me.y+Math.sin(h)*u+Math.cos(h)*v};};
   if(!Array.from({length:8},(_,i)=>i).every(i=>lineClear(at(i),at(i+1),rects,a.radius)))continue;
   const e=()=>(random(cpu)-.5)*2*cpu.error*d;Object.assign(out,{mx:-Math.sin(h)*k,my:Math.cos(h)*k,ax:x+e(),ay:y+e(),fire:1});break find;
  }
 }
 // 支援・自己強化・壁とガジェットは状況で使う。
 const full=me.sup>=char.charge,ready=now>=me.g,sup=char.super,gad=char.gadget.type,chance=random(cpu)<cpu.rate*.25,ratio=p=>p.hp/CHARS[info[p.id].char].hp,close=foes.find(f=>f.ready);
 if(chance&&full&&sup.type==='share'){const near=mates.filter(m=>dist(m,me)<sup.radius-.3),all=[me,...near];if(near.length&&Math.min(...all.map(ratio))<.45||Math.min(...all.map(ratio))<.3)out.sup=2;}
 if(chance&&full&&sup.type==='diamond'&&close&&close.d<char.range*.9&&me.ammo>=2){const k=close.d>3.5?1:-1,a=Math.atan2(close.y-me.y,close.x-me.x)+(k<0?cpu.strafe*1.6:0);out.sup=1;out.fire=0;out.ax=Math.cos(a)*2;out.ay=Math.sin(a)*2;}
 // 賭けの一発は壁を抜けるので、射線がなくても見えている敵を狙う。
 const mark=foes.find(f=>f.ready&&f.d>2.5&&f.d<sup.range-1);
 if(chance&&full&&sup.type==='rail'&&mark){const t=sup.delay+cpu.react,e=()=>(random(cpu)-.5)*2*cpu.error*mark.d;out.sup=1;out.fire=0;out.ax=mark.ox+mark.vx*t*Math.min(cpu.rate,1)*.7-me.x+e();out.ay=mark.oy+mark.vy*t*Math.min(cpu.rate,1)*.7-me.y+e();}
 // 回復役は、撃つ相手がいなければ傷ついた味方へ音波を届ける。
 if(char.attack.mend&&!out.fire&&!out.use&&me.ammo>=1&&me.cool<=0&&!me.n&&view.ball?.o!==me.id){const m=mates.filter(m=>ratio(m)<.85&&dist(m,me)<char.range*.95&&lineClear(me,m,rects,.1)).sort((p,q)=>ratio(p)-ratio(q))[0];if(m&&random(cpu)<cpu.rate*.2){out.fire=1;out.ax=m.x-me.x;out.ay=m.y-me.y;}}
 if(chance&&full&&close&&(sup.type==='taunt'&&close.d>1.5&&close.d<5.5&&ratio(me)>.4||sup.type==='dive'&&close.d<4)&&lineClear(me,close,rects,.4)){out.sup=1;out.fire=0;out.ax=close.x-me.x;out.ay=close.y-me.y;}
 const holder=foes.find(f=>f.ready&&(view.ball?.o===f.id||f.n>1)&&f.d<6),cage=holder??(close&&ratio(close)<.6?close:null);
 if(chance&&full&&sup.type==='frame'&&cage&&cage.d<6&&cage.d>2.4){out.sup=1;out.fire=0;const k=Math.min(1,sup.range/cage.d);out.ax=(cage.x-me.x)*k;out.ay=(cage.y-me.y)*k;}
 if(chance&&ready){
  const thief=close&&(view.ball?.o===close.id||close.n>0);
  // 近接で段階をためてから、離れた相手には銃へ替えて使う。
  if(gad==='reroll'){const gun=me.fx&8192;if(close&&(gun?close.d<3.2||cpu.rate<1&&me.lv===0&&close.d<5:(me.lv>=2||cpu.rate>=1)&&close.d>3.8&&close.d<8))out.gad=1;}
  if(gad==='meal'&&ratio(me)<.6&&(!close||close.d>3.5)||gad==='pay'&&me.sup<char.charge&&me.sup>=char.charge-3&&ratio(me)>.65||gad==='cloak'&&(charge||ratio(me)<.6)&&close&&close.d>3.5&&close.d<8||gad==='guard'&&close&&close.d<4&&ratio(me)<.65)out.gad=1;
  if(gad==='relist'&&ratio(me)<.5&&me.ammo<2||gad==='shove'&&close&&close.d<2.2&&(thief||ratio(me)<.75)||gad==='retire'&&!me.n&&ratio(me)<.55&&(close&&close.d<5||view.haz.some(h=>h.t!==team&&dist(me,h)<2))
   ||gad==='return'&&!me.n&&charge&&close&&close.d>char.range*.8&&close.d<char.range+2)out.gad=1;
 }
 return out;
}
/** 3人の作戦をCPUに渡す。orders は席のidごとの作戦。 */
export function brief(cpus,seats,orders){for(const s of seats){const mates=seats.filter(x=>x.team===s.team);Object.assign(cpus[s.id],{order:orders[s.id],orders:Object.fromEntries(mates.map(m=>[m.id,orders[m.id]])),chars:Object.fromEntries(mates.map(m=>[m.id,m.char]))});}}
export const metaOf=s=>({id:s.id,mode:s.mode,size:s.size,mapId:s.mapId,bellOn:s.bellOn,first:s.first,players:s.players.map(p=>({id:p.id,name:p.name,team:p.team,char:p.char,cpu:p.cpu}))});
