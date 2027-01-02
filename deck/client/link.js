// 部屋とのつなぎ。ひとりの時は端末の中の部屋、みんなの時はサーバーの部屋。main.js からは同じ形に見える。
import {Room} from '../shared/room.js';
const SAVE='keso-deck:solo',SEATS='keso-deck:seats',KPSOLO='keso-deck:kpsolo';
const read=(k,d)=>{try{return JSON.parse(localStorage.getItem(k))??d;}catch{return d;}},write=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v));}catch{}};
export const kpSolo=()=>read(KPSOLO,null);
export const dropKpSolo=()=>write(KPSOLO,null);
export const hasSolo=()=>!!read(SAVE,null)?.game;
/** ひとり。続きがあれば、そこから始まる。 */
export function soloLink({name,fresh=false,pace=1,setup=[]},on){
 const o={keep:d=>write(SAVE,d),pace};let room=null,me=null;const saved=fresh?null:read(SAVE,null);
 const send=m=>queueMicrotask(()=>{if(room)on(m);});
 if(saved?.game)try{room=Room.load(saved,o);const t=saved.members.find(m=>!m.cpu)?.token;me=room.join(send,{name,token:t}).member;}catch{room?.close();room=null;}
 if(!room||!me){room=new Room('',o);me=room.join(send,{name}).member;for(const m of setup)room.receive(me,m);room.receive(me,{t:'cpu',level:'normal'});}
 return {solo:true,say:m=>room?.receive(me,JSON.parse(JSON.stringify(m))),pace:p=>{room.pace=p;},close(){const r=room;room=null;r?.close();}};
}
/** いま遊んでいる試合。取れない時は空。 */
export const liveGames=async()=>{if(AWAY)return [];try{const r=await fetch('/deck-live',{signal:AbortSignal.timeout(8000)});return r.ok?(await r.json()).games??[]:[];}catch{return [];}};
/** ソースの置き場や Discord の枠の中には対戦サーバーがない。その時は遊べる場所を返す。 */
export const AWAY=/\.(github\.io|discordsays\.com)$/.test(location.hostname)?'https://keso-arena-lab.keso-arena.workers.dev/deck/':null;
/** solo: KPつきで、CPUとだけ遊ぶ部屋。勝ち負けをサーバーが確かめるため、端末の中では進めない。 */
export function roomLink({name,code=null,session=null,solo=false,watch=false,fast=false,setup=[]},on){
 let ws=null,tries=0,stop=false,timer=null,beat=null,heard=0,ready=false;const seats=read(SEATS,{});
 const open=()=>{
  ready=false;ws=new WebSocket(`${location.origin.replace(/^http/,'ws')}/deck-ws?${code?'room='+code:'new=1'}`);const w=ws;
  w.onopen=()=>{heard=Date.now();w.send(JSON.stringify({t:'join',...(watch&&{watch}),name,token:seats[code],...(session&&{session})}));clearInterval(beat);beat=setInterval(()=>{if(Date.now()-heard>25000){w.close();lost(w);}else if(w.readyState===1)w.send('ping');},10000);};
  w.onmessage=e=>{if(w!==ws)return;heard=Date.now();if(e.data==='pong')return;const m=JSON.parse(e.data);
   if(m.t==='hello'&&m.watch){watch=ready=true;tries=0;on({t:'up'});}else if(m.t==='hello'){if(!code)setup.forEach(say);if(solo){write(KPSOLO,m.code);say({t:'shut'});say({t:'pace',fast});if(!code)say({t:'cpu',level:'normal'});}ready=true;tries=0;code=m.code;const s={...read(SEATS,{}),[code]:m.token};seats[code]=m.token;write(SEATS,Object.fromEntries(Object.entries(s).slice(-8)));on({t:'up'});}
   if(m.t==='bye'){if(solo&&!ready)write(KPSOLO,null);stop=true;clearInterval(beat);}on(m);};
  w.onclose=()=>lost(w);
 };
 const lost=w=>{if(stop||w!==ws)return;ws=null;clearInterval(beat);
  if(++tries>(ready||seats[code]?20:2)){stop=true;on({t:'bye',why:'サーバーにつながりませんでした。電波を確かめて、もう一度お試しください。'});return;}
  on({t:'down'});timer=setTimeout(open,Math.min(8000,400*2**Math.min(tries,5)));};
 const wake=()=>{if(!stop&&document.visibilityState==='visible'&&!ws){clearTimeout(timer);open();}};document.addEventListener('visibilitychange',wake);
 const say=m=>{if(ws?.readyState===1)ws.send(JSON.stringify(m));};
 open();
 return {solo,get kp(){return !!session&&!watch;},get watch(){return watch;},say,pace:p=>say({t:'pace',fast:p<1}),close(){stop=true;clearTimeout(timer);clearInterval(beat);document.removeEventListener('visibilitychange',wake);ws?.close();}};
}
