// 通信対戦と端末内 CPU 戦を同じ形にする。
import {Duel} from '../shared/duel.js';
import {Drill} from '../shared/drill.js';
import {Demo} from '../shared/demo.js';
import {Tutorial} from '../shared/tutorial.js';
import {SoloPlay,SOLO,pack} from '../shared/solo.js';
import {TICK,RULE_VERSION} from '../shared/config.js';
/** CPUとのレート戦・訓練場・お手本を端末内で動かす。join: {name, trio, rate} か {name, char, done} か {name, char, key} */
export function localLink(onMessage,{mode,...join}){
 const seed=(Math.random()*2**30)|0,room=mode==='lesson'?new Tutorial('LOCAL',{seed}):mode==='demo'?new Demo('LOCAL'):mode==='drill'?new Drill('LOCAL',{seed}):new Duel('LOCAL',{mode,humans:1,seed});let next=performance.now();
 // 通信と同じく文字列を経由し、サーバー側の状態を画面が直接書き換えられないようにする。
 const member=room.join(m=>{const t=JSON.stringify(m);queueMicrotask(()=>onMessage(JSON.parse(t)));},{...join,newToken:'local'});
 const timer=setInterval(()=>{const now=performance.now();if(now-next>400)next=now;while(next<=now){room.tick();next+=1000/TICK;}},4);
 return {local:true,send:m=>room.receive(member,m),close:()=>clearInterval(timer)};
}
export function socketLink(url,hello,onMessage,onState){
 // 電波が切れても、端末は何十秒も気づかないことがある。何も届かない時間を自分で数え、早めにつなぎ直す。
 const EVERY=500,QUIET=5,GIVEUP=30000;
 let ws=null,closed=false,room=hello.room,token=null,quiet=0,lostAt=null,again=0;const queue=[];
 const finish=why=>{closed=true;clearInterval(watch);clearInterval(beat);clearTimeout(again);drop();if(why)onState(why);};
 const drop=()=>{if(!ws)return;const old=ws;ws=null;old.onopen=old.onmessage=old.onclose=null;try{old.close();}catch{}};
 const lost=()=>{
  if(closed)return;drop();if(!token){finish('failed');return;}
  const now=performance.now(),first=lostAt===null;lostAt??=now;if(now-lostAt>GIVEUP){finish('failed');return;}
  onState('retry');clearTimeout(again);again=setTimeout(connect,first?0:700);
 };
 const connect=()=>{
  if(closed)return;quiet=0;const s=ws=new WebSocket(url);
  s.onopen=()=>{quiet=0;s.send(JSON.stringify(token?{t:'join',name:hello.name,room,token}:hello));for(const m of queue.splice(0))s.send(m);};
  s.onmessage=e=>{quiet=0;const m=JSON.parse(e.data);
   if(m.t==='welcome'){room=m.room;token=m.token;lostAt=null;onState('open');}
   if(m.t==='error')finish();
   onMessage(m);};
  s.onclose=e=>{if(e.code===4001)finish('replaced');else lost();};
 };
 // 最初の接続は、混んだ回線でも待つ。
 const watch=setInterval(()=>{if(ws&&++quiet>=(token?QUIET:30))lost();},EVERY),beat=setInterval(()=>{if(ws?.readyState===1)ws.send(JSON.stringify({t:'ping',c:performance.now()}));},1000);
 connect();
 return {local:false,send:m=>{const t=JSON.stringify(m);if(ws?.readyState===1)ws.send(t);else if(!['in','run','go','quit'].includes(m.t))queue.push(t);},close:()=>finish()};
}
/** KPつきのCPU戦。試合は端末の中で進め、操作の記録だけをサーバーへ送る。途中で電波が切れても、試合は止まらない。 */
export function soloLink(url,hello,onMessage,onState){
 let room=null,member=null,timer=0,lead=null,sent=0,ended=false,dead=false,closed=false,code='';
 const wait=setTimeout(()=>{if(!room&&!closed){net.close();onState('failed');}},9000);
 const off=()=>{if(!dead){dead=true;onMessage({t:'kp',error:'down'});}};
 const net=socketLink(url,{...hello,t:'solo',here:true,v:RULE_VERSION},m=>{
  if(closed)return;
  if(m.t==='welcome'){code=m.room;return;}
  if(['pong','end','lobby'].includes(m.t))return; // 試合の進みと終わりは、端末の中の部屋が知らせる
  if(m.t==='solo'){fresh=false;if(room)resend(0);else begin(m);return;}
  if(m.t==='at'){for(const k of room?.marks.keys()??[])if(k<m.n)room.marks.delete(k);if(fresh){fresh=false;resend(m.n);}return;}
  if(m.t==='error'){if(!room){clearTimeout(wait);onMessage(m);}else off();return;}
  onMessage(m);
 },s=>{if(s==='retry')fresh=true;if(s==='open'){if(room&&!dead)onState('back');return;}if(s==='retry'){if(room&&!dead)onState('away');return;}if(!room){clearTimeout(wait);onState(s);}else if(s==='replaced')onState(s);else off();});
 let fresh=false;
 const go=()=>net.send({t:'go',i:lead,orders:room.sides[0].orders});
 const resend=n=>{if(lead===null)return;go();sent=n;flush(ended);};
 /** まとまった分から送る。終わった時は残りも全部送る。 */
 function flush(all=false){
  if(dead||lead===null||fresh)return;const log=room.log;
  while(log.length-sent>=SOLO.chunk||all&&log.length>sent){const end=Math.min(log.length,sent+SOLO.chunk-sent%SOLO.chunk),sum=room.marks.get(end);net.send({t:'run',at:sent,in:pack(log.slice(sent,end)),...(sum!==undefined&&{sum})});sent=end;}
 }
 function begin({seed,map}){
  clearTimeout(wait);room=new SoloPlay(code,{mode:hello.mode,seed,map});let next=performance.now();
  member=room.join(m=>{const t=JSON.stringify(m);queueMicrotask(()=>{if(closed)return;const x=JSON.parse(t);if(x.t==='start'&&lead===null){lead=room.sides[0].lead;go();}onMessage(x);if(x.t==='end'){ended=true;flush(true);}});},{name:hello.name,trio:hello.trio,cups:hello.cups,orders:hello.orders,rate:hello.rate,newToken:'local'});
  timer=setInterval(()=>{const now=performance.now();if(now-next>400)next=now;while(next<=now){room.tick();next+=1000/TICK;}if(!ended)flush();},4);
 }
 return {local:true,solo:true,send:m=>{if(room)room.receive(member,m);},close:()=>{if(closed)return;closed=true;clearTimeout(wait);clearInterval(timer);if(lead!==null&&!ended)net.send({t:'quit'});net.close();}};
}
