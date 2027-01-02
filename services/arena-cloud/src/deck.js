// 限界集落デッキの部屋（Cloudflare版）。部屋1つが Durable Object 1つ。誰も手を出していない間は眠り、起きたら保存から戻る。
import {DurableObject} from 'cloudflare:workers';
import {Room} from '../../../deck/shared/room.js';
import {hand,isCode,newCode} from '../../arena/deck.mjs';
const DAY=86400000,MAX=12;
export class DeckRoom extends DurableObject{
 constructor(ctx,env){super(ctx,env);this.sends=new WeakMap();
  ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping','pong'));
  ctx.blockConcurrencyWhile(async()=>{const d=await ctx.storage.get('room');if(!d)return;this.room=Room.load(d,this.options());
   // 眠っている間もつながっていた人を、元の席に戻す。
   for(const ws of ctx.getWebSockets()){const m=this.room.members.find(m=>m.id===ws.deserializeAttachment()?.id&&!m.cpu);if(m){m.send=this.sender(ws);m.goneAt=null;}}
   this.room.advance();});
 }
 options(){return {keep:d=>{this.ctx.storage.put('room',d);}};}
 sender(ws){let f=this.sends.get(ws);if(!f){f=m=>{try{ws.send(typeof m==='string'?m:JSON.stringify(m));}catch{}};this.sends.set(ws,f);}return f;}
 async fetch(request){
  const url=new URL(request.url),code=url.searchParams.get('room');
  if(url.searchParams.has('new')){if(this.room)return new Response('taken',{status:409});this.room=new Room(code,this.options());}
  const [client,ws]=Object.values(new WebSocketPair());this.ctx.acceptWebSocket(ws);
  const why=!this.room?'その部屋は見つかりません。コードを確かめてください。':this.ctx.getWebSockets().length>MAX?'この部屋は混み合っています。':null;
  if(why){ws.send(JSON.stringify({t:'bye',why}));ws.close(1000,'bye');}else await this.ctx.storage.setAlarm(Date.now()+DAY);
  return new Response(null,{status:101,webSocket:client});
 }
 member(ws){return this.room?.members.find(m=>m.id===ws.deserializeAttachment()?.id)??null;}
 webSocketMessage(ws,raw){
  if(!this.room)return ws.close(1000,'gone');const before=this.member(ws),send=this.sender(ws);
  if(before&&before.send!==send)return ws.close(1000,'replaced');
  const m=hand(this.room,before,send,raw,why=>{send({t:'bye',why});ws.close(1000,'bye');return null;});if(m&&!before)ws.serializeAttachment({id:m.id});
 }
 webSocketClose(ws){const m=this.member(ws);if(m)this.room.drop(m,this.sender(ws));}
 webSocketError(ws){this.webSocketClose(ws);}
 /** 最後に誰かが入ってから1日たち、誰もいなければ片づける。 */
 async alarm(){if(this.ctx.getWebSockets().length){await this.ctx.storage.setAlarm(Date.now()+DAY);return;}this.room?.close();this.room=null;await this.ctx.storage.deleteAll();}
}
/** /deck-ws の入口。コードごとに別の部屋へつなぐ。 */
export async function deckSocket(request,env){
 const url=new URL(request.url),room=code=>env.DECK.get(env.DECK.idFromName(code),{locationHint:env.PLACE||'apac-ne'});
 if(url.searchParams.has('new')){for(let i=0;i<5;i++){const code=newCode(),to=new URL(url);to.searchParams.set('room',code);const r=await room(code).fetch(new Request(to,request));if(r.status!==409)return r;}return new Response('busy',{status:503});}
 const code=url.searchParams.get('room');if(!isCode(code))return new Response('bad room',{status:400});return room(code).fetch(request);
}
