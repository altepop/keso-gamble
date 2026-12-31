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
import {Show,RIVALS,SKILL,FOES,cleanPlan} from '../../arena/shared/league.js';
import {ACTIVE,WATCHED} from '../../arena/shared/pay.js';
import {createKp} from './kp.mjs';

const ROOT=resolve(fileURLToPath(new URL('../../arena/',import.meta.url)));
const TYPES={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8'};
const CODE='ABCDEFGHJKMNPQRSTUVWXYZ23456789';

/** origins: 許可する接続元。空なら同じホストからの接続だけを許可する。 */
export function createArena({origins=[],maxRooms=20,maxSockets=120,kp=null,pace=10000,log=()=>{}}={}){
 const rooms=new Map(),waiting=[],stats={ticks:[],bytes:0};
 const http=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://x').pathname;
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
  if(new URL(req.url,'http://x').pathname!=='/arena-ws'||!allowed(req)||wss.clients.size>=maxSockets){socket.end('HTTP/1.1 403 Forbidden\r\n\r\n');return;}
  wss.handleUpgrade(req,socket,head,ws=>open(ws));
 });
 // 1人ぶんの支払い。倍率と金額はWorkerが決め、ここは「誰が・何で・どう終わったか」だけを伝える。
 // 始めてはやめるを繰り返してもD1へ書き続けないよう、同じ人の開始は10秒に1回まで。
 const say=(m,msg)=>m.send?.(msg),recent=new Map();
 const paced=s=>{const now=Date.now();for(const [k,at] of recent)if(now-at>=pace)recent.delete(k);if(recent.has(s))return false;recent.set(s,now);return true;};
 function begin(m,kind,char){
  const p=m.kp={id:randomUUID(),kind};p.started=paced(m.session)?kp.start({session:m.session,id:p.id,kind,...(char&&{char})}):Promise.reject(Error('pace'));
  p.started.then(r=>{p.mult=r.mult;if(kind==='play')say(m,{t:'kp',mult:r.mult});},e=>{p.failed=true;say(m,{t:'kp',error:['session','char','pace'].includes(e.message)?e.message:'down'});});return p.started;
 }
 const settle=async(m,outcome)=>{const p=m.kp;if(!p||p.done)return;p.done=true;try{await p.started;}catch{return;}try{say(m,{t:'paid',...await kp.finish({id:p.id,outcome})});}catch{say(m,{t:'paid',error:'late'});}};
 const onStart=room=>{if(kp)for(const m of room.members)if(m.session&&m.inMatch)begin(m,'play',room.match.players.find(p=>p.id===m.id).char).catch(()=>{});};
 const onDone=(room,r)=>{for(const m of room.members)if(m.kp){
  const len=room.match.tick,show=m.kp.kind==='league',team=show?0:room.teamOf(m),here=!!m.send||room.clock-m.gone<ticks(10);
  settle(m,r.void||!here?'quit':(show?m.watched<len*WATCHED:m.busy<len*ACTIVE)?'idle':r.winner===null?'draw':r.winner===team?'win':'lose');}};
 const newRoom=(Kind=Room,extra={})=>{if(rooms.size>=maxRooms)return null;let id;do id=Array.from({length:5},()=>CODE[randomInt(CODE.length)]).join('');while(rooms.has(id));
  const o={...extra,onStart,onDone,seed:randomInt(2**30),onEmpty:()=>{rooms.delete(id);log('room closed',id);},onResult:x=>log('result',JSON.stringify({id:x.matchId,winner:x.winner,score:x.score,ticks:x.ticks,void:!!x.void}))},r=Kind===Show?new Show(extra.plans,o.seed,extra.skills,{...o,id}):new Kind(id,o);
  rooms.set(id,r);log('room opened',id);return r;};
 function open(ws){
  let room=null,member=null,ticket=null,budget=120,at=Date.now();ws.alive=true;
  const send=msg=>{if(ws.readyState!==1)return;
   // 受信が追いつかない端末には古い状態を積まず、その回の写しを飛ばす。
   if(msg.t==='snap'&&ws.bufferedAmount>65536)return;const text=JSON.stringify(msg);stats.bytes+=text.length;ws.send(text);};
  const timer=setTimeout(()=>{if(!member)ws.close(4000,'join timeout');},10000);
  const enter=(to,msg,token=null)=>{const m=to.join(send,{name:msg.name,rate:msg.rate,trio:msg.trio,token,newToken:randomBytes(16).toString('hex')});if(!m)return false;
   // 同じ席への二重接続は後から来た方を残す。
   room=to;member=m;if(kp&&typeof msg.session==='string')m.session=msg.session;m.replaced=()=>ws.close(4001,'replaced');if(m.kp?.mult&&!m.kp.done)send({t:'kp',mult:m.kp.mult});return true;};
  const quit=()=>{const i=waiting.indexOf(ticket);if(i>=0)waiting.splice(i,1);ticket=null;};
  ws.on('pong',()=>{ws.alive=true;});
  ws.on('message',raw=>{
   const now=Date.now();budget=Math.min(120,budget+(now-at)*.08);at=now;if(--budget<0){ws.close(4008,'too many messages');return;}
   let msg;try{msg=JSON.parse(raw);}catch{return;}
   if(member){room.receive(member,msg);return;}
   if(msg?.t==='find'){
    // 同じモードで待っている人のうち、レートが一番近い相手と組む。
    if(ticket||!Object.hasOwn(MODES,msg.mode??''))return;clearTimeout(timer);const rate=cleanRate(msg.rate),gap=w=>Math.abs(w.rate-rate),foe=waiting.filter(w=>w.mode===msg.mode&&w.open()).sort((a,b)=>gap(a)-gap(b))[0];
    if(!foe){ticket={mode:msg.mode,rate,open:()=>ws.readyState===1,enter:to=>{ticket=null;return enter(to,msg);}};waiting.push(ticket);send({t:'wait'});return;}
    const duel=newRoom(Duel,{mode:msg.mode,humans:2});if(!duel){send({t:'error',code:'full'});return;}
    waiting.splice(waiting.indexOf(foe),1);foe.enter(duel);enter(duel,msg);return;
   }
   // KPの付くCPU戦とCPUリーグの観戦。どちらもサーバーで動かす。
   if(msg?.t==='solo'&&!ticket){if(!Object.hasOwn(MODES,msg.mode??''))return;const duel=newRoom(Duel,{mode:msg.mode,humans:1});if(!duel)send({t:'error',code:'full'});else enter(duel,msg);return;}
   if(msg?.t==='show'&&!ticket){
    if(!kp||typeof msg.session!=='string'||![1,2,3,4,5].includes(msg.foe)||!Object.hasOwn(FOES,msg.div??'')){send({t:'error',code:'kp'});return;}
    // 仲間にしている人だけで組めるよう、先に開始を伝えて一覧を受け取る。
    ticket={};clearTimeout(timer);const m={session:msg.session,send};begin(m,'league').then(r=>{
     ticket=null;const show=ws.readyState===1&&newRoom(Show,{plans:[cleanPlan(msg.plan,r.open),RIVALS[msg.foe-1].plan],skills:[SKILL,FOES[msg.div]]});
     if(!show||!enter(show,msg)){settle(m,'void');send({t:'error',code:'full'});return;}member.kp=m.kp;show.open();send({t:'kp',mult:r.mult});
    },()=>{ticket=null;send({t:'error',code:'kp'});});return;
   }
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
  while(next<=now){const t=performance.now();for(const r of [...rooms.values()])try{r.tick();}catch(e){console.error('room failed',r.id,e);for(const m of r.members)settle(m,'void');r.all({t:'error',code:'crashed'});rooms.delete(r.id);}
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
