// KESO ARENA を Cloudflare で動かす試作。画面の配信と対戦を1つのWorkerで受け、試合は1つのDurable Objectの中で進める。
// KP・D1・Discord・KESO PLAYのWorkerにはつながらない。合言葉つきのリンクを開いた人だけが入れる。
import {DurableObject} from 'cloudflare:workers';
import {createHub} from '../../arena/hub.mjs';
import speed from '../speed.html';
import files from '../dist/files.js';

const HEAD={'x-robots-tag':'noindex, nofollow','cache-control':'no-store','referrer-policy':'no-referrer'};
const TYPES={'.png':'image/png','.webmanifest':'application/manifest+json','.woff2':'font/woff2','.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8'};
const MAX_SOCKETS=60,MAX_TEXT=2048;
const hash=async s=>new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)));
async function same(a,b){const [x,y]=await Promise.all([hash(a),hash(b)]);let d=0;for(let i=0;i<x.length;i++)d|=x[i]^y[i];return d===0;}
const cookie=r=>/(?:^|;\s*)entry=([^;]+)/.exec(r.headers.get('cookie')??'')?.[1]??'';
const text=(body,status,type='text/plain')=>new Response(body,{status,headers:{...HEAD,'content-type':type+'; charset=utf-8'}});

export class ArenaHub extends DurableObject{
 constructor(ctx,env){super(ctx,env);this.sockets=new Set();this.hub=createHub({maxRooms:12});}
 async fetch(request){
  if(new URL(request.url).pathname==='/health'){
   // この部屋が実際に動いている場所（空港の記号）。
   const trace=await fetch('https://www.cloudflare.com/cdn-cgi/trace',{signal:AbortSignal.timeout(4000)}).then(r=>r.text(),()=>'');
   return Response.json({ok:true,rooms:this.hub.rooms.size,at:/colo=(\w+)/.exec(trace)?.[1]??null});
  }
  if(this.sockets.size>=MAX_SOCKETS)return new Response('full',{status:503});
  const [client,ws]=Object.values(new WebSocketPair());ws.accept();this.sockets.add(ws);
  const conn=this.hub.open({send:t=>{try{ws.send(t);}catch{}},close:(code,why)=>{try{ws.close(code,why);}catch{}},ready:()=>ws.readyState===1,backlog:()=>0});
  const gone=()=>{if(this.sockets.delete(ws))conn.closed();};
  ws.addEventListener('message',e=>{if(typeof e.data!=='string'||e.data.length>MAX_TEXT){ws.close(1009,'too large');gone();return;}conn.receive(e.data);});
  ws.addEventListener('close',()=>{try{ws.close();}catch{}gone();});ws.addEventListener('error',gone);
  return new Response(null,{status:101,webSocket:client});
 }
}
export default {async fetch(request,env){
 const url=new URL(request.url),path=url.pathname,key=env.ENTRY_KEY??'';
 if(path==='/robots.txt')return text('User-agent: *\nDisallow: /\n',200);
 if(key.length<24)return text('準備中です。',503);
 if(path==='/'&&url.searchParams.has('k')){
  if(!await same(url.searchParams.get('k'),key))return text('リンクを確かめてください。',403);
  return new Response(null,{status:302,headers:{...HEAD,location:url.searchParams.get('to')==='speed'?'/speed':'/arena/','set-cookie':`entry=${key}; Path=/; Max-Age=604800; HttpOnly; SameSite=Lax${url.protocol==='https:'?'; Secure':''}`}});
 }
 if(!await same(cookie(request),key))return text('送られてきたリンクから開いてください。',403);
 const hub=(name=env.ROOM||'main',place=env.PLACE||'apac-ne')=>env.ARENA.get(env.ARENA.idFromName(name),{locationHint:place});
 // 置き場所の下見。名前ごとに別の部屋ができ、できた場所は後から変わらない。
 if(path==='/where'){const n=url.searchParams.get('n')??'',place=url.searchParams.get('p')??'';if(!/^try-[a-z0-9-]{1,24}$/.test(n)||!['apac','apac-ne'].includes(place))return text('bad',400);return Response.json(await (await hub(n,place).fetch('http://x/health')).json(),{headers:HEAD});}
 if(path==='/arena-ws'){
  if(request.headers.get('upgrade')!=='websocket'||request.headers.get('origin')!==url.origin)return text('forbidden',403);
  return hub().fetch(request);
 }
 if(path==='/health'){const r=await (await hub().fetch('http://x/health')).json();return Response.json({...r,entry:request.cf?.colo??null},{headers:HEAD});}
 if(path==='/speed')return text(speed.replace('"RIVAL"',JSON.stringify(env.RIVAL??'')),200,'text/html');
 if(path==='/')return Response.redirect(url.origin+'/arena/',302);
 if(path==='/arena/client/env.js')return text(`window.ARENA_SERVER=location.origin.replace(/^http/,'ws')+'/arena-ws';\naddEventListener('DOMContentLoaded',()=>{document.title='KESO ARENA Cloudflare試作';const h=document.querySelector('.top h1');if(h){h.className='keep';h.insertAdjacentHTML('beforeend','<small>Cloudflare試作・KPなし</small>');}});\n`,200,'text/javascript');
 if(!path.startsWith('/arena/'))return text('not found',404);
 const name=path==='/arena/'?'/arena/index.html':path;if(!Object.hasOwn(files,name))return text('not found',404);
 return new Response(Uint8Array.from(atob(files[name]),c=>c.charCodeAt(0)),{headers:{...HEAD,'cache-control':'no-cache','content-type':TYPES[name.slice(name.lastIndexOf('.'))]}});
}};
