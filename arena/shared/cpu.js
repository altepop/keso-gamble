// CPU。viewFor が返す「そのチームに見えている情報」だけを使い、人間と同じ入力を返す。
import {hypot,sin,cos,atan2} from './math.js';
import {armOf,CHARS,MAPS,DT,ticks,BALL} from './config.js';
import {dist,lineClear,random,circleHitsRect,segRect,triangle} from './geometry.js';
import {solidOf,NO_INPUT,edgeOf} from './sim.js';

export const LEVELS={easy:{react:.45,error:.22,rate:.45},normal:{react:.25,error:.1,rate:.8},hard:{react:.18,error:.045,rate:1},
 // 本気。トロフィー500以上の人の相手に出る。よく当て、味方のスキルに自分のスキルを重ね、弾とウルトを避ける。
 pro:{react:.09,error:.012,rate:1.25}};
/** 本気の度合い。「強い」までは0、本気で1。 */
const edgeUp=cpu=>Math.max(0,Math.min(1,(cpu.rate-1)*4));
// 予告攻撃は一定割合で見落とす。同じ攻撃に対する判断は途中で変えない。
const notices=(cpu,h)=>{let n=Math.imul(h.id^cpu.salt,2654435761);n^=n>>>15;const pro=edgeUp(cpu);return (n>>>0)%100<cpu.rate*(h.type==='lob'?35+25*pro:55+19*pro);};
// 強さは名前のほか、0（やさしい）から1（強い）、2（本気）までの数でも渡せる。
const tune=v=>typeof v==='number'?v>1?Object.fromEntries(Object.keys(LEVELS.hard).map(k=>[k,LEVELS.hard[k]+(LEVELS.pro[k]-LEVELS.hard[k])*Math.min(1,v-1)])):Object.fromEntries(Object.keys(LEVELS.easy).map(k=>[k,LEVELS.easy[k]+(LEVELS.hard[k]-LEVELS.easy[k])*Math.min(1,Math.max(0,v))])):LEVELS[v]??LEVELS.normal;
/** 味方への立ち回りの指定。並びは画面のボタンの順。 */
export const ORDERS=['auto','push','side','guard','near'];
export const cleanOrder=v=>ORDERS.includes(v)?v:'auto';
/** orders は自分のチームの {id:指定}。味方の指定も見て、役がかぶらないようにする。 */
export const createCpu=(seed,level='normal',orders={})=>({orders,wing:0,rng:seed|0,salt:seed|0,...tune(level),seen:{},memory:[],strafe:1,strafeAt:0,wander:null,wanderAt:0});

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
/** サイドの受け持ち。人や、先に決めたサイド役の反対側へ回る。倒れるか人が反対へ移りきるまで変えない。 */
function wingOf(cpu,me,mates,info,w){
 const side=mates.find(m=>info[m.id].cpu&&cpu.orders[m.id]==='side'),lead=mates.find(m=>!info[m.id].cpu),c=w/2;
 if(side)return cpu.wing=me.id<side.id?-1:1;
 if(!cpu.wing||lead&&(lead.x-c)*cpu.wing>4)cpu.wing=lead&&Math.abs(lead.x-c)>1?(lead.x>c?-1:1):Math.abs(me.x-c)>1?(me.x>c?1:-1):me.id%2?1:-1;
 return cpu.wing;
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
 const goal=best??to,m=hypot(goal.x-from.x,goal.y-from.y)||1;
 return {x:(goal.x-from.x)/m,y:(goal.y-from.y)/m,d:Number.isFinite(score)?score:d};
}
/** おまかせの中で横へ回る1人。守りに残る人のほかで、いちばん前にいるCPU。 */
const flanker=(team3,info,orderOf,b,home)=>{const g={x:home.x+home.w/2,y:home.line},free=team3.filter(p=>info[p.id].cpu&&p.id!==b.o&&orderOf(p)==='auto').sort((p,q)=>dist(p,g)-dist(q,g)||p.id-q.id),keep=team3.some(p=>orderOf(p)==='guard')?0:1;return free.length>keep?free.at(-1).id:null;};
/**
 * お湯や落ちてくる技を、止まらずに避ける向き。行きたい向きから少しずつ左右へずらし、進みと危なさのつり合いが一番良い向きを返す。
 * 真後ろへ下がるだけだと、離れるたびにまた進み、手前で足踏みしてしまう。
 */
