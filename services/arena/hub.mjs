// 対戦の中心。部屋・組み合わせ・支払いの通知・時計だけを持ち、通信のしかたを知らない。
// Node（server.mjs）と Cloudflare（services/arena-cloud）の両方から、同じものを使う。
import {randomBytes,randomInt,randomUUID} from 'node:crypto';
import {Room} from '../../arena/shared/room.js';
import {Duel,cleanRate} from '../../arena/shared/duel.js';
import {SoloCheck} from '../../arena/shared/solo.js';
import {TICK,MODES,RULE_VERSION,ticks} from '../../arena/shared/config.js';
import {skillOf} from '../../arena/shared/rating.js';
import {ACTIVE,SUDDEN} from '../../arena/shared/pay.js';
import {createWatch} from './watch.mjs';

const CODE='ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export function createHub({maxRooms=20,kp=null,tracks=null,pace=10000,newMatch=randomUUID,log=()=>{}}={}){
 const rooms=new Map(),waiting=[],stats={ticks:[],bytes:0},watch=createWatch({rooms,log});
 // 1人ぶんの支払い。倍率と金額はWorkerが決め、ここは「誰が・何で・どう終わったか」だけを伝える。
 // 始めてはやめるを繰り返してもD1へ書き続けないよう、同じ人の開始は10秒に1回まで。
 const say=(m,msg)=>m.send?.(msg),recent=new Map(),ending=new Map(),active=new Map();
 /** 着ているスキンを、その場の全員に見せる。味方のCPUにも着せる。仲間が一緒の時は自分だけ。 */
 function dress(room,m,wear){
  const me=wear&&room.meta.players.find(p=>p.id===m.id);if(!me)return;const alone=!room.members.some(x=>x!==m&&x.inMatch&&room.teamOf(x)===me.team),on={};
  for(const p of room.meta.players)if((p===me||alone&&p.cpu&&p.team===me.team)&&wear[p.char])on[p.id]=p.skin=wear[p.char];if(Object.keys(on).length)room.all({t:'dress',on});
 }
 const paced=s=>{const now=Date.now();for(const [k,at] of recent)if(now-at>=pace)recent.delete(k);if(recent.has(s))return false;recent.set(s,now);return true;};
 function begin(room,m,char,match){
  // 前の試合の終了が届く前に次を始めると、前の試合が途中離脱として閉じられてしまう。必ず終わりを待ってから始める。
  const p=m.kp={id:randomUUID()},meta=room.meta,go=paced(m.session);
  // 別の部屋に残してきた試合は、ここで途中離脱として数える。次を始めれば負けが消える抜け道を作らない。
  if(go){const old=active.get(m.session);if(old&&old.m!==m)settle(old.m,'quit',{mode:old.room.match.mode,foe:foeOf(old.room,old.m)});active.set(m.session,{room,m});}
  p.started=go?Promise.resolve(ending.get(m.session)).then(()=>kp.start({session:m.session,id:p.id,match,char})):Promise.reject(Error('pace'));
  p.started.then(r=>{p.mult=r.mult;say(m,{t:'kp'});if(room.meta===meta)dress(room,m,r.wear);},e=>{p.failed=true;say(m,{t:'kp',error:['session','char','pace'].includes(e.message)?e.message:'down'});});return p.started;
 }
 // 倍率は始まるまで画面へ送らない。時間が来るか、先に得点が入ったら、その場の全員に知らせて速報を出す。
 function sudden(room){
  const s=room.match;if(room.phase!=='play'||room.boosted)return;const lucky=room.members.filter(m=>m.kp?.mult>1&&!m.kp.done);if(!lucky.length)return;
  room.boostAt??=ticks(SUDDEN.from)+randomInt(ticks(SUDDEN.to-SUDDEN.from));if(s.tick-s.stopped<room.boostAt&&!s.score.some(Boolean))return;
  room.boosted=lucky[0].kp.mult;room.all({t:'boost',mult:room.boosted});for(const m of lucky)kp.boost?.({id:m.kp.id}).catch(()=>log('boost post failed',m.kp.id));
 }
 const settle=(m,outcome,about={})=>{const p=m.kp;if(!p||p.done)return;p.done=true;if(active.get(m.session)?.m===m)active.delete(m.session);
  const job=(async()=>{try{await p.started;}catch{return;}try{say(m,{t:'paid',...await kp.finish({id:p.id,outcome,...about})});}catch{say(m,{t:'paid',error:'late'});}})();
  ending.set(m.session,job);job.then(()=>{if(ending.get(m.session)===job)ending.delete(m.session);});return job;};
 /** トロフィーの増え方に使う、相手の強さ。 */
 const foeOf=(room,m)=>{const team=room.teamOf(m);if(room.match.players.some(p=>p.team!==team&&!p.cpu))return 'human';if(!room.sides)return room.config.level;if(room.sides[1].cpu&&room.foeSkill()>1)return 'hard';const k=skillOf(room.sides[1-team].rate);return k<.34?'easy':k<.8?'normal':'hard';};
 const onStart=room=>{room.boosted=0;room.boostAt=null;const match=newMatch();if(kp)for(const m of room.members)if(m.session&&m.inMatch)begin(room,m,room.match.players.find(p=>p.id===m.id).char,match).catch(()=>{});else if(m.look&&m.inMatch){const meta=room.meta;kp.look({session:m.look}).then(r=>{if(room.meta===meta)dress(room,m,r.wear);},()=>{});}watch.begun();};
 const onDone=(room,r)=>{watch.ended(room,r);for(const m of room.members)if(m.kp||tracks&&m.inMatch){
  if(room.odd)log('solo mismatch',room.id);const len=room.match.tick,team=room.teamOf(m),here=!room.left&&(!!m.send||room.clock-m.gone<ticks(10));
  const outcome=!here?'quit':r.void?'void':m.busy<len*ACTIVE?'idle':r.winner===null?'draw':r.winner===team?'win':'lose',foe=foeOf(room,m);
  if(m.inMatch)tracks?.finish(room,m.id,outcome,foe);if(m.kp)settle(m,outcome,{mode:room.match.mode,foe});}};
 const newRoom=(Kind=Room,extra={})=>{if(rooms.size>=maxRooms)return null;let id;do id=Array.from({length:5},()=>CODE[randomInt(CODE.length)]).join('');while(rooms.has(id));
  const o={...extra,onStart,onDone,seed:randomInt(2**30),onEmpty:()=>{rooms.delete(id);log('room closed',id);},onResult:x=>log('result',JSON.stringify({id:x.matchId,winner:x.winner,score:x.score,ticks:x.ticks,void:!!x.void}))},r=new Kind(id,o),after=r.after.bind(r),all=r.all.bind(r);r.after=()=>{after();tracks?.watch(r);watch.take(r);};r.all=msg=>{all(msg);watch.note(r,msg);};
  rooms.set(id,r);log('room opened',id);wake();return r;};
 /** ws: send(text)・close(code,reason)・ready()・backlog() を持つ接続。受信と切断は、返した receive と closed へ渡す。 */
 function open(ws){
  let room=null,member=null,ticket=null,viewer=null,budget=120,at=Date.now();wake();
  const send=msg=>{if(!ws.ready())return;
   // 受信が追いつかない端末には古い状態を積まず、その回の写しを飛ばす。
   if(msg.t==='snap'&&ws.backlog()>65536)return;const text=JSON.stringify(msg);stats.bytes+=text.length;ws.send(text);};
  let timer=setTimeout(()=>{if(!member)ws.close(4000,'join timeout');},10000);
  const enter=(to,msg,token=null)=>{const m=to.join(send,{name:msg.name,rate:msg.rate,trio:msg.trio,cups:msg.cups,orders:msg.orders,token,newToken:randomBytes(16).toString('hex')});if(!m)return false;
   // 同じ席への二重接続は後から来た方を残す。
   room=to;member=m;if(kp&&typeof msg.session==='string')m.session=msg.session;if(kp?.look&&typeof msg.look==='string')m.look=msg.look;m.replaced=()=>ws.close(4001,'replaced');if(m.kp?.mult&&!m.kp.done){send({t:'kp'});if(to.boosted)send({t:'boost',mult:to.boosted});}return true;};
  const quit=()=>{const i=waiting.indexOf(ticket);if(i>=0)waiting.splice(i,1);ticket=null;};
  const receive=raw=>{
   const now=Date.now();budget=Math.min(120,budget+(now-at)*.08);at=now;if(--budget<0){ws.close(4008,'too many messages');return;}
   let msg;try{msg=JSON.parse(raw);}catch{return;}
   if(member){room.receive(member,msg);return;}
   if(msg?.t==='ping'){send({t:'pong',c:msg.c});return;}
   // 観戦。一覧を見ている間は数秒ごとに聞き直す。聞かなくなった接続は閉じる。
   if((msg?.t==='live'||msg?.t==='watch')&&!ticket){
    clearTimeout(timer);viewer??={send,close:()=>ws.close(4000,'watch timeout')};
    const no=msg.t==='watch'?watch.start(viewer,msg.id,msg.who):(watch.drop(viewer),null);if(no)send({t:'nowatch',code:no});
    if(msg.t==='live'||no){timer=setTimeout(()=>ws.close(4000,'watch timeout'),20000);send({t:'live',list:watch.list()});}wake();return;}
   if(viewer)return;
   if(msg?.t==='find'){
    // クロスプレイなしの人は、同じ種類の端末（PCどうし・スマホどうし）とだけ組む。端末の種類は自己申告。
    // 同じモードで待っている人のうち、レートが一番近い相手と組む。
    if(ticket||!Object.hasOwn(MODES,msg.mode??''))return;clearTimeout(timer);const rate=cleanRate(msg.rate),gap=w=>Math.abs(w.rate-rate),device=msg.device==='mouse'?'mouse':'touch',cross=msg.cross!==false,foe=waiting.filter(w=>w.mode===msg.mode&&(w.device===device||w.cross&&cross)&&w.open()).sort((a,b)=>gap(a)-gap(b))[0];
    if(!foe){ticket={mode:msg.mode,rate,device,cross,open:()=>ws.ready(),enter:to=>{ticket=null;return enter(to,msg);}};waiting.push(ticket);send({t:'wait'});return;}
    const duel=newRoom(Duel,{mode:msg.mode,humans:2});if(!duel){send({t:'error',code:'full'});return;}
    waiting.splice(waiting.indexOf(foe),1);foe.enter(duel);enter(duel,msg);return;
   }
   // KPの付くCPU戦。
   if(msg?.t==='solo'&&!ticket){if(!Object.hasOwn(MODES,msg.mode??''))return;
    // here: 試合を端末の中で進める人。規則の版が違うと同じ試合にならない。
    if(msg.here===true&&msg.v!==RULE_VERSION){send({t:'error',code:'old'});return;}
    const duel=newRoom(msg.here===true?SoloCheck:Duel,{mode:msg.mode,humans:1});if(!duel)send({t:'error',code:'full'});else enter(duel,msg);return;}
   if(msg?.t!=='join'||ticket)return;
   const code=typeof msg.room==='string'?msg.room.trim().toUpperCase():'';
   const to=code?rooms.get(code):newRoom();
   if(!to){send({t:'error',code:code?'no-room':'full'});return;}
   if(!enter(to,msg,typeof msg.token==='string'?msg.token:null))send({t:'error',code:'room-full'});
  };
  return {receive,closed:()=>{clearTimeout(timer);quit();if(viewer)watch.drop(viewer);if(member)room.drop(member,send);member=null;}};
 }
 // タイマーの誤差を溜めないよう、経過時間から回すべき回数を決める。部屋がない間は止める。
 let next=0,timer=null;
 function step(){
  timer=null;const now=performance.now();if(now-next>500)next=now;
  while(next<=now){const t=performance.now();for(const r of [...rooms.values()])try{r.tick();sudden(r);}catch(e){console.error('room failed',r.id,e);for(const m of r.members)settle(m,'void');r.all({t:'error',code:'crashed'});watch.lost(r);rooms.delete(r.id);}watch.tick();
   stats.ticks.push(performance.now()-t);if(stats.ticks.length>9000)stats.ticks.shift();next+=1000/TICK;}
  wake();
 }
 function wake(){if(timer||!rooms.size&&!watch.busy)return;const now=performance.now();if(now-next>500)next=now;timer=setTimeout(step,Math.max(1,next-now));}
 const close=async()=>{await Promise.race([Promise.all([...rooms.values()].flatMap(r=>r.phase==='play'?r.members.map(m=>settle(m,'void')):[])),new Promise(r=>setTimeout(r,4000))]);clearTimeout(timer);rooms.clear();watch.clear();};
 return {rooms,stats,open,close};
}
