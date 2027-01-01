// 自機の予測と他者の補間。結果は決めず、サーバーの写しを滑らかに見せるだけ。
import {MAPS,TICK,DT} from '../shared/config.js';
import {PACE} from '../shared/demo.js';
import {moveStep,solidOf} from '../shared/sim.js';
const DELAY=3; // 他者は3コマ（100ms）過去を描く
export class Game{
 constructor(start,link){this.meta=start.meta;this.team=start.team;this.me=start.me;this.map=MAPS[start.meta.mapId];this.info=Object.fromEntries(start.meta.players.map(p=>[p.id,p]));
  Object.assign(this,{link,snaps:[],clock:0,seq:0,pending:[],pred:null,prev:null,off:{x:0,y:0},acc:0,events:[],corrections:[],rate:start.meta.demo?PACE:1});}
 get view(){return this.snaps.at(-1);}
 self(){return this.view?.players.find(p=>p.id===this.me);}
 walls(v=this.view){return [...solidOf(this.meta.mapId,this.meta.mode==='ball'&&v.ot!==null),...this.map.wood.filter((_,i)=>v.wood[i]>0),...v.walls];}
 get frozen(){return !!this.view&&this.view.k<this.view.h;}
 snap(m){
  const v=m.v;if(this.view&&v.k<=this.view.k)return;this.snaps.push(v);if(this.snaps.length>20)this.snaps.shift();this.events.push(...m.e);
  const gap=v.k-this.clock;if(Math.abs(gap)>8)this.clock=v.k;else this.clock+=gap*.1;
  this.pending=this.pending.filter(i=>i.s>m.ack);const p=this.self();
  if(!p?.alive||this.meta.demo){this.pred=this.prev=null;this.off={x:0,y:0};return;}
  const q={x:p.x,y:p.y,dash:p.mv.dash&&{...p.mv.dash},push:p.mv.push&&{...p.mv.push},spd:p.mv.spd},walls=this.walls(),old=this.pred;let before={...q};
  if(!this.frozen)for(const i of this.pending){before={x:q.x,y:q.y};moveStep(q,i,walls,this.map);}
  if(old){const dx=old.x-q.x,dy=old.y-q.y,d=Math.hypot(dx,dy);this.corrections.push(d);if(this.corrections.length>900)this.corrections.shift();
   if(d>3)this.off={x:0,y:0};else{this.off.x+=dx;this.off.y+=dy;}}
  this.pred=q;this.prev=before;
 }
 update(dt,read){
  if(!this.view)return;this.clock+=dt*TICK*this.rate;if(this.meta.demo)this.clock=Math.min(this.clock,this.view.k+2); // お手本は説明のたびに止まるので、先へ行きすぎない
  this.acc=Math.min(this.acc+dt,.2);const k=Math.exp(-dt*14);this.off.x*=k;this.off.y*=k;
  while(this.acc>=DT){this.acc-=DT;if(this.me===null||this.meta.demo||this.view.ph==='end')continue;
   const input=read(),i={...input,s:++this.seq};this.link.send({t:'in',...i});
   if(this.pred&&!this.frozen){this.pending.push(i);if(this.pending.length>60)this.pending.shift();this.prev={x:this.pred.x,y:this.pred.y};moveStep(this.pred,i,this.walls(),this.map);}}
 }
 /** 描画用の選手一覧。 */
 players(){
  const v=this.view,at=this.clock-DELAY;let a=this.snaps[0],b=a;
  for(const s of this.snaps){if(s.k<=at)a=s;b=s;if(s.k>at)break;}
  const t=b.k>a.k?Math.min(1,Math.max(0,(at-a.k)/(b.k-a.k))):0;
  return v.players.map(p=>{
   if(p.id===this.me&&this.pred&&p.alive){const u=this.acc/DT;return {...p,x:this.prev.x+(this.pred.x-this.prev.x)*u+this.off.x,y:this.prev.y+(this.pred.y-this.prev.y)*u+this.off.y};}
   const q=b.players.find(x=>x.id===p.id),o=a.players.find(x=>x.id===p.id);
   if(q?.x===undefined||p.x===undefined)return {...p,x:undefined};
   if(o?.x===undefined||Math.hypot(q.x-o.x,q.y-o.y)>3)return {...p,x:q.x,y:q.y,f:q.f};
   return {...p,x:o.x+(q.x-o.x)*t,y:o.y+(q.y-o.y)*t,f:q.f};
  });
 }
}
