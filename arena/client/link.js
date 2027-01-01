// 通信対戦と端末内 CPU 戦を同じ形にする。
import {Duel} from '../shared/duel.js';
import {Drill} from '../shared/drill.js';
import {Demo} from '../shared/demo.js';
import {Tutorial} from '../shared/tutorial.js';
import {TICK} from '../shared/config.js';
/** CPUとのレート戦・訓練場・お手本を端末内で動かす。join: {name, trio, rate} か {name, char, done} か {name, char, key} */
export function localLink(onMessage,{mode,...join}){
 const seed=(Math.random()*2**30)|0,room=mode==='lesson'?new Tutorial('LOCAL',{seed}):mode==='demo'?new Demo('LOCAL'):mode==='drill'?new Drill('LOCAL',{seed}):new Duel('LOCAL',{mode,humans:1,seed});let next=performance.now();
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