function skirt(cpu,map,rects,me,want,pools,cost,speed){
 const l=hypot(want.x,want.y),base=l>.1?atan2(want.y,want.x):atan2(me.y-pools[0].y,me.x-pools[0].x),deep=p=>pools.reduce((n,z)=>n+Math.max(0,Math.min(1,(z.r+.35-dist(p,z))/.6)),0);let best=-Infinity,m=null;
 for(const a of [0,.4,-.4,.8,-.8,1.2,-1.2,1.6,-1.6,2.2,-2.2,3.1]){
  const x=cos(base+a),y=sin(base+a),at=d=>({x:me.x+x*d,y:me.y+y*d}),far=at(speed*.35);if(far.x<.4||far.y<.4||far.x>map.w-.4||far.y>map.h-.4||!lineClear(me,far,rects,.34))continue;
  const n=(l>.1?cos(a)*1.2:0)-cost*[.15,.35,.6,.9].reduce((k,t)=>k+deep(at(speed*t)),0)/4+(cpu.skirt===Math.sign(a)?.3:0);if(n>best){best=n;m={x,y,d:1};cpu.skirt=Math.sign(a)||cpu.skirt;}
 }
 return m??{...want,d:1};
}
/** 壁の、自分のゴール側。at の近くで身を隠して止まれる所を返す。なければ null。 */
function shade(map,rects,at,dir,far){
 let best=null,n=far;for(const w of rects){const p={x:Math.min(w.x+w.w-.3,Math.max(w.x+.3,at.x)),y:dir>0?w.y-.75:w.y+w.h+.75},d=dist(p,at);if(d<n&&p.x>.7&&p.x<map.w-.7&&p.y>1&&p.y<map.h-1&&!rects.some(q=>circleHitsRect(p.x,p.y,.45,q))){n=d;best=p;}}
 return best;
}
/** サッカーの役割分担。持っていれば「撃つ・渡す・かわす」、いなければ「追う・道をあける・前で待つ・守る」。人が操作する味方も同じ1人として数える。 */
function planBall(cpu,{view,map,me,team,info,foes,mates,char,rects,now,go}){
 const b=view.ball,goal=map.goals[1-team],home=map.goals[team],dir=team?-1:1,mouth=g=>({x:g.x+g.w/2,y:g.y?g.y-.6:.6}),into=p=>({x:Math.min(map.w-1.5,Math.max(1.5,p.x)),y:Math.min(map.h-2.5,Math.max(2.5,p.y))});
 // 線の上に立ちふさがる敵の数と、その場所の空き具合。
 const inLane=(a,c,w=1)=>{const d=dist(a,c)||1;return foes.filter(f=>{const t=((f.x-a.x)*(c.x-a.x)+(f.y-a.y)*(c.y-a.y))/d;return t>.4&&t<d+.5&&Math.abs((f.x-a.x)*(c.y-a.y)-(f.y-a.y)*(c.x-a.x))/d<w;}).length;},space=p=>foes.reduce((n,f)=>Math.min(n,dist(f,p)),6);
 // 球が通る間に、敵が手を伸ばせるか。
 const stolen=(a,c)=>{const d=dist(a,c)||1;return foes.some(f=>{for(let l=1;l<=d;l+=1){const k=l/d,t=l/8.5;if(hypot(a.x+(c.x-a.x)*k-f.x,a.y+(c.y-a.y)*k-f.y)<BALL.pick+.15+CHARS[info[f.id].char].speed*Math.max(0,t-.2))return true;}return false;});};
 // 上手いCPUは盤面を見る。倒した敵が戻るまでは人数で勝っていて、一気に攻める時。
 const smart=cpu.rate>.7,them=view.players.filter(p=>info[p.id].team!==team),down=them.filter(p=>!p.alive),up=mates.length+1-them.length+down.length,push=smart&&(up>0||down.length===them.length);
 const orderOf=p=>cpu.orders[p.id]??'auto',order=orderOf(me),team3=[me,...mates],lead=mates.find(m=>!info[m.id].cpu),flank=smart&&order==='auto'&&!Object.values(cpu.orders).includes('side')&&flanker(team3,info,orderOf,b,map.goals[team])===me.id,wing=order==='side'||flank?wingOf(cpu,me,mates,info,map.w):0,wingX=map.w/2+wing*(map.w/2-3);
 if(b.o===me.id){
  cpu.heldAt??=now;const held=(now-cpu.heldAt)*DT,act={},threat=foes[0],pressed=!!threat&&threat.d<4.5;
  const spots=(smart?[.12,.3,.5,.7,.88]:[.2,.5,.8]).map(k=>({x:goal.x+goal.w*k,y:goal.line})).filter(p=>lineClear(me,p,rects,BALL.radius+.05)).map(p=>({p,d:dist(me,p),block:inLane(me,p,smart?.8:1)})).sort((x,y)=>x.block-y.block||x.d-y.d);
  const kick=(p,key)=>{const e=(random(cpu)-.5)*cpu.error*dist(me,p);act[key]=1;act.ax=p.x-me.x+e;act.ay=p.y-me.y+e;},think=random(cpu)<cpu.rate*.3,s=spots[0];
  if(think&&s){if(me.ammo>=1&&s.d<BALL.kick.distance-(smart?.3:1)&&(!s.block||s.d<2.5))kick(s.p,'fire');else if(me.sup>=char.charge&&s.d<BALL.power.distance-(smart?.3:1)&&!s.block)kick(s.p,'sup');}
  // 前にいて空いている味方へ渡す。囲まれている時や、長く持ちすぎた時は渡しやすくなる。
  if(!act.fire&&!act.sup&&me.ammo>=1&&held>.35&&think){
   const need=held>2.2||me.hp<char.hp*.45?0:pressed?.3:4,own=space(me);
   const to=mates.filter(m=>{const d=dist(m,me);return d>2&&d<BALL.kick.distance+.5&&lineClear(me,m,rects,BALL.radius+.05);}).map(m=>({m,n:(m.y-me.y)*dir+(space(m)-own)*.9-inLane(me,m,.8)*5-(smart&&stolen(me,m)?2.5:0)+(order==='near'&&m===lead||order==='guard'?2:0)})).filter(x=>x.n>need).sort((x,y)=>y.n-x.n)[0];
   if(to){const d=dist(me,to.m),on=Math.min(1.2,d*.12);kick({x:to.m.x,y:to.m.y+dir*on},'fire');}
   else if(smart&&held>.5&&foes.filter(f=>f.d<4.5).length>1&&(goal.line-me.y)*dir>7){const c=[-1.3,-.8,-.4,0,.4,.8,1.3].map(a=>({x:me.x+sin(a)*5.5,y:me.y+dir*cos(a)*5.5})).filter(p=>p.x>1&&p.x<map.w-1&&lineClear(me,p,rects,BALL.radius+.05)&&!stolen(me,p)).map(p=>({p,n:space(p)-Math.min(4,...mates.map(m=>dist(m,p)))+(p.y-me.y)*dir*.3})).sort((x,y)=>y.n-x.n)[0];if(c&&c.n>1)kick(c.p,'fire');}
   else if(held>3&&pressed&&threat.d<3){const x=Math.min(map.w-2,Math.max(2,me.x+(me.x<threat.x?-3:3))),p={x,y:me.y+dir*6};if(lineClear(me,p,rects,BALL.radius))kick(p,'fire');}
  }
  // 敵を避けながら運ぶ。最短の向きから左右にずらした中で、進みと空きのつり合いが一番良い向きへ。
  const aim=wing&&(goal.line-me.y)*dir>8.5?into({x:wingX,y:me.y+dir*5}):mouth(goal),way=go(aim),base=atan2(way.y,way.x);let to=aim,best=-Infinity;
  if(foes.some(f=>f.d<6)&&dist(me,to)>3)for(const a of [0,.45,-.45,.9,-.9,1.4,-1.4]){const p={x:me.x+cos(base+a)*2.6,y:me.y+sin(base+a)*2.6};if(p.x<.6||p.y<.6||p.x>map.w-.6||p.y>map.h-.6||!lineClear(me,p,rects,.36))continue;
   const n=cos(a)*2.6-foes.reduce((s,f)=>s+Math.max(0,3.6-dist(f,p))*(.35+cpu.rate*.45),0)+(cpu.lean===Math.sign(a)?.25:0);if(n>best){best=n;to=p;cpu.lean=Math.sign(a);}}
  // 守る役は、相手ゴール前の壁の裏まで運んだら一度止まり、味方が上がるのを待つ。人数で勝っている時と、長く待った時はそのまま攻める。
  if(order==='guard'&&!push&&mates.length){
   const g=mouth(goal),stop=shade(map,rects,{x:Math.min(g.x+5,Math.max(g.x-5,me.x)),y:goal.line-dir*8},dir,4.5);
   if(stop&&(stop.y-me.y)*dir>-1.5){const d=dist(me,stop);if(d<1)cpu.waitAt??=now;if(!(cpu.waitAt&&now-cpu.waitAt>ticks(2.5))&&!(pressed&&threat.d<2.5))return {own:true,act,to:d<.35?{x:me.x,y:me.y}:d<3?stop:foes.some(f=>f.d<6)?to:stop,fight:false};}
  }
  return {own:true,act,to,fight:false};
 }
 cpu.heldAt=null;cpu.waitAt=null;
 const land={x:b.x+b.vx*.4,y:b.y+b.vy*.4},owner=mates.find(m=>m.id===b.o),near=foes[0],fight=!!near&&near.d<char.range,deep=(b.y-map.h/2)*dir;
 const guard=()=>{const g={x:home.x+home.w/2,y:home.line},k=Math.min(.55,3.2/Math.max(3.2,dist(b,g)));return {x:g.x+(b.x-g.x)*Math.max(k,.35),y:g.y+(b.y-g.y)*Math.max(k,.28)};};
 // 体力が少なければ、ボールに一番近い時を除いて一度下がって回復する。
 const chase=team3.filter(p=>p.id!==b.o).sort((p,q)=>dist(p,land)-dist(q,land)||p.id-q.id),rank=chase.findIndex(p=>p.id===me.id);
 if(me.hp<char.hp*(order==='push'?(cpu.back?.3:.15):cpu.back?.6:.3)&&near&&near.d<8&&!(rank===0&&dist(me,land)<2.5)){cpu.back=true;return {to:into({x:me.x+(me.x-near.x)/near.d*4,y:me.y+(me.y-near.y)/near.d*2-dir*3}),fight:false};}
 cpu.back=false;
 // 飛んでくる球は、ゴールに入る前に届く所で止める。
 const v=hypot(b.vx,b.vy),shot=b.o===null&&b.team!==team&&b.vy*dir<-3;
 const cut=()=>{for(let t=.1;t<1.3;t+=.1){const p={x:b.x+b.vx*t*.93,y:b.y+b.vy*t*.93};if((p.y-home.line)*dir<0)break;if(dist(me,p)-BALL.pick<char.speed*Math.max(0,t-cpu.react*.5))return p;}return null;};
 if(shot&&v>4){const p=cut();if(p)return {to:p,fight:false};}
 // 守り役（弱いCPUほど戻るのが遅い）：ゴールに一番近いCPUが1人、必ず球とゴールの間に残る。人には任せない。
 const g0={x:home.x+home.w/2,y:home.line},lost=b.o!==null&&!owner,stay=p=>orderOf(p)==='guard'?0:1,keepers=team3.filter(p=>info[p.id].cpu&&p.id!==b.o&&['auto','guard'].includes(orderOf(p))).sort((p,q)=>stay(p)-stay(q)||dist(p,g0)-dist(q,g0)||p.id-q.id);
 if(order==='guard'&&!shot){
  // 味方が持っている間と、球が前にある間は、球の後ろまで上がって場所を取る。取られたら、すぐ球とゴールの間へ戻る。
  if(!lost){
   if(b.o===null&&rank===0&&(deep<9||!foes.some(f=>dist(f,b)<4)))return {to:land,fight:smart&&!push&&deep>-6&&fight&&foes.some(f=>dist(f,b)<4)};
   const ours=owner||team3.some(p=>dist(p,land)<Math.min(99,...foes.map(f=>dist(f,land)))-.5);
   if(ours||deep>-3){const y=b.y-dir*(ours?1:3.5),at=into({x:map.w/2+(b.x-map.w/2)*.6,y:dir>0?Math.min(y,goal.line-9):Math.max(y,goal.line+9)}),hide=!fight&&shade(map,rects,at,dir,2.5);return {to:hide||at,fight:fight&&dist(me,at)<5,hold:true};}
  }else if(deep>2){const d=dist(b,g0)||1,out=d*.7;return {to:{x:g0.x+(b.x-g0.x)/d*out,y:g0.y+(b.y-g0.y)/d*out},fight:fight&&near.d<char.range*.9,hold:true};}
 }
 if(keepers[0]?.id===me.id&&(order==='guard'?!(rank===0&&b.o===null&&deep<1):!(push&&!lost&&!shot)&&team3.length>1&&(shot||deep<(cpu.rate-.75)*22)&&!(rank===0&&b.o===null))){
  const d=dist(b,g0)||1,out=deep<-4?Math.min(d*.5,3.2):Math.min(d*.45,7),to={x:g0.x+(b.x-g0.x)/d*out,y:g0.y+(b.y-g0.y)/d*out};
  // 目の前まで来たら、待たずに体を寄せて撃つ。
  if(lost&&dist(me,b)<3.2&&(me.y-b.y)*dir<.5)return {to:{x:b.x+(g0.x-b.x)/d*.8,y:b.y+(g0.y-b.y)/d*.8},fight:false,hold:true};
  return {to,fight:order==='guard'&&deep>-4&&fight&&dist(me,to)<4,hold:true};
 }
 // いっしょに：人のそばを離れず、人に近い敵から相手をする。人が倒れている間は、ふつうに動く。
 if(order==='near'&&lead&&!(rank===0&&b.o===null&&dist(me,b)<3)){
  // 人に一番近い敵との間に半歩出て、そこから撃つ。追いかけて離れることはしない。
  const foe=[...foes].sort((p,q)=>dist(p,lead)-dist(q,lead))[0],far=dist(me,lead);if(foe&&dist(foe,lead)<char.range+2){const d=dist(foe,lead)||1,out=Math.min(2.4,d*.5),k=me.id%2?1.3:-1.3,x=(foe.x-lead.x)/d,y=(foe.y-lead.y)/d;return {to:into({x:lead.x+x*out-y*k,y:lead.y+y*out+x*k}),fight:far<3&&!!near&&near.d<char.range*.95};}
  return {to:into({x:lead.x+(me.id%2?2:-2),y:lead.y+dir*(b.o===lead.id?1.5:-.3)}),fight:far<3&&fight};
 }
 // サイドを使う：味方が持てば端の道を前へ出てパスを待ち、そうでない時は、球に近い敵を横から挟む。
 if(wing){
  if(owner&&(goal.line-owner.y)*dir>5&&!(near&&near.d<3.5))return {to:into({x:map.w/2+wing*6,y:owner.y+dir*4}),fight:fight&&near.d<4.5};
  const foe=rank===0&&b.o===null?null:[...foes].sort((p,q)=>dist(p,b)-dist(q,b))[0];
  if(foe){
   // 手の短いキャラは、近くまで来たら横から飛び込む。ほかは端に残って撃つ。
   const c=map.w/2,out=Math.max(4,Math.min(c-2,(foe.x-c)*wing+Math.min(char.range*.7,5))),p=into({x:c+wing*out,y:foe.y+dir*.5});
   if(foe.d<4||char.range<5.5&&foe.d<6.5||foe.hp<1800&&foe.d<6.5||b.o===foe.id&&deep<-5)return {to:foe,fight:true};
   return {to:p,fight:fight&&(me.x-c)*wing>3};
  }
 }
 // 突っ込む：球より前にいる敵へまっすぐ行き、道を開ける。
 if(order==='push'&&!(rank===0&&b.o===null)){
  const foe=[...foes].sort((p,q)=>dist(p,b)+dist(p,me)*.5-dist(q,b)-dist(q,me)*.5)[0];return {to:foe??into({x:b.x,y:b.y+dir*4}),fight:true,rush:true};
 }
 if(owner){
  // 1人は前の空いた場所でパスを待ち、もう1人は持っている人に近づく敵を止める。
  const others=team3.filter(p=>p.id!==owner.id).sort((p,q)=>(q.y-p.y)*dir||p.id-q.id),runner=others[0].id===me.id;
  if(runner){
   if(!cpu.run||now>=cpu.runAt||!lineClear(owner,cpu.run,rects,BALL.radius)){let best=-Infinity;cpu.runAt=now+15;for(const dx of smart?[-7,-4.5,-2.5,0,2.5,4.5,7]:[-5,-2.5,0,2.5,5])for(const dy of [2.5,4.5,6.5]){const p=into({x:owner.x+dx,y:owner.y+dir*dy});if(rects.some(r=>circleHitsRect(p.x,p.y,.5,r)))continue;const n=(p.y-owner.y)*dir*.5+space(p)*.8-inLane(owner,p)*3-(lineClear(owner,p,rects,BALL.radius)?0:4)-dist(me,p)*.25;if(n>best){best=n;cpu.run=p;}}}
   // ゴール前に立つ敵を先にどかす。
   const wall=smart&&[...foes].sort((p,q)=>dist(p,mouth(goal))-dist(q,mouth(goal)))[0];if(wall&&dist(wall,mouth(goal))<9)return {to:wall,fight:true};
   return {to:cpu.run??mouth(goal),fight:fight&&(smart||near.d<3.5)};
  }
  const danger=[...foes].sort((p,q)=>dist(p,owner)-dist(q,owner))[0];return danger&&dist(danger,owner)<8?{to:danger,fight:true}:{to:into({x:owner.x+(me.x<owner.x?-2:2),y:owner.y-dir*1.5}),fight};
 }
 if(rank===0){
  // 敵がにらむ球は、人数で勝つか、まわりが空くまで、無理に拾わない。
  if(b.o===null){const hot=smart&&!push&&deep>-8&&near&&near.d<char.range&&foes.some(f=>dist(f,b)<4.5)&&!foes.some(f=>dist(f,land)<dist(me,land)&&dist(f,land)<2.5);return {to:land,fight:hot,chase:true};}
  // 後ろから追うだけでは追いつけない。先に球とゴールの間へ回り込む。
  const d=dist(b,g0)||1;return (me.y-b.y)*dir>.5?{to:into({x:b.x+(g0.x-b.x)/d*3,y:b.y+(g0.y-b.y)/d*3}),fight:false}:{to:{x:b.x,y:b.y},fight:true};
 }
 if(rank===1&&!(rank===chase.length-1&&deep<-2)){
  // 2人目：敵が持っていれば一緒に囲み、転がっていれば近くの敵をどかす。
  if(b.o!==null)return {to:{x:b.x+(home.x+home.w/2-b.x)*.12,y:b.y-dir*1.5},fight:true};
  return near&&near.d<7?{to:near,fight:true}:{to:into({x:land.x+(me.x<land.x?-3:3),y:land.y+dir*(deep>-4?2:-1)}),fight};
 }
 // 人数で勝っている間は、持ち場で立って待たない。球の前へ上がって、次のパスを受ける。
 if(push&&!lost&&!shot){const g=mouth(goal),p=into({x:b.x+(me.x<b.x?-4:4),y:b.y+dir*4});return {to:(goal.line-p.y)*dir<3?{x:p.x,y:g.y-dir*5}:p,fight};}
 return {to:guard(),fight:!!near&&near.d<char.range*.9};
}
/** 金庫破りの動き。{to:行き先, fight:敵と間合いを取って戦うか, hit:金庫を撃てる位置にいるか} */
function planSafe(cpu,{map,me,team,info,foes,mates,char,rects,now,go,rate}){
 const mine=map.safes[team],goal=map.safes[1-team],mid=r=>({x:r.x+r.w/2,y:r.y+r.h/2}),home=mid(mine),near=foes[0],lob=char.attack.type==='lob',open=rects.filter(r=>r!==goal),edge=edgeOf(me,goal),far=dist(me,edge);
 const order=cpu.orders[me.id]??'auto',lead=mates.find(m=>!info[m.id].cpu),dir=team?-1:1;
 const hit=far<char.range*.95&&(lob||lineClear(me,edge,open,.1)),raid=foes.filter(f=>dist(f,home)<8).sort((a,b)=>dist(a,home)-dist(b,home))[0];
 // 体力が少なければ下がって回復する。
 if(me.hp<char.hp*(order==='push'?(cpu.back?.3:.15):cpu.back?.6:.3)&&near&&near.d<8){cpu.back=true;return {to:map.spawn[team],fight:false,hit};}cpu.back=false;
 // 自分の金庫に敵が来たら、一番近いCPUが1人戻る。2人以上に攻められたら、もう1人も戻る。強いCPUほど早く気づく。
 if(order==='guard'){if(raid)return {to:raid,fight:true,hit};const c=foes.length?[...foes].sort((a,b)=>dist(a,home)-dist(b,home))[0]:{x:map.w/2,y:map.h/2},d=dist(c,home)||1;const out=Math.max(3.2,Math.min(d*.6,12));return {to:{x:home.x+(c.x-home.x)/d*out,y:home.y+(c.y-home.y)/d*out},fight:!!near&&near.d<char.range*.95,hit};}
 if(order==='near'&&lead&&dist(lead,mid(goal))>13&&!hit){
  const far=dist(me,lead);if(near&&near.d<char.range*.95&&far<5.5)return {to:near,fight:true,hit};
  if(far>2.5)return {to:{x:Math.min(map.w-1,Math.max(1,lead.x+(me.id%2?1.8:-1.8))),y:Math.min(map.h-1,Math.max(1,lead.y+dir))},fight:false,hit};
  return {to:{x:me.x,y:Math.min(map.h-1,Math.max(1,lead.y+dir*1.5))},fight:false,hit};}
 const free=p=>!['push','side'].includes(cpu.orders[p.id]);
 if(free(me)&&raid&&dist(raid,home)<4+rate*4){const back=[me,...mates].filter(p=>info[p.id].cpu&&free(p)).sort((a,b)=>dist(a,home)-dist(b,home)||a.id-b.id),need=foes.filter(f=>dist(f,home)<8).length>1?2:1;if(back.slice(0,need).some(p=>p.id===me.id))return {to:raid,fight:true,hit};}
 // サイドを使う：まず端の道を進み、金庫の横まで来てから中へ入る。
 if(order==='side'&&!hit){const w=wingOf(cpu,me,mates,info,map.w),x=map.w/2+w*(map.w/2-2.5),y=goal.y+goal.h/2;if((y-me.y)*dir>2.5)return {to:{x,y:Math.min(map.h-2,Math.max(2,me.y+(Math.abs(me.x-x)<2?dir*6:dir*2)))},fight:!!near&&near.d<char.range*.8&&Math.abs(me.x-x)<3.5,hit};}
 // 近くの敵とは戦う。もう金庫を撃てる所なら、目の前に来た敵だけを相手にする。
 if(near&&near.d<(order==='push'?(hit?1.8:2.8):hit?3.2:char.range*.95))return {to:near,fight:true,hit};
 if(!cpu.stand||now>=cpu.standAt){
  // 金庫を撃てる所のうち、今いる場所から近く、味方と重ならない所へ。
  cpu.standAt=now+30;let best=-Infinity;const g=mid(goal),R=Math.min(char.range*.8,6)+1;
  for(let i=0;i<12;i++){const a=i/12*Math.PI*2,p={x:g.x+cos(a)*R,y:g.y+sin(a)*R};if(p.x<.6||p.y<.6||p.x>map.w-.6||p.y>map.h-.6||rects.some(r=>circleHitsRect(p.x,p.y,.45,r))||!lob&&!lineClear(p,edgeOf(p,goal),open,.1))continue;
   const n=-dist(me,p)*.5+-sin(a)*dir*1.5+Math.min(3,...mates.map(m=>dist(m,p)))*.6+((me.id*7+i*5)%12)/12*1.5;if(n>best){best=n;cpu.stand=p;}}
  cpu.stand??={x:g.x,y:g.y-dir*2};
 }
 return {to:cpu.stand,fight:false,hit};
}
/** ウルトをその向きへ使った時に壊れる壁。壁を壊せないキャラは空。 */
function wrecks(me,u,ax,ay,wood){
 const d=hypot(ax,ay)||1,x=ax/d,y=ay/d,line=(l,r)=>wood.filter(w=>segRect(me.x,me.y,me.x+x*l,me.y+y*l,w,r)<=1);
 if(u.type==='rail')return line(u.range,u.width/2);if(u.type==='horse')return line(u.distance,u.width/2);if(u.type==='dive')return line(u.distance,u.width);
 if(u.type==='triangle'||u.type==='taunt'){const l=Math.min(u.range,d),r=u.type==='taunt'?u.radius:u.size*.8;return wood.filter(w=>circleHitsRect(me.x+x*l,me.y+y*l,r,w));}
 if(u.type!=='cash')return [];
 const l=Math.min(u.range,d),at=Array.from({length:u.count},(_,i)=>{const k=i?u.spread*(.55+.45*(i%2)):0;return {x:me.x+x*l+cos(i*2.4)*k,y:me.y+y*l+sin(i*2.4)*k};});
 return wood.filter(w=>at.some(q=>circleHitsRect(q.x,q.y,u.radius,w)));
}
/**
 * 壁を壊して道を開ける向き。サッカーでは、味方が持つ球（または味方が取れそうな球）から相手ゴールまで。金庫破りでは、味方から敵の金庫まで。
 * 今ふさがっていて、壊せば通る道が十分にある時だけ返す。
 */
