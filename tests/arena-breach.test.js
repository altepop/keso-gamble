import test from 'node:test';
import assert from 'node:assert/strict';
import {createMatch,viewFor} from '../arena/shared/sim.js';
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
 assert.equal(ask('chiba',{hp:0}),null);assert.equal(ask('kobe',{hp:0,level:'easy'}),null);
});
test('敵をねらうウルトでも、自分のゴール前の壁は壊さない',()=>{
 const r=ask('kobe',{at:{x:10.5,y:20},foe:{x:10.5,y:28}});assert.ok(!r||r.o.ay<0);
});
