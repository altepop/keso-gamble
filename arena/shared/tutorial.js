// はじめての案内。歩く→撃つ→ウルト→ボールを持つ→ゴール、を1つずつ試す。端末の中だけで動き、勝敗もKPもない。
import {CHARS,CHAR_IDS,MAPS,ticks} from './config.js';
import {dist} from './geometry.js';
import {Room} from './room.js';
import {NO_INPUT} from './sim.js';
export const STEPS=['move','hit','super','grab','goal'],SPOT={x:10.5,y:12.5},NEED=2;
const ME={x:10.5,y:9.5},FOE={x:10.5,y:16},BALL_AT={x:10.5,y:19};
export class Tutorial extends Room{
 constructor(id,o={}){super(id,o);this.config.mode='ball';this.mapId='field';this.chatty=false;this.now=0;this.hits=0;}
 lobby(){}
 join(send,o){
  const m=super.join(send,o),char=Object.hasOwn(CHARS,o.char??'')?o.char:CHAR_IDS[0];m.inMatch=true;this.me=m;
  this.begin([{id:m.id,name:m.name,team:0,char,cpu:false},{id:10,name:'まと',team:1,char:'ishihara',cpu:true}],3,0);return m;
 }
 sendStart(m){const s=this.match;s.hold=0;Object.assign(this.self(),ME);Object.assign(this.foe(),FOE);Object.assign(s.ball,BALL_AT);this.meta.lesson=1;super.sendStart(m);this.tell();}
 self(){return this.match.players.find(p=>p.id===this.me.id);}
 foe(){return this.match.players.find(p=>p.id===10);}
 tell(){const s=this.match,at={move:SPOT,hit:this.foe(),super:null,grab:s.ball,goal:{x:10.5,y:31}}[STEPS[this.now]];this.me.send?.({t:'lesson',step:this.now,at:at&&{x:at.x,y:at.y},hits:this.hits});}
 receive(m,msg){if(msg?.t==='in'||msg?.t==='ping')super.receive(m,msg);}
 cpuInput(){return {...NO_INPUT};}
 after(){
  const s=this.match,p=this.self(),f=this.foe(),b=s.ball,key=STEPS[this.now],was=[this.now,this.hits];if(!key)return;
  s.stopped=s.tick;
  // ボールを使う段までは触っても持たない。その間は弾とウルトの練習ができる。
  if(this.now<3)Object.assign(b,BALL_AT,{vx:0,vy:0,owner:null,barred:p.id,until:s.tick+2});
  if(key==='move'&&dist(p,SPOT)<.9)this.now++;
  for(const e of s.events){
   if(key==='hit'&&e.type==='hit'&&e.by===p.id&&this.volley!==s.tick){if(s.tick-(this.hitAt??-99)>12){this.hits++;this.hitAt=s.tick;}if(this.hits>=NEED)this.now=2;}
   if(key==='super'&&e.type==='super'&&e.id===p.id)this.now=3;
   if(key==='goal'&&e.type==='goal'&&e.team===p.team)this.now=5;
  }
  if(key==='grab'&&b.owner===p.id)this.now=4;
  p.charge=this.now===2?CHARS[p.char].charge:0;
  // まとは倒れても同じ場所へすぐ戻る。ゴールの前には立たせない。
  if(!f.alive){f.respawnAt=Math.min(f.respawnAt,s.tick+ticks(1));this.fell=true;}else if(this.fell){this.fell=false;Object.assign(f,FOE,{invulnUntil:0});}
  if(this.now!==was[0]||this.hits!==was[1])this.tell();
 }
}
