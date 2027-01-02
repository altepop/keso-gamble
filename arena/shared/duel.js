// 1対1のレート戦。1人が3キャラを連れて来て、相手の3人を見てから15秒で自分が動かす1人を選ぶ。残り2人はCPU。
import {ticks,TICK,CHARS,CHAR_IDS,MODES,mapAt} from './config.js';
import {Room} from './room.js';
import {createCpu,cleanOrder} from './cpu.js';
import {START,foeSkill,cpuRate} from './rating.js';
import {ROAD} from './roster.js';
/** 味方のCPUは、相手の強さに関係なくいつも頼れる強さにする。レートに合わせて変わるのは相手だけ。 */
export const PICK=15,MATE_SKILL=1;
/** 知らないキャラと重複を除き、足りない分を埋めて必ず3人にする。 */
export function cleanTrio(v){const t=[...new Set(Array.isArray(v)?v:[])].filter(c=>typeof c==='string'&&Object.hasOwn(CHARS,c)).slice(0,3);for(const c of ROAD)if(t.length<3&&!t.includes(c))t.push(c);return t;}
export const cleanRate=v=>Number.isSafeInteger(v)&&v>=0&&v<=9999?v:START;
const cleanCup=v=>Number.isSafeInteger(v)&&v>0?v:0;
export class Duel extends Room{
 /** humans: 1ならCPU戦、2なら対人戦。 */
 constructor(id,{mode='ball',humans=2,...o}={}){super(id,o);Object.assign(this,{humans,sides:[null,null],draftEnd:null});Object.assign(this.config,{mode:Object.hasOwn(MODES,mode)?mode:'ball',size:3});}
 join(send,o){
  const known=o.token&&this.members.some(m=>m.token===o.token);if(!known&&(this.members.length>=this.humans||this.phase!=='lobby'))return null;
  const m=super.join(send,o);if(known){if(this.phase==='draft')this.sendDraft(m);return m;}
  const t=this.members.length-1;m.team=t;m.inMatch=true;this.sides[t]={id:m.id,name:m.name,rate:cleanRate(o.rate),trio:cleanTrio(o.trio),cups:o.cups&&typeof o.cups==='object'?o.cups:{},lead:0,lock:false,cpu:false};this.sides[t].orders=this.sides[t].trio.map(c=>cleanOrder(o.orders?.[c]));
  if(this.members.length===this.humans)this.draft();return m;
 }
 // 部屋の一覧は使わない。
 lobby(){}
 draft(){
  if(!this.sides[1]){let r=Math.abs(this.seed*48271%2147483647);const bag=[...CHAR_IDS],trio=Array.from({length:3},()=>{r=r*48271%2147483647;return bag.splice(r%bag.length,1)[0];});this.sides[1]={id:null,name:'CPUチーム',rate:cpuRate(this.sides[0].rate),trio,lead:0,lock:true,cpu:true};}
  // 選ぶ画面で見せたマップのまま始める。入れ替わりの時刻をまたいでも変えない。
  this.mapId=this.givenMap??mapAt(this.config.mode,Date.now());this.phase='draft';this.draftEnd=this.clock+ticks(PICK);for(const m of this.members)this.sendDraft(m);
 }
 /** 相手が誰を動かすかは、始まるまで知らせない。決め終わったことだけ伝える。 */
 sendDraft(m){m.send?.({t:'draft',mode:this.config.mode,mapId:this.mapId,team:m.team,left:Math.max(0,this.draftEnd-this.clock)/TICK,sides:this.sides.map((s,t)=>({name:s.name,rate:s.rate,cpu:s.cpu,trio:s.trio,lock:s.lock,...(t===m.team&&{lead:s.lead,orders:s.orders})}))});}
 receive(m,msg){
  if(!msg||typeof msg!=='object')return;
  if(msg.t==='in'||msg.t==='ping'||msg.t==='stamp'){super.receive(m,msg);return;}
  const s=this.sides[m.team];if(this.phase!=='draft'||s.lock)return;
  if(msg.t==='order'&&[0,1,2].includes(msg.i)){s.orders[msg.i]=cleanOrder(msg.v);this.sendDraft(m);return;}
  if(msg.t!=='lead')return;
  if([0,1,2].includes(msg.i))s.lead=msg.i;if(msg.lock===true)s.lock=true;for(const x of this.members)this.sendDraft(x);
 }
 tick(){if(this.phase!=='draft'){super.tick();return;}this.clock++;if(this.clock>=this.draftEnd||this.sides.every(s=>s.lock))this.launch();}
 launch(){
  const orders=[{},{}],seats=this.sides.flatMap((s,t)=>{s.trio.filter((_,i)=>i!==s.lead).forEach((c,i)=>{orders[t][1000+t*10+i+1]=s.orders?.[s.trio.indexOf(c)]??'auto';});const order=[s.trio[s.lead],...s.trio.filter((_,i)=>i!==s.lead)];return order.map((char,i)=>i===0&&!s.cpu?{id:s.id,name:s.name,team:t,char,cpu:false}:{id:1000+t*10+i,name:'CPU'+CHARS[char].name,team:t,char,cpu:true});});
  // 相手が本気の時は、味方のCPUも半分だけ本気にする。
  const foe=this.sides[1].cpu?this.foeSkill():1;this.begin(seats,3,MATE_SKILL+Math.max(0,foe-1)/2,orders);
  if(this.sides[1].cpu)for(const s of seats)if(s.team===1)this.cpus[s.id]=createCpu((this.seed*7919+s.id*7907)|0,foe);
 }
 /** 相手のCPUの強さ。操作するキャラのトロフィーも見る。 */
 foeSkill(){const s=this.sides[0];return foeSkill(s.rate,cleanCup(s.cups?.[s.trio[s.lead]]));}
 finish(result){super.finish(result);this.voteEnd=null;if(!this.members.some(m=>m.send))this.emptySince??=this.clock;}
}
