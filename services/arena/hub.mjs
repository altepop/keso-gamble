// 対戦の中心。部屋・組み合わせ・支払いの通知・時計だけを持ち、通信のしかたを知らない。
// Node（server.mjs）と Cloudflare（services/arena-cloud）の両方から、同じものを使う。
import {randomBytes,randomInt,randomUUID} from 'node:crypto';
import {Room} from '../../arena/shared/room.js';
import {Duel,cleanRate} from '../../arena/shared/duel.js';
import {TICK,MODES,ticks} from '../../arena/shared/config.js';
import {ACTIVE,SUDDEN} from '../../arena/shared/pay.js';

const CODE='ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export function createHub({maxRooms=20,kp=null,pace=10000,newMatch=randomUUID,log=()=>{}}={}){
 const rooms=new Map(),waiting=[],stats={ticks:[],bytes:0};
 // 1人ぶんの支払い。倍率と金額はWorkerが決め、ここは「誰が・何で・どう終わったか」だけを伝える。
 // 始めてはやめるを繰り返してもD1へ書き続けないよう、同じ人の開始は10秒に1回まで。
 const say=(m,msg)=>m.send?.(msg),recent=new Map();
 const paced=s=>{const now=Date.now();for(const [k,at] of recent)if(now-at>=pace)recent.delete(k);if(recent.has(s))return false;recent.set(s,now);return true;};
 function begin(m,char,match){
  const p=m.kp={id:randomUUID()};p.started=paced(m.session)?kp.start({session:m.session,id:p.id,match,char}):Promise.reject(Error('pace'));
  p.started.then(r=>{p.mult=r.mult;say(m,{t:'kp'});},e=>{p.failed=true;say(m,{t:'kp',error:['session','char','pace'].includes(e.message)?e.message:'down'});});return p.started;
 }
 // 倍率は始まるまで画面へ送らない。時間が来るか、先に得点が入ったら、その場の全員に知らせて速報を出す。
 function sudden(room){
  const s=room.match;if(room.phase!=='play'||room.boosted)return;const lucky=room.members.filter(m=>m.kp?.mult>1&&!m.kp.done);if(!lucky.length)return;
  room.boostAt??=ticks(SUDDEN.from)+randomInt(ticks(SUDDEN.to-SUDDEN.from));if(s.tick-s.stopped<room.boostAt&&!s.score.some(Boolean))return;
  room.boosted=lucky[0].kp.mult;room.all({t:'boost',mult:room.boosted});for(const m of lucky)kp.boost?.({id:m.kp.id}).catch(()=>log('boost post failed',m.kp.id));
 }
 const settle=async(m,outcome)=>{const p=m.kp;if(!p||p.done)return;p.done=true;try{await p.started;}catch{return;}try{say(m,{t:'paid',...await kp.finish({id:p.id,outcome})});}catch{say(m,{t:'paid',error:'late'});}};
 const onStart=room=>{room.boosted=0;room.boostAt=null;const match=newMatch();if(kp)for(const m of room.members)if(m.session&&m.inMatch)begin(m,room.match.players.find(p=>p.id===m.id).char,match).catch(()=>{});};
 const onDone=(room,r)=>{for(const m of room.members)if(m.kp){
  const len=room.match.tick,team=room.teamOf(m),here=!!m.send||room.clock-m.gone<ticks(10);
  settle(m,r.void||!here?'quit':m.busy<len*ACTIVE?'idle':r.winner===null?'draw':r.winner===team?'win':'lose');}};
 const newRoom=(Kind=Room,extra={})=>{if(rooms.size>=maxRooms)return null;let id;do id=Array.from({length:5},()=>CODE[randomInt(CODE.length)]).join('');while(rooms.has(id));
  const o={...extra,onStart,onDone,seed:randomInt(2**30),onEmpty:()=>{rooms.delete(id);log('room closed',id);},onResult:x=>log('result',JSON.stringify({id:x.matchId,winner:x.winner,score:x.score,ticks:x.ticks,void:!!x.void}))},r=new Kind(id,o);
  rooms.set(id,r);log('room opened',id);wake();return r;};
 /** ws: send(text)・close(code,reason)・ready()・backlog() を持つ接続。受信と切断は、返した receive と closed へ渡す。 */
 function open(ws){
  let room=null,member=null,ticket=null,budget=120,at=Date.now();wake();
  const send=msg=>{if(!ws.ready())return;
   // 受信が追いつかない端末には古い状態を積まず、その回の写しを飛ばす。
   if(msg.t==='snap'&&ws.backlog()>65536)return;const text=JSON.stringify(msg);stats.bytes+=text.length;ws.send(text);};
  const timer=setTimeout(()=>{if(!member)ws.close(4000,'join timeout');},10000);
  const enter=(to,msg,token=null)=>{const m=to.join(send,{name:msg.name,rate:msg.rate,trio:msg.trio,token,newToken:randomBytes(16).toString('hex')});if(!m)return false;
   // 同じ席への二重接続は後から来た方を残す。
   room=to;member=m;if(kp&&typeof msg.session==='string')m.session=msg.session;m.replaced=()=>ws.close(4001,'replaced');if(m.kp?.mult&&!m.kp.done){send({t:'kp'});if(to.boosted)send({t:'boost',mult:to.boosted});}return true;};
  const quit=()=>{const i=waiting.indexOf(ticket);if(i>=0)waiting.splice(i,1);ticket=null;};
  const receive=raw=>{
   const now=Date.now();budget=Math.min(120,budget+(now-at)*.08);at=now;if(--budget<0){ws.close(4008,'too many messages');return;}
   let msg;try{msg=JSON.parse(raw);}catch{return;}
   if(member){room.receive(member,msg);return;}
   if(msg?.t==='ping'){send({t:'pong',c:msg.c});return;}
   if(msg?.t==='find'){
    // クロスプレイなしの人は、同じ種類の端末（PCどうし・スマホどうし）とだけ組む。端末の種類は自己申告。
    // 同じモードで待っている人のうち、レートが一番近い相手と組む。
    if(ticket||!Object.hasOwn(MODES,msg.mode??''))return;clearTimeout(timer);const rate=cleanRate(msg.rate),gap=w=>Math.abs(w.rate-rate),device=msg.device==='mouse'?'mouse':'touch',cross=msg.cross!==false,foe=waiting.filter(w=>w.mode===msg.mode&&(w.device===device||w.cross&&cross)&&w.open()).sort((a,b)=>gap(a)-gap(b))[0];
    if(!foe){ticket={mode:msg.mode,rate,device,cross,open:()=>ws.ready(),enter:to=>{ticket=null;return enter(to,msg);}};waiting.push(ticket);send({t:'wait'});return;}
    const duel=newRoom(Duel,{mode:msg.mode,humans:2});if(!duel){send({t:'error',code:'full'});return;}
    waiting.splice(waiting.indexOf(foe),1);foe.enter(duel);enter(duel,msg);return;
   }
   // KPの付くCPU戦。
   if(msg?.t==='solo'&&!ticket){if(!Object.hasOwn(MODES,msg.mode??''))return;const duel=newRoom(Duel,{mode:msg.mode,humans:1});if(!duel)send({t:'error',code:'full'});else enter(duel,msg);return;}
   if(msg?.t!=='join'||ticket)return;
   const code=typeof msg.room==='string'?msg.room.trim().toUpperCase():'';
   const to=code?rooms.get(code):newRoom();
   if(!to){send({t:'error',code:code?'no-room':'full'});return;}
   if(!enter(to,msg,typeof msg.token==='string'?msg.token:null))send({t:'error',code:'room-full'});
  };
  return {receive,closed:()=>{clearTimeout(timer);quit();if(member)room.drop(member,send);member=null;}};
 }
 // タイマーの誤差を溜めないよう、経過時間から回すべき回数を決める。部屋がない間は止める。
 let next=0,timer=null;
 function step(){
  timer=null;const now=performance.now();if(now-next>500)next=now;
  while(next<=now){const t=performance.now();for(const r of [...rooms.values()])try{r.tick();sudden(r);}catch(e){console.error('room failed',r.id,e);for(const m of r.members)settle(m,'void');r.all({t:'error',code:'crashed'});rooms.delete(r.id);}
   stats.ticks.push(performance.now()-t);if(stats.ticks.length>9000)stats.ticks.shift();next+=1000/TICK;}
  wake();
 }
 function wake(){if(timer||!rooms.size)return;const now=performance.now();if(now-next>500)next=now;timer=setTimeout(step,Math.max(1,next-now));}
 const close=async()=>{await Promise.race([Promise.all([...rooms.values()].flatMap(r=>r.phase==='play'?r.members.map(m=>settle(m,'void')):[])),new Promise(r=>setTimeout(r,4000))]);clearTimeout(timer);rooms.clear();};
 return {rooms,stats,open,close};
}
