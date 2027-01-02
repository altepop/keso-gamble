// 1部屋の席・準備・試合・再戦。通信方式に依存しない（送信関数を受け取るだけ）。
import {TICK,ticks,CHARS,CHAR_IDS,MODES,mapAt} from './config.js';
import {createMatch,step,lateMove,viewFor,eventsFor,resultOf,cleanInput,NO_INPUT} from './sim.js';
import {createCpu,think,metaOf,LEVELS} from './cpu.js';

/** 試合中のスタンプ。番号だけを送る。絵は画面側の STAMPS と同じ順。 */
export const STAMPS={count:6,every:ticks(2)},[LAUGH,CRY,ANGRY,GOOD,WOW,SORRY]=[0,1,2,3,4,5];
export const LIMITS={members:10,queue:16,spare:1,late:12,cpuAfter:ticks(3),voidAfter:ticks(30),voteFor:ticks(15),lobbyGrace:ticks(60)};
const cleanName=v=>(String(v??'').replace(/[\p{C}<>]/gu,'').trim().slice(0,12))||'ゲスト';

export class Room{
 constructor(id,{seed=1,onEmpty=()=>{},onResult=()=>{},onStart=()=>{},onDone=()=>{}}={}){
  Object.assign(this,{id,seed,onEmpty,onResult,onStart,onDone,members:[],phase:'lobby',clock:0,chatty:true,later:[],serial:0,nextMember:1,match:null,cpus:{},records:{},pairs:{},result:null,votes:{},
   config:{mode:'ball',size:3,level:'normal'},emptySince:null});
 }
 get host(){return this.members.filter(m=>m.send).sort((a,b)=>a.joined-b.joined)[0]?.id??null;}
 /** token が一致すれば元の席へ戻る。 */
 join(send,{name,token,newToken}){
  let m=token&&this.members.find(x=>x.token===token);
  if(m){const old=m.replaced;m.send=send;m.gone=null;m.queue=[];old?.();}
  else{
   if(this.members.length>=LIMITS.members)return null;
   m={id:this.nextMember++,token:newToken,name:cleanName(name),send,joined:this.clock,team:null,char:CHAR_IDS[(this.nextMember-2)%CHAR_IDS.length],ready:false,device:'',queue:[],ack:0,owe:0,gone:null,waited:0,inMatch:false};
   this.members.push(m);
  }
  this.emptySince=null;
  send({t:'welcome',id:m.id,token:m.token,room:this.id});this.lobby();
  if(this.match&&this.phase==='play'){m.ack=0;this.sendStart(m);}
  if(this.phase==='result')m.send({t:'end',result:this.result});
  return m;
 }
 drop(m,send){if(m.send!==send)return;m.send=null;m.gone=this.clock;m.queue=[];m.owe=0;m.ready=false;
  if(!m.inMatch)this.remove(m);else this.lobby();if(!this.members.some(x=>x.send))this.emptySince=this.clock;}
 remove(m){this.members=this.members.filter(x=>x!==m);delete this.votes[m.id];this.lobby();if(!this.members.length)this.onEmpty(this);}
 all(msg){for(const m of this.members)m.send?.(msg);}
 lobby(){this.all({t:'lobby',room:this.id,phase:this.phase,host:this.host,config:this.config,votes:this.votes,voteEnd:this.voteEnd?Math.max(0,this.voteEnd-this.clock)/TICK:null,
  members:this.members.map(m=>({id:m.id,name:m.name,team:m.team,char:m.char,ready:m.ready,device:m.device,online:!!m.send,playing:m.inMatch}))});}
 /** 一番古い操作を1つ取り出す。撃つ操作は次へ引き継ぐ。 */
 merge(m){const o=m.queue.shift().input,n=m.queue[0].input;if(o.gad)n.gad=1;for(const k of ['fire','sup'])if(o[k]&&!n[k]){n[k]=o[k];n.ax=o.ax;n.ay=o.ay;}return o;}
 /** この回に使う操作。届いていなければその場で待ち、遅れて届いた移動は、待った回数（最大0.4秒）までまとめて進める。 */
 take(m,p){
  const q=m.queue;if(!q.length){m.owe=Math.min(LIMITS.late,(m.owe??0)+1);return NO_INPUT;}
  while(q.length>1&&m.owe>0){lateMove(this.match,p,this.merge(m));m.owe--;}
  // 待った分を超えて溜まった操作は、遅れになるだけなので詰める。
  while(q.length>LIMITS.spare)this.merge(m);
  const {s,input:i}=q.shift();m.ack=s;if(i.mx||i.my||i.fire||i.sup||i.gad)m.busy++;return i;
 }
 receive(m,msg){
  if(!msg||typeof msg!=='object')return;
  if(msg.t==='in'){
   if(!m.inMatch||this.phase!=='play'||!Number.isSafeInteger(msg.s)||msg.s<=(m.queue.at(-1)?.s??m.ack))return;
   m.queue.push({s:msg.s,input:cleanInput(msg)});
   while(m.queue.length>LIMITS.queue)this.merge(m);
   return;
  }
  if(msg.t==='ping'){m.send?.({t:'pong',c:msg.c});return;}
  if(msg.t==='stamp'){if(this.chatty&&m.inMatch&&this.phase==='play'&&Number.isSafeInteger(msg.i)&&msg.i>=0&&msg.i<STAMPS.count&&this.clock>=(m.stampAt??0)){m.stampAt=this.clock+STAMPS.every;this.all({t:'stamp',id:m.id,i:msg.i});}return;}
  if(msg.t==='seat'&&this.phase!=='play'){
   if(Object.hasOwn(CHARS,msg.char))m.char=msg.char;
   if([0,1,null].includes(msg.team))m.team=msg.team;
   if(typeof msg.ready==='boolean')m.ready=msg.ready;
   if(['touch','mouse'].includes(msg.device))m.device=msg.device;
   if(msg.name!==undefined)m.name=cleanName(msg.name);
   this.lobby();return;
  }
  if(msg.t==='vote'&&this.phase==='result'){
   if(msg.v==='leave'){m.inMatch=false;m.ready=false;this.votes[m.id]='leave';}
   else if(msg.v==='same'||msg.v==='mix'){this.votes[m.id]=msg.v;m.ready=true;}
   this.lobby();this.tally();return;
  }
  if(m.id!==this.host)return;
  if(msg.t==='config'&&this.phase!=='play'){
   if(Object.hasOwn(MODES,msg.mode??''))this.config.mode=msg.mode;
   if([1,2,3].includes(msg.size))this.config.size=msg.size;
   if(Object.hasOwn(LEVELS,msg.level??''))this.config.level=msg.level;
   this.lobby();
  }else if(msg.t==='start'&&this.phase!=='play')this.start();
 }
 rate(m){const r=this.records[m.id];return !r||r.n<5?.5:r.w/r.n;}
 /** 人数差 → 勝率差 → 同じ組み合わせの回数、の順で最も小さい分け方。希望チームは守る。 */
 split(list,size,fixed=true){
  let best=null;const n=list.length;
  for(let bits=0;bits<1<<n;bits++){
   const team=list.map((_,i)=>bits>>i&1),c1=team.reduce((a,b)=>a+b,0),c0=n-c1;if(c0>size||c1>size)continue;
   const wish=fixed?list.filter((m,i)=>m.team!==null&&m.team!==team[i]).length:0;
   const mean=t=>{const g=list.filter((_,i)=>team[i]===t);return g.length?g.reduce((a,m)=>a+this.rate(m),0)/g.length:.5;};
   let repeat=0;for(let i=0;i<n;i++)for(let j=0;j<i;j++)if(team[i]===team[j])repeat+=this.pairs[`${list[j].id}-${list[i].id}`]??0;
   const score=[wish,Math.abs(c0-c1),Math.round(Math.abs(mean(0)-mean(1))*1000),repeat];
   const d=best?score.findIndex((v,i)=>v!==best.score[i]):0;if(!best||d>=0&&score[d]<best.score[d])best={score,team};
  }
  return best.team;
 }
 /** 同じ組で重ならず、試合ごとに顔ぶれが変わるように選ぶ。 */
 pickCpu(team,salt){const order=CHAR_IDS.map((_,i)=>CHAR_IDS[(i+this.seed+this.serial*2+salt)%CHAR_IDS.length]);return order.find(c=>!team.some(s=>s.char===c))??order[0];}
 start({teams=null}={}){
  const size=this.config.size,ready=this.members.filter(m=>m.send&&(m.ready||m.id===this.host||teams?.has(m.id)));
  // 待った回数の多い人から席に着く。
  const list=ready.sort((a,b)=>b.waited-a.waited||a.joined-b.joined).slice(0,size*2);if(!list.length)return false;
  const team=teams&&list.every(m=>teams.has(m.id))?list.map(m=>teams.get(m.id)):this.split(list,size);
  const seats=list.map((m,i)=>({id:m.id,name:m.name,team:team[i],char:m.char,cpu:false}));
  for(const t of [0,1])for(let i=seats.filter(s=>s.team===t).length;i<size;i++)
   seats.push({id:1000+t*10+i,name:'CPU'+(t*size+i+1),team:t,char:this.pickCpu(seats.filter(s=>s.team===t),t*3+i),cpu:true});
  for(const m of this.members){m.inMatch=list.includes(m);if(m.inMatch)m.waited=0;else if(m.ready)m.waited++;}
  for(let i=0;i<list.length;i++)for(let j=0;j<i;j++){const k=[list[i].id,list[j].id].sort((a,b)=>a-b).join('-');this.pairs[k]=team[i]===team[j]?(this.pairs[k]??0)+1:0;}
  return this.begin(seats,size,this.config.level);
 }
 /** 決まった席で試合を始める。 */
 begin(seats,size,level,orders=[{},{}]){
  for(const m of this.members){m.queue=[];m.ack=0;m.owe=0;m.busy=0;}
  this.serial++;const seed=(this.seed*7919+this.serial*104729)|0;
  this.match=createMatch({seats,size,mode:this.config.mode,map:this.mapId??mapAt(this.config.mode,Date.now()),seed,id:`${this.id}-${this.serial}`});this.meta=metaOf(this.match);
  this.cpus=Object.fromEntries(seats.map(s=>[s.id,createCpu(seed^s.id*7907,level,orders[s.team])]));
  this.phase='play';this.later=[];this.result=null;this.votes={};this.voteEnd=null;this.pending=[];this.lastHuman=this.clock;
  this.lobby();for(const m of this.members)this.sendStart(m);this.onStart(this);return true;
 }
 cpuInput(p){return think(this.cpus[p.id],this.meta,viewFor(this.match,p.team,p.id),p.id);}
 /** 1コマ進めた直後に呼ぶ。ふだんは、CPUが得点や撃破のあとにたまにスタンプを出す。 */
 after(){
  if(!this.chatty)return;const s=this.match,cpu=p=>p&&!this.members.some(m=>m.id===p.id&&m.inMatch),odds=n=>(s.tick*7919+s.seed>>>3)%100<n,say=(p,i,wait)=>{if(cpu(p)&&this.later.length<2)this.later.push({at:this.clock+ticks(wait),id:p.id,i});};
  for(const e of s.events){
   if(e.type==='goal'){say(s.players.find(p=>p.team===e.team&&p.id!==e.id),GOOD,.7);say(s.players.find(p=>p.team!==e.team&&cpu(p)),odds(50)?CRY:WOW,1.1);}
   else if(e.type==='down'&&odds(20))say(s.players.find(p=>p.id===e.by),LAUGH,.6);
  }
  this.later=this.later.filter(x=>{if(this.clock<x.at)return true;this.all({t:'stamp',id:x.id,i:x.i});return false;});
 }
 teamOf(m){return this.match.players.find(p=>p.id===m.id)?.team??0;}
 sendStart(m){m.send?.({t:'start',meta:this.meta,team:this.teamOf(m),me:m.inMatch?m.id:null});this.snap(m,true);}
 snap(m,full=false){if(!m.send||!this.match)return;const team=this.teamOf(m),e=full?[]:this.pending.flatMap(x=>x[team]);
  m.send({t:'snap',ack:m.ack,v:viewFor(this.match,team,m.id),e});}
 /** 毎秒30回呼ぶ。 */
 tick(){
  this.clock++;
  if(this.phase!=='play'){
   if(this.phase==='result'&&this.voteEnd&&this.clock>=this.voteEnd)this.toLobby();
   if(this.emptySince!==null&&this.clock-this.emptySince>LIMITS.lobbyGrace){this.members=[];this.onEmpty(this);}
   return;
  }
  const s=this.match,inputs={};
  for(const p of s.players){
   const m=this.members.find(x=>x.id===p.id&&x.inMatch);
   if(!m||m.gone!==null&&this.clock-m.gone>=LIMITS.cpuAfter){inputs[p.id]=this.cpuInput(p);continue;}
   inputs[p.id]=this.take(m,p);
  }
  step(s,inputs);this.after();
  if(this.members.some(m=>m.inMatch&&m.send))this.lastHuman=this.clock;
  if(s.events.length)this.pending.push([eventsFor(s,0),eventsFor(s,1)]);
  if(s.tick%2===0||s.phase==='end'){for(const m of this.members)this.snap(m);this.pending=[];}
  if(this.clock-this.lastHuman>=LIMITS.voidAfter){this.finish({matchId:s.id,void:true,reason:'disconnected'});return;}
  if(s.phase==='end')this.finish(resultOf(s));
 }
 finish(result){
  this.onDone(this,result);
  this.phase='result';this.result=result;this.voteEnd=this.clock+LIMITS.voteFor;this.votes={};
  // CPU 混成と引き分けは勝率に含めない。
  if(!result.void&&result.winner!==null&&result.players.every(p=>!p.cpu))for(const p of result.players){const r=this.records[p.id]??={n:0,w:0};r.n++;r.w+=p.team===result.winner?1:0;}
  this.lastTeams=new Map(this.match.players.filter(p=>!p.cpu).map(p=>[p.id,p.team]));
  for(const m of this.members){m.ready=false;if(!m.send)m.inMatch=false;}
  this.members=this.members.filter(m=>m.send);
  this.onResult(result);this.all({t:'end',result});this.lobby();
  if(!this.members.length)this.onEmpty(this);
 }
 tally(){
  const live=this.members.filter(m=>m.send&&this.lastTeams.has(m.id)),v=live.map(m=>this.votes[m.id]);
  if(!live.length||v.some(x=>!x)||v.includes('leave'))return;
  // 全員一致の再戦は陣地だけ入れ替える。混ぜたい人がいれば再編する。
  if(v.every(x=>x==='same'))this.start({teams:new Map(live.map(m=>[m.id,1-this.lastTeams.get(m.id)]))});
  else{const wish=live.map(m=>[m,m.team]);for(const m of live)m.team=null;this.start();for(const [m,t] of wish)m.team=t;}
 }
 toLobby(){this.phase='lobby';this.voteEnd=null;this.result=null;for(const m of this.members){m.inMatch=false;if(!['same','mix'].includes(this.votes[m.id]))m.ready=false;}this.votes={};this.lobby();}
}
