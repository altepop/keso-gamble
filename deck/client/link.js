// 部屋とのつなぎ。ひとりの時は端末の中の部屋、みんなの時はサーバーの部屋。main.js からは同じ形に見える。
import {Room} from '../shared/room.js';
const SAVE='keso-deck:solo',SEATS='keso-deck:seats';
const read=(k,d)=>{try{return JSON.parse(localStorage.getItem(k))??d;}catch{return d;}},write=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v));}catch{}};
export const hasSolo=()=>!!read(SAVE,null)?.game;
/** ひとり。続きがあれば、そこから始まる。 */
export function soloLink({name,fresh=false,pace=1},on){
 const o={keep:d=>write(SAVE,d),pace};let room=null,me=null;const saved=fresh?null:read(SAVE,null);
 const send=m=>queueMicrotask(()=>{if(room)on(m);});
 if(saved?.game)try{room=Room.load(saved,o);const t=saved.members.find(m=>!m.cpu)?.token;me=room.join(send,{name,token:t}).member;}catch{room?.close();room=null;}
 if(!room||!me){room=new Room('',o);me=room.join(send,{name}).member;if(saved?.kingdom)room.receive(me,{t:'kingdom',cards:saved.kingdom});room.receive(me,{t:'cpu',level:'normal'});}
 return {solo:true,say:m=>room?.receive(me,JSON.parse(JSON.stringify(m))),pace:p=>{room.pace=p;},close(){const r=room;room=null;r?.close();}};
}
/** ソースの置き場や Discord の枠の中には対戦サーバーがない。その時は遊べる場所を返す。 */
export const AWAY=/\.(github\.io|discordsays\.com)$/.test(location.hostname)?'https://keso-arena-lab.keso-arena.workers.dev/deck/':null;
export function roomLink({name,code=null},on){
 let ws=null,tries=0,stop=false,timer=null,beat=null,heard=0,ready=false;const seats=read(SEATS,{});
 const open=()=>{
  ready=false;ws=new WebSocket(`${location.origin.replace(/^http/,'ws')}/deck-ws?${code?'room='+code:'new=1'}`);const w=ws;
  w.onopen=()=>{heard=Date.now();w.send(JSON.stringify({t:'join',name,token:seats[code]}));clearInterval(beat);beat=setInterval(()=>{if(Date.now()-heard>25000){w.close();lost(w);}else if(w.readyState===1)w.send('ping');},10000);};
  w.onmessage=e=>{if(w!==ws)return;heard=Date.now();if(e.data==='pong')return;const m=JSON.parse(e.data);
   if(m.t==='hello'){ready=true;tries=0;code=m.code;const s={...read(SEATS,{}),[code]:m.token};seats[code]=m.token;write(SEATS,Object.fromEntries(Object.entries(s).slice(-8)));on({t:'up'});}
   if(m.t==='bye'){stop=true;clearInterval(beat);}on(m);};
  w.onclose=()=>lost(w);
 };
 const lost=w=>{if(stop||w!==ws)return;ws=null;clearInterval(beat);
  if(++tries>(ready||seats[code]?20:2)){stop=true;on({t:'bye',why:'サーバーにつながりませんでした。電波を確かめて、もう一度お試しください。'});return;}
  on({t:'down'});timer=setTimeout(open,Math.min(8000,400*2**Math.min(tries,5)));};
 const wake=()=>{if(!stop&&document.visibilityState==='visible'&&!ws){clearTimeout(timer);open();}};document.addEventListener('visibilitychange',wake);
 open();
 return {solo:false,say:m=>{if(ws?.readyState===1)ws.send(JSON.stringify(m));},pace(){},close(){stop=true;clearTimeout(timer);clearInterval(beat);document.removeEventListener('visibilitychange',wake);ws?.close();}};
}
