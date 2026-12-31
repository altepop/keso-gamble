// 通信対戦と端末内 CPU 戦を同じ形にする。
import {Duel} from '../shared/duel.js';
import {TICK} from '../shared/config.js';
/** 全員CPUの試合を観戦する。speed で早送り、skip で最後まで計算する。 */
export function showLink(onMessage,show){
 let speed=1,due=0,last=performance.now(),done=false;show.join(m=>{const t=JSON.stringify(m);queueMicrotask(()=>{if(!done)onMessage(JSON.parse(t));});},{name:'観戦',newToken:'show'});show.open();
 const timer=setInterval(()=>{const now=performance.now();due=Math.min(due+(now-last)*speed,400);last=now;while(due>=1000/TICK){due-=1000/TICK;show.tick();}},4);
 const close=()=>{done=true;clearInterval(timer);};
 return {local:true,send(){},close,set speed(v){speed=v;},skip(){close();return show.run();}};
}
/** CPUとのレート戦を端末内で動かす。join: {name, trio, rate} */
export function localLink(onMessage,{mode,...join}){
 const room=new Duel('LOCAL',{mode,humans:1,seed:(Math.random()*2**30)|0});let next=performance.now();
 // 通信と同じく文字列を経由し、サーバー側の状態を画面が直接書き換えられないようにする。
 const member=room.join(m=>{const t=JSON.stringify(m);queueMicrotask(()=>onMessage(JSON.parse(t)));},{...join,newToken:'local'});
 const timer=setInterval(()=>{const now=performance.now();if(now-next>400)next=now;while(next<=now){room.tick();next+=1000/TICK;}},4);
 return {local:true,send:m=>room.receive(member,m),close:()=>clearInterval(timer)};
}
export function socketLink(url,hello,onMessage,onState){
 let ws,closed=false,tries=0,room=hello.room,token=null;const queue=[];
 const connect=()=>{
  ws=new WebSocket(url);
  ws.onopen=()=>{ws.send(JSON.stringify(token?{t:'join',name:hello.name,room,token}:hello));for(const m of queue.splice(0))ws.send(m);};
  ws.onmessage=e=>{const m=JSON.parse(e.data);
   if(m.t==='welcome'){room=m.room;token=m.token;tries=0;onState('open');}
   if(m.t==='error')closed=true;
   onMessage(m);};
  ws.onclose=e=>{if(closed)return;if(e.code===4001){closed=true;onState('replaced');return;}
   if(++tries>8||!token){closed=true;onState('failed');return;}onState('retry');setTimeout(connect,Math.min(4000,250*2**tries));};
 };
 connect();const beat=setInterval(()=>{if(ws.readyState===1)ws.send(JSON.stringify({t:'ping',c:performance.now()}));},1000);
 return {local:false,send:m=>{const t=JSON.stringify(m);if(ws.readyState===1)ws.send(t);else if(m.t!=='in')queue.push(t);},close:()=>{closed=true;clearInterval(beat);ws.close();}};
}
