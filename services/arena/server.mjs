// KESO ARENA の対戦サーバー。部屋はメモリだけに置く。KPは、設定した時だけ試合の開始と終了をWorkerへ伝える。
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {extname,resolve,sep} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {WebSocketServer} from 'ws';
import {createHub} from './hub.mjs';
import {createKp} from './kp.mjs';
import {createDeck} from './deck.mjs';

const folder=name=>resolve(fileURLToPath(new URL(`../../${name}/`,import.meta.url))),ROOTS={arena:folder('arena'),deck:folder('deck')};
const TYPES={'.png':'image/png','.webp':'image/webp','.webmanifest':'application/manifest+json','.woff2':'font/woff2','.mp3':'audio/mpeg','.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8'};

/** guard: 入ってよい接続かを決める。なければ誰でも入れる。
 * origins: 許可する接続元。空なら同じホストからの接続だけを許可する。own: originsがあっても、同じホストは許可する。 */
export function createArena({origins=[],own=false,maxSockets=120,page=null,guard=null,deck=null,...o}={}){
 deck??=createDeck({kp:o.kp});const hub=createHub(o),{rooms,stats}=hub;
 const http=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://x').pathname;
  if(page&&await page(req,res))return;
  if(path==='/health'){res.writeHead(200,{'content-type':'application/json'}).end(JSON.stringify({ok:true,rooms:rooms.size}));return;}
  if(path==='/deck-live'){res.writeHead(200,{'content-type':'application/json','cache-control':'no-store'}).end(JSON.stringify({games:deck.live()}));return;}
  if(req.method!=='GET'){res.writeHead(405).end();return;}
  try{
   if(path==='/'){res.writeHead(302,{location:'/arena/'}).end();return;}
   const [,game,rest]=/^\/(arena|deck)\/(.*)$/.exec(path)??[],root=ROOTS[game];if(!root)throw Error('outside');
   const file=resolve(root,'.'+sep+decodeURIComponent(rest||'index.html'));
   if(!file.startsWith(root+sep)||!TYPES[extname(file)])throw Error('outside');
   const body=await readFile(file);res.writeHead(200,{'content-type':TYPES[extname(file)],'cache-control':'no-cache'}).end(body);
  }catch{res.writeHead(404).end('not found');}
 });
 const allowed=req=>{const o=req.headers.origin;if(!o)return origins.length===0;
  if(origins.includes(o))return true;try{return (!origins.length||own)&&new URL(o).host===req.headers.host;}catch{return false;}};
 const wss=new WebSocketServer({noServer:true,maxPayload:2048});
 http.on('upgrade',(req,socket,head)=>{
  const {pathname,searchParams}=new URL(req.url,'http://x');
  if(pathname!=='/arena-ws'&&pathname!=='/deck-ws'||!allowed(req)||guard&&!guard(req)||wss.clients.size>=maxSockets){socket.end('HTTP/1.1 403 Forbidden\r\n\r\n');return;}
  wss.handleUpgrade(req,socket,head,ws=>{ws.alive=true;const c=pathname==='/deck-ws'?deck.open({send:t=>{if(ws.readyState===1)ws.send(t);},close:()=>ws.close()},searchParams):hub.open({send:t=>ws.send(t),close:(code,why)=>ws.close(code,why),ready:()=>ws.readyState===1,backlog:()=>ws.bufferedAmount});ws.on('pong',()=>{ws.alive=true;});ws.on('message',pathname==='/deck-ws'?d=>c.receive(String(d)):c.receive);ws.on('close',c.closed);ws.on('error',()=>{});});
 });
 const beat=setInterval(()=>{for(const ws of wss.clients){if(!ws.alive){ws.terminate();continue;}ws.alive=false;ws.ping();}},5000);
 return {http,rooms,stats,deck,close:async()=>{await hub.close();deck.close();clearInterval(beat);for(const w of wss.clients)w.terminate();return new Promise(r=>http.close(r));}};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const port=Number(process.env.PORT)||8787,{ARENA_KP_URL:url,ARENA_KP_KEY:key}=process.env,arena=createArena({kp:url&&key?createKp({url,key,log:console.log}):null,origins:(process.env.ARENA_ORIGINS??'').split(',').map(s=>s.trim()).filter(Boolean),log:console.log});
 arena.http.listen(port,()=>console.log(`KESO ARENA http://localhost:${port}/arena/`));
 for(const s of ['SIGTERM','SIGINT'])process.on(s,()=>arena.close().then(()=>process.exit(0)));
}
