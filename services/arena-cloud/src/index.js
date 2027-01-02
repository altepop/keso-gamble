// KESO ARENA を Cloudflare で動かす。画面の配信と対戦を1つのWorkerで受け、試合は1つのDurable Objectの中で進める。
// KPは、ARENA_KP_URL と ARENA_KP_KEY があれば本物（live.js。署名つきでKESO PLAYのWorkerへ）、なければ練習用の台帳（ledger.js）。
// 入口は、Discordの設定（ARENA_DISCORD_*）が1つでもあれば本人確認、なければ合言葉つきのリンク。どちらもなければ誰も入れない。
import {DurableObject} from 'cloudflare:workers';
import {createHub} from '../../arena/hub.mjs';
import {doorFrom} from '../../arena/door.mjs';
import {PAGE_ENV} from '../../arena/practice.mjs';
import {createLedger} from './ledger.js';
import {createOutbox,liveFrom} from './live.js';
import speed from '../speed.html';
import {createTracks} from '../../arena/tracks.mjs';
import {trackStore} from './tracks.js';
import {DeckRoom,deckSocket,deckLive} from './deck.js';
import files,{VERSION} from '../dist/files.js';

const HEAD={'x-robots-tag':'noindex, nofollow','cache-control':'no-store','referrer-policy':'no-referrer'};
const TYPES={'.png':'image/png','.webp':'image/webp','.webmanifest':'application/manifest+json','.woff2':'font/woff2','.mp3':'audio/mpeg','.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8'};
// 中身が変わると住所も変わるので、2回目からは読み直さずに端末の控えを使える。
const BASE=`/v/${VERSION}`,PRELOAD=Object.keys(files).filter(f=>f.startsWith('/arena/')&&f.endsWith('.js')&&!f.endsWith('/env.js')).map(f=>`<link rel="modulepreload" href="${BASE}${f}">`).join('');
const MAX_SOCKETS=60,MAX_TEXT=2048;
const hash=async s=>new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)));
async function same(a,b){const [x,y]=await Promise.all([hash(a),hash(b)]);let d=0;for(let i=0;i<x.length;i++)d|=x[i]^y[i];return d===0;}
const cookie=r=>/(?:^|;\s*)entry=([^;]+)/.exec(r.headers.get('cookie')??'')?.[1]??'';
const text=(body,status,type='text/plain')=>new Response(body,{status,headers:{...HEAD,'content-type':type+'; charset=utf-8'}});

