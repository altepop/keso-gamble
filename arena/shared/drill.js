// 訓練場。1人用で、端末の中だけで動く。勝敗・トロフィー・KPは付かない。的は止まる・歩く・撃ってくるの3人と、味方が1人。
import {sin} from './math.js';
import {ticks,CHARS,CHAR_IDS} from './config.js';
import {dist,lineClear} from './geometry.js';
import {Room} from './room.js';
import {wallsOf,NO_INPUT} from './sim.js';
const SUPER=['ウルトを使う',(d,e)=>e.type==='super'&&e.id===d.id],HIT=(d,e)=>e.type==='hit'&&e.by===d.id&&!e.pop;
/** キャラごとの課題。[文, 条件(訓練場, 出来事, 自分)]。出来事がない時も毎回1度、空の出来事で確かめる。 */
export const TASKS={
 vdk:[['敵を撃って、印を付ける',HIT],['同じ敵に3回当てて、印をはじけさせる',(d,e)=>!!e.pop&&e.by===d.id],SUPER],
 ishihara:[['近くの敵を殴って、段階を上げる',(d,e)=>e.type==='rise'&&e.id===d.id],['ガジェットで銃に替えて、遠くの敵に当てる',(d,e,p)=>HIT(d,e)&&!!p.alt],SUPER],
 chiba:[['牌を3回投げて、白・發・中を見る',(d,e)=>e.type==='fire'&&e.id===d.id&&(d.fired=(d.fired??0)+1)>=3],['敵に近づいて、1回で4枚以上当てる',(d,e)=>HIT(d,e)&&(d.near=d.now-(d.nearAt??-99)<20?d.near+1:(d.nearAt=d.now,1))>=4],SUPER],
 matsumoto:[['声を敵に当てる',HIT],['声を跳ね返らせて、味方か自分を回復する',(d,e)=>e.type==='heal'&&d.now>d.fireAt&&d.now-d.fireAt<60],SUPER],
 fujimura:[['皿を3枚、地面に残す',(d,e,p,s)=>s.plates.filter(q=>q.by===d.id&&!q.back).length>=3],['ガジェットで皿を呼び戻す',(d,e)=>e.type==='gadget'&&e.id===d.id],['1回の呼び戻しで敵に3枚当て、足止めする',(d,e)=>e.type==='root'],SUPER],
 kobe:[['止まって、遠くの敵に当てる',HIT],['横に動きながら撃って、弾を曲げる',(d,e,p,s)=>s.shots.some(b=>b.by===d.id&&b.turn)],SUPER],
 mechael:[['ガジェットで札束の山を2つ、線がつながる近さに置く',(d,e,p,s)=>s.piles.some(a=>s.piles.some(b=>a!==b&&dist(a,b)<=CHARS.mechael.gadget.link))],['離れて山に札束を当て、つなげて爆発させる',(d,e)=>e.type==='boom'&&e.r===CHARS.mechael.gadget.radius&&(d.chain=d.now-(d.chainAt??-99)<20?d.chain+1:1,d.chainAt=d.now,d.chain>=2)],SUPER],
 nagoya:[['敵にお湯を当てる',HIT],['お湯の中の敵にもう1杯当てて、のぼせさせる',(d,e)=>e.type==='stun'],SUPER],
 sasaki:[['撃ってくる相手に近づいて、腹にためる',(d,e,p)=>p.grit>=600],['ガジェットでこもり、まわりの敵に返す',(d,e)=>HIT(d,e)&&d.ventAt===d.now],SUPER],
};
/** 課題ごとに見せるお手本（demo.js の名前）。最後の「ウルトを使う」は全員同じ。 */
export const SHOWS={vdk:['attack','trait'],ishihara:['attack','gadget'],chiba:['trait','attack'],matsumoto:['attack','attack'],fujimura:['attack','gadget','trait'],kobe:['attack','curve'],mechael:['gadget','gadget'],nagoya:['attack','trait'],sasaki:['trait','gadget']};
const SEATS=[['うごかない的','ishihara'],['動き回る的','chiba'],['撃ってくる相手','vdk']];
const HOME={11:{x:10.5,y:10.5},10:{x:11.5,y:14},12:{x:16.5,y:13.5},20:{x:13.5,y:7.5}};
export class Drill extends Room{
 constructor(id,o={}){super(id,o);this.config.mode='vault';this.mapId='drill';this.chatty=false;this.done=[];}
 join(send,o){const m=super.join(send,o);m.inMatch=true;this.me=m;this.pick(o.char);if(Array.isArray(o.done)){this.done=this.todo.map((_,i)=>o.done[i]===true);this.tell();}return m;}
 lobby(){}
 pick(char){
  if(!Object.hasOwn(CHARS,char??''))char=CHAR_IDS[0];const m=this.me;m.char=char;this.id0=m.id;this.todo=TASKS[char];this.done=this.todo.map(()=>false);this.d={id:m.id,now:0,fireAt:-999,ventAt:-1};
  this.begin([{id:m.id,name:m.name,team:0,char,cpu:false},{id:20,name:'味方',team:0,char:'ishihara',cpu:true},...SEATS.map(([name,c],i)=>({id:[11,10,12][i],name,team:1,char:c,cpu:true}))],3,0);
  const s=this.match;s.hold=0;for(const p of s.players)if(HOME[p.id])Object.assign(p,HOME[p.id]);const p=this.self();p.charge=CHARS[char].charge;this.tell();
 }
 self(){return this.match.players.find(p=>p.id===this.me.id);}
 tell(){this.me.send?.({t:'drill',char:this.me.char,tasks:this.todo.map(([text],i)=>({text,done:this.done[i],show:SHOWS[this.me.char][i]??'super'}))});}
 receive(m,msg){if(msg?.t==='pick')this.pick(msg.char);else if(msg?.t==='in'||msg?.t==='ping')super.receive(m,msg);}
 /** 的の動き。元の場所へ戻り、「動き回る的」は左右に往復し、「撃ってくる相手」は近くに来た時だけ撃つ。 */
 drive(p){
  const s=this.match,h=HOME[p.id],to=p.id===10?{x:h.x+sin(s.tick/45)*2.5,y:h.y}:h,d=dist(p,to),i={...NO_INPUT};
  if(d>.25){const k=Math.min(1,d)*(p.id===10?.8:.6);i.mx=(to.x-p.x)/d*k;i.my=(to.y-p.y)/d*k;}
  const q=this.self();if(p.id===12&&q.alive&&dist(p,q)<5&&s.tick%80===0&&lineClear(p,q,wallsOf(s),.1))Object.assign(i,{fire:1,ax:q.x-p.x,ay:q.y-p.y});
  return i;
 }
 cpuInput(p){return this.drive(p);}
 after(){
  const s=this.match,p=this.self(),d=this.d;d.now=s.tick;s.stopped=s.tick;let fresh=false;
  for(const e of s.events){if(e.type==='fire'&&e.id===p.id)d.fireAt=s.tick;if(e.type==='vent'&&e.id===p.id)d.ventAt=s.tick;}
  for(const e of [{},...s.events])this.todo.forEach(([,ok],i)=>{if(!this.done[i]&&ok(d,e,p,s)){this.done[i]=true;fresh=true;}});
  if(fresh)this.tell();
  // 何度も試せるよう、ウルトは2秒、ガジェットは長くても2秒でまた使え、倒れてもすぐ戻る。
  const c=CHARS[p.char];if(p.charge<c.charge){d.refill??=s.tick+ticks(2);if(s.tick>=d.refill){p.charge=c.charge;d.refill=null;}}else d.refill=null;
  p.gadgetAt=Math.min(p.gadgetAt,s.tick+ticks(2));
  for(const q of s.players){if(!q.alive){q.respawnAt=Math.min(q.respawnAt,s.tick+ticks(1.5));q.lost=true;}else if(q.lost){q.lost=false;if(HOME[q.id])Object.assign(q,HOME[q.id]);q.invulnUntil=0;}}
  // 回復を試せるよう、味方はいつも少し減らしておく。
  const a=s.players.find(q=>q.id===20);if(a.alive&&a.hp>CHARS[a.char].hp*.6)a.hp-=CHARS[a.char].hp*.004;
 }
}
