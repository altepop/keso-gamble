// 1人で遊ぶKPつきのCPU戦。試合は端末の中で進むので、電波が悪くても遅れない。
// 端末は「どう操作したか」だけを送り、サーバーは同じ種から同じ試合をもう一度進めて、勝敗を自分で決める。
import {TICK} from './config.js';
import {Duel} from './duel.js';
import {NO_INPUT,cleanInput} from './sim.js';
import {cleanOrder} from './cpu.js';
/** 1回に送る操作の数と、サーバーが待つ長さ（コマ数）。 */
export const SOLO={chunk:TICK,ahead:TICK*10,patience:TICK*120,draft:TICK*60};
// 0の側へ切り捨てる。四捨五入だと長さが1をわずかに超え、受け取った側でもう一度縮められてずれる。
const r3=v=>Math.trunc(v*1000)/1000+0;
/** 送る形にそろえた操作。端末側も必ずこれを使い、両方の計算を同じにする。 */
export function plain(i){const shot=i.fire||i.sup;return {mx:r3(i.mx),my:r3(i.my),ax:shot?r3(i.ax):0,ay:shot?r3(i.ay):0,fire:i.fire,sup:i.sup,gad:i.gad};}
/** 同じ操作が続く所は回数だけにする。 */
export function pack(list){const out=[];let last='';for(const i of list){const a=[i.mx,i.my,i.ax,i.ay,i.fire,i.sup,i.gad],k=a.join();if(k===last&&typeof out.at(-1)==='number')out[out.length-1]++;else if(k===last)out.push(1);else out.push(a);last=k;}return out;}
export function unpack(raw,max=SOLO.chunk){
 const out=[];let last=null;if(!Array.isArray(raw))return out;
 for(const x of raw){if(Array.isArray(x)){const [mx,my,ax,ay,fire,sup,gad]=x;last=cleanInput({mx,my,ax,ay,fire,sup,gad});out.push(last);}else if(last&&Number.isSafeInteger(x)&&x>0)for(let n=Math.min(x,max-out.length);n>0;n--)out.push({...last});if(out.length>=max)break;}
 return out.slice(0,max);
}
/** 試合の今を表す1つの数。端末とサーバーの計算がずれたら、すぐ分かる。 */
export function mark(s){let h=s.tick|0;const add=v=>{h=Math.imul(h^Math.round(v*1e6),16777619);h^=h>>>13;};for(const p of s.players){add(p.x);add(p.y);add(p.hp);}if(s.ball){add(s.ball.x);add(s.ball.y);}add(s.score[0]*10+s.score[1]);return h>>>0;}

/** 端末側。1コマにつき必ず1つの操作を使い、全部を記録する。 */
export class SoloPlay extends Duel{
 constructor(id,o){super(id,{...o,humans:1});this.givenMap=o.map;this.log=[];this.marks=new Map();}
 take(m){const q=m.queue;while(q.length>2)this.merge(m);const x=q.shift();if(x)m.ack=x.s;const i=plain(x?.input??NO_INPUT);this.log.push(i);return i;}
 tick(){const n=this.log.length;super.tick();if(this.log.length>n&&this.log.length%SOLO.chunk===0)this.marks.set(this.log.length,mark(this.match));}
}
/** サーバー側。届いた操作の分だけ試合を進める。 */
export class SoloCheck extends Duel{
 constructor(id,o){super(id,{...o,humans:1});Object.assign(this,{wall:0,got:0,from:0,quietAt:0,box:[],now:NO_INPUT,left:false,odd:false});}
 take(m){const i=this.now;if(i.mx||i.my||i.fire||i.sup||i.gad)m.busy++;return i;}
 sendDraft(m){m.send?.({t:'solo',seed:this.seed,map:this.mapId});}
 // 端末が自分で進めているので、写しは送らない。
 sendStart(m){this.at(m);}
 snap(){}
 at(m){m.send?.({t:'at',n:this.got});}
 all(msg){if(!['stamp','end','lobby'].includes(msg.t))super.all(msg);}
 receive(m,msg){
  if(!msg||typeof msg!=='object')return;
  if(msg.t==='ping'){m.send?.({t:'pong',c:msg.c});return;}
  if(msg.t==='go'){if(this.phase!=='draft')return;const s=this.sides[0];if([0,1,2].includes(msg.i))s.lead=msg.i;if(Array.isArray(msg.orders))s.orders=s.trio.map((_,i)=>cleanOrder(msg.orders[i]));s.lock=true;this.from=this.quietAt=this.wall;this.launch();return;}
  if(this.phase!=='play')return;
  if(msg.t==='quit'){this.abandon();return;}
  if(msg.t!=='run'||!Number.isSafeInteger(msg.at))return;
  const have=this.got+this.box.length,skip=have-msg.at;if(skip<0){this.at(m);return;}
  const list=unpack(msg.in).slice(skip);if(!list.length)return;this.quietAt=this.wall;
  list[list.length-1]={...list.at(-1),sum:Number.isSafeInteger(msg.sum)?msg.sum:null};this.box.push(...list);this.work();
 }
 /** 電波が切れても席は空けない。届いた操作の続きを、CPUに代わらせずに待つ。 */
 drop(m,send){if(m.send!==send)return;m.send=null;if(this.phase==='result'){this.members=[];this.onEmpty(this);}}
 finish(result){for(const m of this.members)m.gone=this.clock;super.finish(result);}
 /** 実際に過ぎた時間より先へは進めない。一度に進めすぎて、ほかの部屋を待たせることもしない。 */
 work(){
  for(let n=0;n<60&&this.phase==='play'&&this.box.length&&this.got<this.wall-this.from+SOLO.ahead;n++){
   const {sum,...i}=this.box.shift(),s=this.match;this.now=i;this.got++;this.lastHuman=this.clock;super.tick();
   if(sum!=null&&sum!==mark(s))this.odd=true;
  }
  const m=this.members[0];if(m&&this.phase==='play'&&this.got-(this.told??0)>=SOLO.chunk){this.told=this.got;this.at(m);}
 }
 tick(){
  this.wall++;
  if(this.phase==='play'){this.work();if(this.phase==='play'&&this.wall-this.quietAt>SOLO.patience)this.abandon();return;}
  if(this.phase==='draft'&&this.wall>SOLO.draft){this.members=[];this.onEmpty(this);return;}
  if(!this.members.some(m=>m.send)&&++this.alone>SOLO.draft){this.members=[];this.onEmpty(this);}
 }
 alone=0;
 /** 途中でやめた。負けとして数える。 */
 abandon(){this.left=true;this.finish({matchId:this.match.id,void:true,reason:'left'});}
}