export class ArenaHub extends DurableObject{
 constructor(ctx,env){super(ctx,env);this.sockets=new Set();
  ctx.blockConcurrencyWhile(async()=>{const live=liveFrom(env);
   if(live){this.outbox=createOutbox(ctx.storage,live.post);this.ledger={ready:()=>{},kp:{start:b=>live.post('start',b),finish:b=>{const job=this.outbox.finish(b);ctx.waitUntil(job.catch(()=>{}));return job;},boost:b=>live.post('boost',b),look:b=>live.post('look',b)}};}
   else this.ledger=await createLedger(ctx.storage);
   // 動きの記録が作れなくても、対戦は動かす。
   try{this.store=trackStore(ctx.storage.sql);}catch(e){console.log('tracks failed',e.message);}
   this.hub=createHub({maxRooms:12,tracks:this.store?createTracks({save:this.store.save,log:console.log}):null,kp:this.ledger.kp,newMatch:this.ledger.newMatch,log:(...a)=>{if(/failed|mismatch/.test(a[0]))console.log(...a);}});});}
 async alarm(){await this.outbox?.retry();}
 async fetch(request){
  const {pathname,searchParams}=new URL(request.url);
  if(this.outbox&&(pathname==='/ticket'||pathname.startsWith('/kp/')))return new Response('not found',{status:404});
  // KESOMINION の練習用の支払い。外からは届かない（入口の Worker がこの住所へは渡さない）。
  if(pathname==='/deck-pay'){if(this.outbox)return new Response('not found',{status:404});return Response.json(await this.ledger.kp.deck(await request.json()));}
  if(pathname==='/ticket')return new Response(await this.ledger.ticket(searchParams.get('user')));
  if(pathname.startsWith('/kp/'))return this.ledger.page(pathname.slice(4),await request.text());
  this.ctx.waitUntil(this.ledger.ready());
  if(pathname==='/health'){
   // この部屋が実際に動いている場所（空港の記号）。
   const trace=await fetch('https://www.cloudflare.com/cdn-cgi/trace',{signal:AbortSignal.timeout(4000)}).then(r=>r.text(),()=>'');
   return Response.json({ok:true,rooms:this.hub.rooms.size,at:/colo=(\w+)/.exec(trace)?.[1]??null});
  }
  if(pathname==='/tracks')return Response.json(this.store?.read()??[]);
  if(this.sockets.size>=MAX_SOCKETS)return new Response('full',{status:503});
  const [client,ws]=Object.values(new WebSocketPair());ws.accept();this.sockets.add(ws);
  const conn=this.hub.open({send:t=>{try{ws.send(t);}catch{}},close:(code,why)=>{try{ws.close(code,why);}catch{}},ready:()=>ws.readyState===1,backlog:()=>0});
  const gone=()=>{if(this.sockets.delete(ws))conn.closed();};
  ws.addEventListener('message',e=>{if(typeof e.data!=='string'||e.data.length>MAX_TEXT){ws.close(1009,'too large');gone();return;}conn.receive(e.data);});
  ws.addEventListener('close',()=>{try{ws.close();}catch{}gone();});ws.addEventListener('error',gone);
  return new Response(null,{status:101,webSocket:client});
 }
}
export {DeckRoom};
const GUEST=/(?:^|;\s*)guest=(g[a-f0-9]{24})(?:;|$)/;
export default {async fetch(request,env){
 const url=new URL(request.url),path=url.pathname,secure=url.protocol==='https:'?'; Secure':'',header=request.headers.get('cookie')??'';
 if(path==='/robots.txt')return text('User-agent: *\nDisallow: /\n',200);
 // 動きの記録を読む。鍵（wrangler secret の STATS_KEY）がない時と、合わない時は、住所ごとないことにする。
 if(path==='/tracks'){const key=env.STATS_KEY??'';if(key.length<24||!await same(request.headers.get('x-stats-key')??'',key))return text('not found',404);const r=await env.ARENA.get(env.ARENA.idFromName(env.ROOM||'main'),{locationHint:env.PLACE||'apac-ne'}).fetch('http://x/tracks');return new Response(r.body,{headers:{...HEAD,'content-type':'application/json'}});}
 let live;try{live=liveFrom(env);}catch{return text('準備中です。',503);}
 const door=doorFrom({...env,ARENA_URL:env.ARENA_URL||url.origin},{log:console.log,real:!!live});let user=null;if(live&&!door)return text('準備中です。',503);
 if(door){
  const no=await door.check({method:request.method,url:request.url,cookies:header});if(no){const h=new Headers(no.headers);for(const c of no.cookies)h.append('set-cookie',c);return new Response(no.body,{status:no.status,headers:h});}user=door.known(header);
 }else{
  const key=env.ENTRY_KEY??'';if(key.length<24)return text('準備中です。',503);
  if(path==='/'&&url.searchParams.has('k')){
   if(!await same(url.searchParams.get('k'),key))return text('リンクを確かめてください。',403);
   return new Response(null,{status:302,headers:{...HEAD,location:url.searchParams.get('to')==='speed'?'/speed':'/','set-cookie':`entry=${key}; Path=/; Max-Age=604800; HttpOnly; SameSite=Lax${secure}`}});
  }
  if(!await same(cookie(request),key))return text('送られてきたリンクから開いてください。',403);user=GUEST.exec(header)?.[1]??'g'+[...crypto.getRandomValues(new Uint8Array(12))].map(n=>n.toString(16).padStart(2,'0')).join('');
 }
 const hub=env.ARENA.get(env.ARENA.idFromName(env.ROOM||'main'),{locationHint:env.PLACE||'apac-ne'});
 if(path==='/arena-ws'){
  if(request.headers.get('upgrade')!=='websocket'||request.headers.get('origin')!==url.origin)return text('forbidden',403);
  return hub.fetch(request);
 }
 if(path==='/deck-ws'){
  if(request.headers.get('upgrade')!=='websocket'||request.headers.get('origin')!==url.origin)return text('forbidden',403);
  return deckSocket(request,env);
 }
 if(path==='/deck-live')return Response.json(await (await deckLive(env)).json(),{headers:HEAD});
 const api=/^\/api\/kp\/arena\/([a-z]+)$/.exec(path)?.[1];
 if(api){if(request.method!=='POST')return text('not found',404);const o=request.headers.get('origin');if(o&&o!==url.origin)return text('forbidden',403);const raw=await request.text();if(raw.length>4096)return text('too large',413);const r=live?await live.page(api,raw):await hub.fetch('http://x/kp/'+api,{method:'POST',body:raw});return new Response(r.body,{status:r.status,headers:{...HEAD,'content-type':'application/json'}});}
 if(path==='/health'){const r=await (await hub.fetch('http://x/health')).json();return Response.json({...r,entry:request.cf?.colo??null},{headers:HEAD});}
 if(path==='/speed')return text(speed.replace('"RIVAL"',JSON.stringify(env.RIVAL??'')),200,'text/html');
 // 開くたびに、5分・1回だけの入場券を渡す。
 if(path==='/'||path==='/deck'){const t=live?await live.ticket(user):await (await hub.fetch('http://x/ticket?user='+user)).text();return new Response(null,{status:302,headers:{...HEAD,location:(path==='/'?'/arena/':'/deck/'+url.search)+(t?'#t='+t:''),...(!door&&{'set-cookie':`guest=${user}; Path=/; Max-Age=31536000; HttpOnly; SameSite=Lax${secure}`})}});}
 const kept=path.startsWith(BASE+'/'),file=path.replace(/^\/v\/[a-f0-9]{16}(?=\/)/,'');
 if(file==='/arena/client/env.js')return text(PAGE_ENV(live?'':'テスト版・KPは練習用'),200,'text/javascript');
 const name=file==='/arena/'||file==='/deck/'?file+'index.html':file;if(!Object.hasOwn(files,name))return text('not found',404);
 let body=typeof files[name]==='string'?Uint8Array.from(atob(files[name]),c=>c.charCodeAt(0)):files[name];if(name.endsWith('.webmanifest'))body=JSON.stringify({...JSON.parse(new TextDecoder().decode(body)),name:live?'KESO ARENA':'KESO ARENA テスト版',start_url:'/',scope:'/'});
 if(name==='/arena/index.html')body=new TextDecoder().decode(body).replace('<head>',`<head>\n<base href="${BASE}/arena/">${PRELOAD}`);
 if(name==='/deck/index.html')body=new TextDecoder().decode(body).replace('<head>',`<head>\n<base href="${BASE}/deck/"><script>window.KESO_KP=location.origin;window.KESO_KP_TEST=${!live}</script>`);
 return new Response(body,{headers:{...HEAD,'cache-control':kept&&!name.endsWith('/index.html')?'private, max-age=31536000, immutable':'no-cache','content-type':TYPES[name.slice(name.lastIndexOf('.'))]}});
}};
