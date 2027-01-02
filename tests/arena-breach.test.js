import test from 'node:test';
import assert from 'node:assert/strict';
import {createMatch,step,viewFor} from '../arena/shared/sim.js';
import {createCpu,think,metaOf} from '../arena/shared/cpu.js';
import {CHARS,MAPS} from '../arena/shared/config.js';
import {segRect} from '../arena/shared/geometry.js';
/** ウルトがたまった1人だけを置き、しばらく考えさせて、ウルトを使った時の入力を返す。 */
function ask(char,{level='hard',at={x:10.5,y:15},foe={x:1,y:1},hp=1}={}){
 const s=createMatch({seats:[{id:0,name:'自分',team:1,char,cpu:true},{id:1,name:'敵',team:0,char:'vdk',cpu:true}],size:1,mode:'ball',map:'field',seed:5});s.hold=0;s.tick=90;
 const [me,he]=s.players;Object.assign(me,at,{charge:CHARS[char].charge});Object.assign(he,foe);he.alive=!!hp;s.ball.x=10.5;s.ball.y=13;s.ball.owner=null;
 const cpu=createCpu(3,level),meta=metaOf(s);for(let i=0;i<200;i++){s.tick++;const o=think(cpu,meta,viewFor(s,1,0),0);if(o.sup)return {o,me};}return null;
}
test('上手いCPUは、相手ゴール前の壁をウルトで壊しに行く',()=>{
 for(const char of ['kobe','ishihara','mechael','sasaki']){const at=char==='kobe'?{x:10.5,y:15}:char==='sasaki'?{x:10.5,y:8}:{x:10.5,y:10.5},r=ask(char,{at,hp:0});assert.ok(r,char);assert.ok(r.o.ay<0,char+' は相手ゴールの方へ撃つ');
  if(char==='kobe'){const d=Math.hypot(r.o.ax,r.o.ay),hit=MAPS.field.wood.filter(w=>segRect(r.me.x,r.me.y,r.me.x+r.o.ax/d*14,r.me.y+r.o.ay/d*14,w,.5)<=1&&w.y<9);assert.ok(hit.length>0);}}
});
test('壁を壊せないキャラと、狙いが下手なCPUは、壁のためにウルトを使わない',()=>{
 assert.equal(ask('matsumoto',{hp:0}),null);assert.equal(ask('kobe',{hp:0,level:'easy'}),null);
});
test('敵をねらうウルトでも、自分のゴール前の壁は壊さない',()=>{
 const r=ask('kobe',{at:{x:10.5,y:20},foe:{x:10.5,y:28}});assert.ok(!r||r.o.ay<0);
});
test('千葉が、倒れる敵に余分に弾を当てても、回復はマイナスにならず試合も止まらない',()=>{
 const s=createMatch({seats:[{id:0,name:'千葉',team:0,char:'chiba'},{id:1,name:'敵',team:1,char:'vdk'}],size:1,mode:'ball',map:'field',seed:5});s.hold=0;s.tick=90;
 const [a,b]=s.players;Object.assign(a,{x:10.5,y:14,hp:200,combatAt:s.tick});Object.assign(b,{x:10.5,y:16,hp:10});
 for(let i=0;i<3;i++)s.shots.push({id:900+i,team:0,by:0,x:10.5,y:15.7,vx:0,vy:20,left:3,damage:900,r:.2,range:10,kind:1,volley:900+i});
 step(s,{});assert.equal(b.alive,false);assert.equal(a.alive,true);assert.ok(a.hp>=200,String(a.hp));
});
test('上手いCPUは、人数が同じで敵がにらむ球は拾わず戦い、敵が倒れたら拾いに行く',()=>{
 const go=(level,dead)=>{const s=createMatch({seats:[{id:0,name:'自分',team:0,char:'vdk',cpu:true},{id:1,name:'敵',team:1,char:'vdk',cpu:true}],size:1,mode:'ball',map:'kasen',seed:5});s.hold=0;s.tick=90;
  const [me,he]=s.players;Object.assign(me,{x:10.5,y:14});Object.assign(he,{x:10.5,y:19.5,alive:!dead,respawnAt:999});Object.assign(s.ball,{x:10.5,y:16.5,owner:null});
  const cpu=createCpu(3,level),meta=metaOf(s);let y=0;for(let i=0;i<30;i++){s.tick++;y+=think(cpu,meta,viewFor(s,0,0),0).my;}return y/30;};
 assert.ok(go('hard',true)>.9);assert.ok(go('hard',false)<.6,String(go('hard',false)));assert.ok(go('easy',false)>.9);
});
