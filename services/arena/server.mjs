// KESO ARENA の対戦サーバー。部屋はメモリだけに置き、DB と KP には触れない。
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {randomBytes,randomInt} from 'node:crypto';
import {extname,resolve,sep} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {WebSocketServer} from 'ws';
import {Room} from '../../arena/shared/room.js';
import {Duel,cleanRate} from '../../arena/shared/duel.js';
import {TICK,MODES} from '../../arena/shared/config.js';

const ROOT=resolve(fileURLToPath(new URL('../../arena/',import.meta.url)));
const TYPES={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8'};
const CODE='ABCDEFGHJKMNPQRSTUVWXYZ23456789';

/** origins: 許可する接続元。空なら同じホストからの接続だけを許可する。 */
export function createArena({origins=[],maxRooms=20,maxSockets=120,log=()=>{}}={}){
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
 const newRoom=(Kind=Room,extra={})=>{if(rooms.size>=maxRooms)return null;let id;do id=Array.from({length:5},()=>CODE[randomInt(CODE.length)]).join('');while(rooms.has(id));
  const r=new Kind(id,{...extra,seed:randomInt(2**30),onEmpty:()=>{rooms.delete(id);log('room closed',id);},onResult:x=>log('result',JSON.stringify({id:x.matchId,winner:x.winner,score:x.score,ticks:x.ticks,void:!!x.void}))});
  rooms.set(id,r);log('room opened',id);return r;};
 function open(ws){
  let room=null,member=null,ticket=null,budget=120,at=Date.now();ws.alive=true;
  const send=msg=>{if(ws.readyState!==1)return;
   // 受信が追いつかない端末には古い状態を積まず、その回の写しを飛ばす。
   if(msg.t==='snap'&&ws.bufferedAmount>65536)return;const text=JSON.stringify(msg);stats.bytes+=text.length;ws.send(text);};
  const timer=setTimeout(()=>{if(!member)ws.close(4000,'join timeout');},10000);
  const enter=(to,msg,token=null)=>{const m=to.join(send,{name:msg.name,rate:msg.rate,trio:msg.trio,token,newToken:randomBytes(16).toString('hex')});if(!m)return false;
   // 同じ席への二重接続は後から来た方を残す。
   room=to;member=m;m.replaced=()=>ws.close(4001,'replaced');return true;};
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
  while(next<=now){const t=performance.now();for(const r of [...rooms.values()])try{r.tick();}catch(e){console.error('room failed',r.id,e);r.all({t:'error',code:'crashed'});rooms.delete(r.id);}
   stats.ticks.push(performance.now()-t);if(stats.ticks.length>9000)stats.ticks.shift();next+=1000/TICK;}
 },4);
 const beat=setInterval(()=>{for(const ws of wss.clients){if(!ws.alive){ws.terminate();continue;}ws.alive=false;ws.ping();}},5000);
 return {http,rooms,stats,close:()=>{clearInterval(loop);clearInterval(beat);for(const w of wss.clients)w.terminate();return new Promise(r=>http.close(r));}};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const port=Number(process.env.PORT)||8787,arena=createArena({origins:(process.env.ARENA_ORIGINS??'').split(',').map(s=>s.trim()).filter(Boolean),log:console.log});
 arena.http.listen(port,()=>console.log(`KESO ARENA http://localhost:${port}/arena/`));
 for(const s of ['SIGTERM','SIGINT'])process.on(s,()=>arena.close().then(()=>process.exit(0)));
}
