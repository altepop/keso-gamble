// KESOMINIONの部屋（Node版）。部屋はメモリだけに置く。Cloudflare版は services/arena-cloud/src/deck.js。
import {randomInt} from 'node:crypto';
import {Room} from '../../deck/shared/room.js';
const LETTERS='ABCDEFGHJKLMNPQRSTUVWXYZ',IDLE=30*60000;
export const isCode=s=>/^[A-HJ-NP-Z]{5}$/.test(s??'');
export const newCode=()=>Array.from({length:5},()=>LETTERS[randomInt(LETTERS.length)]).join('');
/** 届いた1通を部屋へ渡す。最初の1通は入室。戻り値は入った人。 */
export function hand(room,member,send,raw,refuse){
 if(typeof raw!=='string'||raw.length>2048)return refuse('通信の形が正しくありません。');
 if(raw==='ping'){send('pong');return member;}
 let m;try{m=JSON.parse(raw);}catch{return refuse('通信の形が正しくありません。');}
 if(member?.watch){if(m?.t==='leave')room.drop(member,send);return member;}
 if(member){if(room.members.includes(member))room.receive(member,m);return member;}
 if(m?.t!=='join')return null;const r=room.join(send,m);if(r.error)return refuse(r.error);return r.member;
}
export function createDeck({maxRooms=40,pace=1,kp=null,again=[1000,5000,30000,120000]}={}){
 const rooms=new Map();
 // 届かなければ間をあけて送り直す。同じ試合は何度届いても1回しか払われない。
 const pay=kp?.deck&&(async function(body){for(let i=0;;i++)try{return this.deliver(body.id,await kp.deck(body));}catch(e){if(i>=again.length||e.final&&!/HTTP 404|Not found/.test(e.message))return this.deliver(body.id,null);await new Promise(r=>setTimeout(r,again[i]).unref?.());}});
 return {rooms,
  /** いま遊んでいる試合。観戦の一覧に出す。 */
  live:()=>[...rooms.values()].flatMap(r=>{const s=r.summary();return s?[{code:r.code,...s}]:[];}),
  /** ws: send(文字列) と close() を持つ相手。params: 部屋コード（room）か、新しく作る（new）。 */
  open(ws,params){
   let code=params.get('room'),bye=why=>{ws.send(JSON.stringify({t:'bye',why}));ws.close();return null;};const nothing={receive(){},closed(){}};
   if(params.has('new')){if(rooms.size>=maxRooms){bye('部屋がいっぱいです。少し待ってください。');return nothing;}do code=newCode();while(rooms.has(code));rooms.set(code,new Room(code,{pace,pay,call:kp?.deckcall??null}));}
   const room=isCode(code)?rooms.get(code):null;if(!room){bye('その部屋は見つかりません。コードを確かめてください。');return nothing;}
   clearTimeout(room.idle);let me=null;const send=m=>ws.send(typeof m==='string'?m:JSON.stringify(m));
   return {receive:raw=>{me=hand(room,me,send,raw,bye);},closed:()=>{if(me)room.drop(me,send);if(!room.online.length){clearTimeout(room.idle);room.idle=setTimeout(()=>{room.close();rooms.delete(code);},IDLE);room.idle.unref?.();}}};
  },
  close(){for(const r of rooms.values()){clearTimeout(r.idle);r.close();}rooms.clear();}
 };
}