function breach(me,u,{view,map,team,mates,foes,info,rects,wood}){
 const ways=[];
 if(view.ball){
  const b=view.ball,g=map.goals[1-team],dir=team?-1:1,to=[.2,.5,.8].map(k=>({x:g.x+g.w*k,y:g.line})),r=BALL.radius+.05;
  // 敵が球を持っている間は守りが先。壊した壁は戻らないので、球が前にない時も、よく撃つ場所からの道を開けておく。
  if(foes.some(f=>f.id===b.o)&&(b.y-map.h/2)*dir<3||dist(me,to[1])>15)return null;
  const near=(g.line-b.y)*dir<11,mine=b.o===null||mates.some(m=>m.id===b.o);
  if(near&&mine)for(const p of to)ways.push({a:b,p,r,n:3});
  for(const x of [-5,0,5])for(const p of to)ways.push({a:{x:map.w/2+x,y:g.line-dir*7.5},p,r,n:1});
 }else{
  const g=map.safes[1-team],rest=rects.filter(r=>r!==g);
  for(const m of [me,...mates]){const c=CHARS[info[m.id].char];if(c.attack.type==='lob'||c.attack.type==='slash')continue;const p=edgeOf(m,g);if(dist(m,p)<c.range*.95&&!lineClear(m,p,rest,.1))ways.push({a:m,p,r:.1,safe:g,n:3});}
  if(!ways.length)return null;
 }
 const clear=(v,left)=>lineClear(v.a,v.p,v.safe?left.filter(x=>x!==v.safe):left,v.r),shut=ways.filter(v=>!clear(v,rects));
 // 1本だけ通るくらいなら、敵に当てるために取っておく。
 let best=null,score=1;
 // 道をふさいでいる壁と、道の先をねらってみて、一番多く通る向きを選ぶ。
 for(const w of shut){const block=wood.filter(q=>segRect(w.a.x,w.a.y,w.p.x,w.p.y,q,w.r)<=1);
  for(const q of [...block.map(q=>({x:q.x+q.w/2,y:q.y+q.h/2})),w.p]){
   const ax=q.x-me.x,ay=q.y-me.y,gone=wrecks(me,u,ax,ay,wood);if(!gone.length)continue;
   const left=rects.filter(x=>!gone.includes(x)),n=shut.reduce((t,v)=>t+(clear(v,left)?v.n:0),0);
   if(n>score){score=n;best={x:ax,y:ay};}
  }}
 return best;
}
const BREAKERS=['rail','horse','cash','dive','triangle','taunt'];
/** 相手ゴールの正面に残っている壁。ここが開くと、正面からシュートが通る。 */
const gate=(map,team,wood)=>{const g=map.goals[1-team];return wood.filter(w=>Math.abs(w.y+w.h/2-g.line)>3&&Math.abs(w.y+w.h/2-g.line)<8&&Math.abs(w.x+w.w/2-g.x-g.w/2)<3);};
/** 自分のゴール前の壁。守りに使うので、なるべく残す。 */
const shelter=(map,team,w)=>{const g=map.goals[team];return Math.abs(w.y+w.h/2-g.line)<8&&Math.abs(w.x+w.w/2-g.x-g.w/2)<5;};
/** meta: {size,players:[{id,team,char}]}、view: viewFor(state,team,me) */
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
 const pro=edgeUp(cpu),caught=f=>f.fx&(64|128)||f.fx&2&&f.d<5;
 /** 味方のスキルにかかっている敵。足止め・気絶・減速・囲い・落ちてくる技の中。ここへ自分のスキルを重ねる。 */
 const setup=f=>!!(f.fx&(2|64|128))||view.haz.some(h=>h.t===team&&h.by!==meId&&h.at-now<12&&(['lob','triangle'].includes(h.type)?dist(f,h)<h.r+.4:((f.x-h.x)*h.dx+(f.y-h.y)*h.dy)>0&&Math.abs((f.x-h.x)*-h.dy+(f.y-h.y)*h.dx)<1))||view.walls.filter(w=>w.t===team&&dist(f,{x:w.x+w.w/2,y:w.y+w.h/2})<2.6).length>=3;
 const out={...NO_INPUT};
 const threat=foes[0];
 const mates=view.players.filter(p=>p.alive&&!p.hidden&&info[p.id].team===team&&p.id!==meId);
 const plan=soccer?planBall(cpu,{view,map,me,team,info,foes,mates,char,rects,now,go}):planSafe(cpu,{map,me,team,info,foes,mates,char,rects,now,go,rate:cpu.rate}),target=plan.to,charge=plan.fight;
 let m=go(target);
 // ウルトがたまった壊し役は、手が空いていれば相手ゴール正面の壁に届く所まで出て、道を開けに行く。
 const wall=soccer&&cpu.rate>.7&&BREAKERS.includes(char.super.type)?gate(map,team,wood):[];
 if(wall.length&&me.sup>=char.charge&&view.ball.o!==meId&&!plan.hold&&me.hp>char.hp*.45&&!foes.some(f=>f.id===view.ball.o||f.d<3.5)){
  const u=char.super,g=map.goals[1-team],dir=team?-1:1,x=g.x+g.w/2,y=wall.reduce((n,w)=>n+w.y+w.h/2,0)/wall.length,reach=Math.min(7,(u.range??u.distance)*.75);
  const rush=mates.some(q=>dist(q,view.ball)<dist(me,view.ball));if(rush&&dist(me,{x,y})>reach)m=go({x:Math.min(x+2,Math.max(x-2,me.x)),y:y-dir*reach*.9});
 }
 // 目標に近い敵とは適正距離を保って横に動く。
 const near=threat&&threat.d<char.range*.95;
 if(now>=cpu.strafeAt){cpu.strafe=random(cpu)<.5?-1:1;cpu.strafeAt=now+15+Math.floor(random(cpu)*20);}
 if(charge){if(near&&lineClear(me,threat,rects)){const x=(threat.x-me.x)/threat.d,y=(threat.y-me.y)/threat.d,best=plan.rush?Math.min(char.range*.45,2.6):Math.min(char.range*.9,(char.trait.type==='distance'?4.6:char.range*.6)),keep=threat.d<best?-.5:.35;m={x:x*keep-y*cpu.strafe*.8,y:y*keep+x*cpu.strafe*.8,d:1};}}
 // 投擲役は詰められたら下がりながら投げる。
 if(char.attack.type==='lob'&&threat&&threat.d<4&&view.ball?.o!==me.id){const d=threat.d||1,back=go({x:Math.min(map.w-1,Math.max(1,me.x+(me.x-threat.x)/d*3)),y:Math.min(map.h-1,Math.max(1,me.y+(me.y-threat.y)/d*3))});m={x:back.x,y:back.y,d:1};}
 // 落下・着弾の予告は見えてから避ける。
 const wet=[];for(const h of view.haz)if(h.t!==team&&now-h.s>=lag&&notices(cpu,h)){
  if(h.type==='lob'&&dist(me,h)<h.r+1.6&&!(char.trait.bath&&info[h.by]?.char==='nagoya'))wet.push(h);
  if(h.type==='triangle'&&dist(me,h)<h.r+.7){const d=dist(me,h)||1,inside=d<h.r*.45;m={x:(inside?h.x-me.x:me.x-h.x)/d,y:(inside?h.y-me.y:me.y-h.y)/d,d:1};}
  if(h.type==='horse'||h.type==='rail'){const along=(me.x-h.x)*h.dx+(me.y-h.y)*h.dy,side=(me.x-h.x)*-h.dy+(me.y-h.y)*h.dx;if(along>-1&&along<h.l+1&&Math.abs(side)<1.4){const k=side<0?-1:1;m={x:-h.dy*k,y:h.dx*k,d:1};}}
 }
 // 本気のCPUは、自分に当たる弾を横へよける。
 if(pro&&view.ball?.o!==me.id){let soon=.45;for(const b of view.shots)if(b.t!==team){const v=hypot(b.vx,b.vy)||1,x=b.vx/v,y=b.vy/v,t=((me.x-b.x)*x+(me.y-b.y)*y)/v,side=(me.x-b.x)*-y+(me.y-b.y)*x;if(t>.05&&t<soon&&Math.abs(side)<.75&&notices(cpu,b)){soon=t;const k=side<0?-1:1;m={x:-y*k,y:x*k,d:1};}}}
 if(!char.trait.bath)for(const z of view.zones)if(z.t!==team&&dist(me,z)<z.r+1.6&&notices(cpu,z))wet.push(z);
 // 球を運ぶ時は、体力があれば浅く突っ切る。ほかの時は大きく回る。
 if(wet.length)m=skirt(cpu,map,rects,me,m,wet,view.ball?.o===me.id?(me.hp>char.hp*.5?2.2:3.6):7,char.speed);else cpu.skirt=0;
 // 狙撃役は、射線が通った離れた敵を見つけたら足を止めて構える。
 if(char.attack.type==='snipe'&&!plan.chase&&me.ammo>=1&&view.ball?.o!==me.id&&foes.some(f=>f.ready&&f.d>3.5&&f.d<char.range*.95&&lineClear(me,f,rects,.1)))m={x:0,y:0,d:0};
 const len=hypot(m.x,m.y);if(len>1){m.x/=len;m.y/=len;}
 // 味方と重ならない。まとめて撃たれず、横からも撃てる形になる。
 if(cpu.rate>.7&&view.ball?.o!==me.id&&m.d>.6)for(const q of mates){const d=dist(me,q);if(d<2&&d>.01){const k=(1-d/2)*.7;m.x+=(me.x-q.x)/d*k;m.y+=(me.y-q.y)/d*k*.5;}}
 {const l=hypot(m.x,m.y);if(l>1){m.x/=l;m.y/=l;}}
 out.mx=m.x;out.my=m.y;
 if(plan.own){Object.assign(out,plan.act);return out;}
 const arc=char.attack.type==='lob',worth=f=>(pro&&caught(f)?-5*pro:0)+(view.ball?.o===f.id?-6:0)+f.hp/1000*.7+f.d*.6,shot=foes.filter(f=>f.ready&&f.d<char.range*.95&&(arc||lineClear(me,f,rects,.1))).sort((p,q)=>worth(p)-worth(q))[0]; // ボールを持つ敵、弱った敵、近い敵の順にねらう
 if(shot&&!(plan.hit&&shot.d>4)){
  const travel=arc?char.attack.delay:shot.d/(char.attack.speed??99),e=()=>(random(cpu)-.5)*2*cpu.error*Math.max(1,shot.d);
  const lead=Math.min(cpu.rate,1)*.9;
  out.ax=shot.ox+shot.vx*(travel*lead+cpu.react)-me.x+e();out.ay=shot.oy+shot.vy*(travel*lead+cpu.react)-me.y+e();
  if(me.ammo>=1&&me.cool<=0&&(char.attack.type!=='snipe'||me.sc||shot.d<3.5)&&random(cpu)<cpu.rate*(.35+.3*pro))out.fire=1;
  // 本気のCPUは、味方のスキルに重ねられる時か、倒しきれる時までウルトを取っておく。
  if(me.sup>=char.charge&&['horse','triangle','cash'].includes(char.super.type)&&random(cpu)<(pro?setup(shot)||shot.hp<=char.super.damage?.5:.12-.08*pro:.12)){out.sup=1;
   // 三角形は辺だけが痛い。中心ではなく、辺の真ん中に敵を置く。
   if(pro&&char.super.type==='triangle'){const [p,q]=triangle(0,0,char.super.size);out.ax-=(p.x+q.x)/2;out.ay-=(p.y+q.y)/2;}}
 }
 // 金庫を撃てて、すぐそばに敵がいなければ金庫を撃つ。必殺も惜しまない。
 if(plan.hit&&!out.fire&&!(shot&&shot.d<=4)){
  const g=map.safes[1-team],x=g.x+g.w/2-me.x,y=g.y+g.h/2-me.y,d=hypot(x,y),u=char.super;
  if(me.ammo>=1&&me.cool<=0&&random(cpu)<cpu.rate*.35)Object.assign(out,{fire:1,ax:x,ay:y});
  if(me.sup>=char.charge&&['horse','cash','rail','triangle','dive','taunt'].includes(u.type)&&d<(u.range??5)&&random(cpu)<cpu.rate*.2)Object.assign(out,{sup:1,fire:0,ax:x,ay:y});
 }
 // カーブショット：まっすぐ通らない敵へ、弧が壁に触れない側へ動きながら撃つ。上級だけが使う。
 if(char.attack.type==='snipe'&&!shot&&cpu.rate>=1&&me.ammo>=1&&me.cool<=0&&!plan.hit&&view.ball?.o!==me.id){
  const a=char.attack,R=d=>d/2/sin(a.open);
  find:for(const f of foes)if(f.ready&&f.d>a.cross&&f.d<char.range)for(const k of [cpu.strafe,-cpu.strafe]){
   const t=a.open*f.d/sin(a.open)/a.speed,x=f.ox+f.vx*(t*.9+cpu.react)-me.x,y=f.oy+f.vy*(t*.9+cpu.react)-me.y,d=hypot(x,y),h=atan2(y,x);if(d<a.cross||d>char.range)continue;
   const at=i=>{const w=a.open*(1-i/4),u=d/2-R(d)*sin(w),v=k*R(d)*(cos(w)-cos(a.open));return {x:me.x+cos(h)*u-sin(h)*v,y:me.y+sin(h)*u+cos(h)*v};};
   if(!Array.from({length:8},(_,i)=>i).every(i=>lineClear(at(i),at(i+1),rects,a.radius)))continue;
   const e=()=>(random(cpu)-.5)*2*cpu.error*d;Object.assign(out,{mx:-sin(h)*k,my:cos(h)*k,ax:x+e(),ay:y+e(),fire:1});break find;
  }
 }
 // 札束の山のそばに敵がいれば、敵より山をねらう。
 if(char.gadget.type==='pile'&&me.ammo>=1&&me.cool<=0&&view.ball?.o!==me.id&&random(cpu)<cpu.rate*.3){const q=view.piles.find(q=>q.by===me.id&&dist(q,me)>1&&dist(q,me)<char.range&&foes.some(f=>f.ready&&dist(f,q)<char.gadget.radius)&&lineClear(me,q,rects,.1));if(q)Object.assign(out,{fire:1,ax:q.x-me.x,ay:q.y-me.y});}
 // 支援・自己強化・壁とガジェットは状況で使う。
 const full=me.sup>=char.charge,ready=now>=me.g,sup=char.super,gad=char.gadget.type,chance=random(cpu)<cpu.rate*.25,ratio=p=>p.hp/CHARS[info[p.id].char].hp,close=foes.find(f=>f.ready);
 if(chance&&full&&sup.type==='share'){const near=mates.filter(m=>dist(m,me)<sup.radius-.3),all=[me,...near];if(near.length&&Math.min(...all.map(ratio))<.45||Math.min(...all.map(ratio))<.3)out.sup=2;}
 if(chance&&full&&sup.type==='diamond'&&close&&close.d<char.range*.9&&me.ammo>=2){const k=close.d>3.5?1:-1,a=atan2(close.y-me.y,close.x-me.x)+(k<0?cpu.strafe*1.6:0);out.sup=1;out.fire=0;out.ax=cos(a)*2;out.ay=sin(a)*2;}
 // 賭けの一発は壁を抜けるので、射線がなくても見えている敵を狙う。
 const inReach=f=>f.ready&&f.d>2.5&&f.d<sup.range-1,mark=pro&&foes.find(f=>inReach(f)&&setup(f))||foes.find(inReach);
 if(chance&&full&&sup.type==='rail'&&mark&&(!pro||setup(mark)||mark.hp<=sup.damage||random(cpu)<.3)){const t=sup.delay+cpu.react,e=()=>(random(cpu)-.5)*2*cpu.error*mark.d;out.sup=1;out.fire=0;out.ax=mark.ox+mark.vx*t*Math.min(cpu.rate,1)*.7-me.x+e();out.ay=mark.oy+mark.vy*t*Math.min(cpu.rate,1)*.7-me.y+e();}
 // 回復役は、撃つ相手がいなければ傷ついた味方へ音波を届ける。
 if(char.attack.mend&&!out.fire&&me.ammo>=1&&me.cool<=0&&view.ball?.o!==me.id){const m=mates.filter(m=>ratio(m)<.85&&dist(m,me)<char.range*.95&&lineClear(me,m,rects,.1)).sort((p,q)=>ratio(p)-ratio(q))[0];if(m&&random(cpu)<cpu.rate*.2){out.fire=1;out.ax=m.x-me.x;out.ay=m.y-me.y;}}
 if(chance&&full&&close&&(sup.type==='taunt'&&close.d>1.5&&close.d<5.5&&ratio(me)>.4||sup.type==='dive'&&close.d<sup.distance*.8)&&lineClear(me,close,rects,.4)){out.sup=1;out.fire=0;out.ax=close.x-me.x;out.ay=close.y-me.y;}
 // 壁を壊せるキャラは、味方のシュートや射線の道を開ける。自分のゴール前の壁は、球を持つ敵が迫っている時のほかは壊さない。
 // 狙いが下手なCPUは、敵に当てる分まで壁に使って弱くなるので、上手いCPUだけが狙って壊す。
 if(full&&cpu.rate>.7&&BREAKERS.includes(sup.type)){
  const way=random(cpu)<cpu.rate*.4?breach(me,sup,{view,map,team,mates,foes,info,rects,wood}):null;
  if(way)Object.assign(out,{sup:1,fire:0,ax:way.x,ay:way.y});
  else if(wall.length&&out.sup===1&&!foes.some(f=>f.id===view.ball.o)&&!foes.some(f=>f.d<sup.range&&f.hp<=(sup.damage??0)))out.sup=0;
  else if(soccer&&out.sup===1&&!foes.some(f=>f.id===view.ball.o&&f.d<7)&&wrecks(me,sup,out.ax,out.ay,wood).some(w=>shelter(map,team,w)))out.sup=0;
 }
 const holder=foes.find(f=>f.ready&&view.ball?.o===f.id&&f.d<6),cage=holder??(close&&ratio(close)<.6?close:null);
 if(chance&&full&&sup.type==='frame'&&cage&&cage.d<6&&cage.d>2.4){out.sup=1;out.fire=0;const k=Math.min(1,sup.range/cage.d);out.ax=(cage.x-me.x)*k;out.ay=(cage.y-me.y)*k;}
 // 本気のCPUは、よけきれないウルトに防御のガジェットを合わせる。
 if(pro&&ready&&['guard','retire'].includes(gad)&&random(cpu)<pro*.8&&view.haz.some(h=>h.t!==team&&h.at-now<9&&h.at>=now&&(['lob','triangle'].includes(h.type)?dist(me,h)<h.r+.3:((me.x-h.x)*h.dx+(me.y-h.y)*h.dy)>0&&Math.abs((me.x-h.x)*-h.dy+(me.y-h.y)*h.dx)<h.r+.4)))out.gad=1;
 if(chance&&ready){
  const thief=close&&view.ball?.o===close.id;
  // 近接で段階をためてから、離れた相手には銃へ替えて使う。
  if(gad==='reroll'){const gun=me.fx&8192;if(close&&(gun?close.d<3.2||cpu.rate<1&&me.lv===0&&close.d<5:(me.lv>=2||cpu.rate>=1)&&close.d>3.8&&close.d<8))out.gad=1;}
  if(gad==='meal'&&ratio(me)<.6&&(!close||close.d>3.5)||gad==='cloak'&&(charge||ratio(me)<.6)&&close&&close.d>3.5&&close.d<8||gad==='guard'&&close&&close.d<2.6&&((me.gr??0)>1100||ratio(me)<.4&&me.gr>500)||gad==='pile'&&close&&close.d<5.5&&close.d>1.5&&ratio(me)>.35&&!view.piles.some(q=>q.by===me.id&&dist(q,me)<1.6))out.gad=1;
  if(gad==='relist'&&ratio(me)<.5&&me.ammo<2||gad==='shove'&&close&&close.d<2.2&&(thief||ratio(me)<.75)||gad==='retire'&&ratio(me)<.55&&(close&&close.d<5||view.haz.some(h=>h.t!==team&&dist(me,h)<2)))out.gad=1;
  // 残した皿と自分を結ぶ線に、敵か金庫が乗った時に呼び戻す。上手いほど枚数を待つ。
  if(gad==='recall'){const mine=view.plates.filter(q=>q.by===me.id&&!q.b),on=p=>mine.filter(q=>{const d=dist(q,me)||1,t=((p.x-me.x)*(q.x-me.x)+(p.y-me.y)*(q.y-me.y))/d;return t>0&&t<d+.3&&Math.abs((p.x-me.x)*(q.y-me.y)-(p.y-me.y)*(q.x-me.x))/d<.6;}).length,g=map.safes?.[1-team],need=cpu.rate>.8?2:1;
   if(foes.some(f=>f.ready&&(on(f)>=need||on(f)&&f.hp<=char.gadget.damage*on(f)))||g&&on({x:g.x+g.w/2,y:g.y+g.h/2})>=2)out.gad=1;}
 }
 return out;
}
export const metaOf=s=>({...(s.drill&&{drill:1}),id:s.id,mode:s.mode,size:s.size,mapId:s.mapId,players:s.players.map(p=>({id:p.id,name:p.name,team:p.team,char:p.char,cpu:p.cpu}))});
