// KESO ARENA の対戦サーバー。部屋はメモリだけに置く。KPは、設定した時だけ試合の開始と終了をWorkerへ伝える。
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {randomBytes,randomInt,randomUUID} from 'node:crypto';
import {extname,resolve,sep} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {WebSocketServer} from 'ws';
import {Room} from '../../arena/shared/room.js';
import {Duel,cleanRate} from '../../arena/shared/duel.js';
import {TICK,MODES,ticks} from '../../arena/shared/config.js';
import {ACTIVE,SUDDEN} from '../../arena/shared/pay.js';
import {createKp} from './kp.mjs';

const ROOT=resolve(fileURLToPath(new URL('../../arena/',import.meta.url)));
const TYPES={'.png':'image/png','.webmanifest':'application/manifest+json','.woff2':'font/woff2','.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8'};
const CODE='ABCDEFGHJKMNPQRSTUVWXYZ23456789';

/** guard: 入ってよい接続かを決める。なければ誰でも入れる。
 * origins: 許可する接続元。空なら同じホストからの接続だけを許可する。 */
export function createArena({origins=[],maxRooms=20,maxSockets=120,kp=null,pace=10000,newMatch=randomUUID,page=null,guard=null,log=()=>{}}={}){
 const rooms=new Map(),waiting=[],stats={ticks:[],bytes:0};
 const http=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://x').pathname;
  if(page&&await page(req,res))return;
  if(path==='/health'){res.writeHead(200,{'content-type':'application/json'}).end(JSON.stringify({ok:true,rooms:rooms.size}));return;}
  if(req.method!=='GET'){res.writeHead(405).end();return;}
  try{
   if(path==='/'){res.writeHead(302,{location:'/arena/'}).end();return;}
   if(!path.startsWith('/arena/'))throw Error('outside');
   const file=resolve(ROOT,'.'+sep+decodeURIComponent(path.slice(7)||'index.html'));
   if(!file.startsWith(ROOT+sep)||!TYPES[extname(file)])throw Error('outside');
   const body=await readFile(file);res.writeHead(200,{'content-type':TYPES[extname(file)],'cache-control':'no-cache'}).end(body);
  }catch{res.writeHead(404).end('not found');}
 });
 const allowed=req=>{const o=req.headers.origin;if(!o)return origins.length===0;
  if(origins.includes(o))return true;try{return origins.length===0&&new URL(o).host===req.headers.host;}catch{return false;}};
 const wss=new WebSocketServer({noServer:true,maxPayload:2048});
 http.on('upgrade',(req,socket,head)=>{
  if(new URL(req.url,'http://x').pathname!=='/arena-ws'||!allowed(req)||guard&&!guard(req)||wss.clients.size>=maxSockets){socket.end('HTTP/1.1 403 Forbidden\r\n\r\n');return;}
  wss.handleUpgrade(req,socket,head,ws=>open(ws));
 });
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
  rooms.set(id,r);log('room opened',id);return r;};
 function open(ws){
  let room=null,member=null,ticket=null,budget=120,at=Date.now();ws.alive=true;
  const send=msg=>{if(ws.readyState!==1)return;
   // 受信が追いつかない端末には古い状態を積まず、その回の写しを飛ばす。
   if(msg.t==='snap'&&ws.bufferedAmount>65536)return;const text=JSON.stringify(msg);stats.bytes+=text.length;ws.send(text);};
  const timer=setTimeout(()=>{if(!member)ws.close(4000,'join timeout');},10000);
  const enter=(to,msg,token=null)=>{const m=to.join(send,{name:msg.name,rate:msg.rate,trio:msg.trio,token,newToken:randomBytes(16).toString('hex')});if(!m)return false;
   // 同じ席への二重接続は後から来た方を残す。
   room=to;member=m;if(kp&&typeof msg.session==='string')m.session=msg.session;m.replaced=()=>ws.close(4001,'replaced');if(m.kp?.mult&&!m.kp.done){send({t:'kp'});if(to.boosted)send({t:'boost',mult:to.boosted});}return true;};
  const quit=()=>{const i=waiting.indexOf(ticket);if(i>=0)waiting.splice(i,1);ticket=null;};
  ws.on('pong',()=>{ws.alive=true;});
  ws.on('message',raw=>{
   const now=Date.now();budget=Math.min(120,budget+(now-at)*.08);at=now;if(--budget<0){ws.close(4008,'too many messages');return;}
   let msg;try{msg=JSON.parse(raw);}catch{return;}
   if(member){room.receive(member,msg);return;}
   if(msg?.t==='find'){
    // クロスプレイなしの人は、同じ種類の端末（PCどうし・スマホどうし）とだけ組む。端末の種類は自己申告。
    // 同じモードで待っている人のうち、レートが一番近い相手と組む。
    if(ticket||!Object.hasOwn(MODES,msg.mode??''))return;clearTimeout(timer);const rate=cleanRate(msg.rate),gap=w=>Math.abs(w.rate-rate),device=msg.device==='mouse'?'mouse':'touch',cross=msg.cross!==false,foe=waiting.filter(w=>w.mode===msg.mode&&(w.device===device||w.cross&&cross)&&w.open()).sort((a,b)=>gap(a)-gap(b))[0];
    if(!foe){ticket={mode:msg.mode,rate,device,cross,open:()=>ws.readyState===1,enter:to=>{ticket=null;return enter(to,msg);}};waiting.push(ticket);send({t:'wait'});return;}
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
  });
  ws.on('close',()=>{clearTimeout(timer);quit();if(member)room.drop(member,send);});
  ws.on('error',()=>{});
 }
 // setInterval の誤差を溜めないよう、経過時間から回すべき回数を決める。
 let next=performance.now();const loop=setInterval(()=>{
  const now=performance.now();if(now-next>500)next=now;
  while(next<=now){const t=performance.now();for(const r of [...rooms.values()])try{r.tick();sudden(r);}catch(e){console.error('room failed',r.id,e);for(const m of r.members)settle(m,'void');r.all({t:'error',code:'crashed'});rooms.delete(r.id);}
   stats.ticks.push(performance.now()-t);if(stats.ticks.length>9000)stats.ticks.shift();next+=1000/TICK;}
 },4);
 const beat=setInterval(()=>{for(const ws of wss.clients){if(!ws.alive){ws.terminate();continue;}ws.alive=false;ws.ping();}},5000);
 return {http,rooms,stats,close:async()=>{await Promise.race([Promise.all([...rooms.values()].flatMap(r=>r.phase==='play'?r.members.map(m=>settle(m,'void')):[])),new Promise(r=>setTimeout(r,4000).unref())]);clearInterval(loop);clearInterval(beat);for(const w of wss.clients)w.terminate();return new Promise(r=>http.close(r));}};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const port=Number(process.env.PORT)||8787,{ARENA_KP_URL:url,ARENA_KP_KEY:key}=process.env,arena=createArena({kp:url&&key?createKp({url,key,log:console.log}):null,origins:(process.env.ARENA_ORIGINS??'').split(',').map(s=>s.trim()).filter(Boolean),log:console.log});
 arena.http.listen(port,()=>console.log(`KESO ARENA http://localhost:${port}/arena/`));
 for(const s of ['SIGTERM','SIGINT'])process.on(s,()=>arena.close().then(()=>process.exit(0)));
}
