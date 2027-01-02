// KESOMINIONの部屋（Cloudflare版）。部屋1つが Durable Object 1つ。誰も手を出していない間は眠り、起きたら保存から戻る。
import {DurableObject} from 'cloudflare:workers';
import {Room} from '../../../deck/shared/room.js';
import {hand,isCode,newCode} from '../../arena/deck.mjs';
import {liveFrom} from './live.js';
const DAY=86400000,KEEP=3*DAY,AGAIN=60000,MAX=28,LIVE='live',STALE=30*60000;
export class DeckRoom extends DurableObject{
 constructor(ctx,env){super(ctx,env);this.sends=new WeakMap();
  ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping','pong'));
  ctx.blockConcurrencyWhile(async()=>{const d=await ctx.storage.get('room');if(!d)return;this.room=Room.load(d,this.options());
   // 眠っている間もつながっていた人を、元の席に戻す。
   for(const ws of ctx.getWebSockets()){const id=ws.deserializeAttachment()?.id;if(String(id).startsWith('w')){this.room.watchers.push({id,watch:true,send:this.sender(ws)});continue;}const m=this.room.members.find(m=>m.id===id&&!m.cpu);if(m){m.send=this.sender(ws);m.goneAt=null;}}
   this.room.advance();});
 }
 options(){return {keep:d=>{this.ctx.storage.put('room',d);},pay:body=>{this.ctx.waitUntil(this.settle(body));},call:body=>this.invite(body),tell:s=>{this.ctx.waitUntil(this.env.DECK.get(this.env.DECK.idFromName(LIVE)).fetch('http://x/live-put',{method:'POST',body:JSON.stringify({code:this.room.code,game:s})}).catch(()=>{}));}};}
 /** 名前が LIVE の1つだけは部屋ではなく、いま遊んでいる試合の一覧を持つ。 */
 async put({code,game}){if(game)await this.ctx.storage.put('live:'+code,{at:Date.now(),game});else await this.ctx.storage.delete('live:'+code);return new Response('ok');}
 async list(){const games=[];for(const [k,{at,game}] of await this.ctx.storage.list({prefix:'live:'})){if(Date.now()-at>STALE)await this.ctx.storage.delete(k);else games.push({code:k.slice(5),...game});}return Response.json({games});}
 /** 募集は本番のKPにつながっている時だけ。眠って消えないよう、返事まで起きておく。 */
 invite(body){const live=liveFrom(this.env),job=live?live.post('deckcall',{id:crypto.randomUUID(),...body}):Promise.resolve({posted:false});this.ctx.waitUntil(job.catch(()=>{}));return job;}
 /** 終わった試合を先に残してから伝える。届かなければ、目覚ましで送り直す。 */
 async settle(body){await this.ctx.storage.put('pay:'+body.id,{at:Date.now(),body});await this.ctx.storage.setAlarm(Date.now()+AGAIN);await this.tell(body);}
 async tell(body,at=Date.now()){
  try{const live=liveFrom(this.env);let r;if(live)r=await live.post('deck',body);else{const hub=this.env.ARENA.get(this.env.ARENA.idFromName(this.env.ROOM||'main')),q=await hub.fetch('http://x/deck-pay',{method:'POST',body:JSON.stringify(body)});if(!q.ok)throw Error('HTTP '+q.status);r=await q.json();}
   await this.ctx.storage.delete('pay:'+body.id);this.room?.deliver(body.id,r);}
  // 404 は、KP側がまだこのゲームを知らない時。更新されるまで待つ。
  catch(e){if(e.final&&!/HTTP 404|Not found/.test(e.message)||Date.now()-at>KEEP){console.log('deck pay failed',body.id,e.message);await this.ctx.storage.delete('pay:'+body.id);this.room?.deliver(body.id,null);}}
 }
 sender(ws){let f=this.sends.get(ws);if(!f){f=m=>{try{ws.send(typeof m==='string'?m:JSON.stringify(m));}catch{}};this.sends.set(ws,f);}return f;}
 async fetch(request){
  const url=new URL(request.url),code=url.searchParams.get('room');
  if(url.pathname==='/live-put')return this.put(await request.json());if(url.pathname==='/live-list')return this.list();
  if(url.searchParams.has('new')){if(this.room)return new Response('taken',{status:409});this.room=new Room(code,this.options());}
  const [client,ws]=Object.values(new WebSocketPair());this.ctx.acceptWebSocket(ws);
  const why=!this.room?'その部屋は見つかりません。コードを確かめてください。':this.ctx.getWebSockets().length>MAX?'この部屋は混み合っています。':null;
  if(why){ws.send(JSON.stringify({t:'bye',why}));ws.close(1000,'bye');}else{await this.ctx.storage.put('seen',Date.now());if(await this.ctx.storage.getAlarm()===null)await this.ctx.storage.setAlarm(Date.now()+DAY);}
  return new Response(null,{status:101,webSocket:client});
 }
 member(ws){const id=ws.deserializeAttachment()?.id;return this.room&&[...this.room.members,...this.room.watchers].find(m=>m.id===id)||null;}
 webSocketMessage(ws,raw){
  if(!this.room)return ws.close(1000,'gone');const before=this.member(ws),send=this.sender(ws);
  if(before&&before.send!==send)return ws.close(1000,'replaced');
  const m=hand(this.room,before,send,raw,why=>{send({t:'bye',why});ws.close(1000,'bye');return null;});if(m&&!before)ws.serializeAttachment({id:m.id});
 }
 webSocketClose(ws){const m=this.member(ws);if(m)this.room.drop(m,this.sender(ws));}
 webSocketError(ws){this.webSocketClose(ws);}
 /** 送れていない支払いを送り直す。最後に誰かが入ってから3日たち、誰もいなければ片づける。 */
 async alarm(){
  for(const {at,body} of (await this.ctx.storage.list({prefix:'pay:'})).values())await this.tell(body,at);
  if((await this.ctx.storage.list({prefix:'pay:',limit:1})).size)return this.ctx.storage.setAlarm(Date.now()+AGAIN);
  if(this.ctx.getWebSockets().length||Date.now()-(await this.ctx.storage.get('seen')??0)<KEEP)return this.ctx.storage.setAlarm(Date.now()+DAY);
  this.room?.close();this.room=null;await this.ctx.storage.deleteAll();
 }
}
/** 観戦の一覧。入口で本人を確かめた人だけに見せる。 */
export const deckLive=env=>env.DECK.get(env.DECK.idFromName(LIVE),{locationHint:env.PLACE||'apac-ne'}).fetch('http://x/live-list');
/** /deck-ws の入口。コードごとに別の部屋へつなぐ。 */
export async function deckSocket(request,env){
 const url=new URL(request.url),room=code=>env.DECK.get(env.DECK.idFromName(code),{locationHint:env.PLACE||'apac-ne'});
 if(url.searchParams.has('new')){for(let i=0;i<5;i++){const code=newCode(),to=new URL(url);to.searchParams.set('room',code);const r=await room(code).fetch(new Request(to,request));if(r.status!==409)return r;}return new Response('busy',{status:503});}
 const code=url.searchParams.get('room');if(!isCode(code))return new Response('bad room',{status:400});return room(code).fetch(request);
}
