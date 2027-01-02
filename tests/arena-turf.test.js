// 草むらを刈る規則と、人数で勝っている時のCPU。
import test from 'node:test';import assert from 'node:assert/strict';
import {createMatch,step,viewFor,isHidden} from '../arena/shared/sim.js';import {createCpu,think,metaOf} from '../arena/shared/cpu.js';
import {CHARS,MAPS,ticks,ruleOf} from '../arena/shared/config.js';import {turf,packCut,isCut} from '../arena/shared/geometry.js';
const make=(char,mode='ball',map='field')=>{const s=createMatch({seats:[char,'matsumoto','vdk','vdk','vdk','vdk'].map((c,i)=>({id:i,name:c,team:i<3?0:1,char:c,cpu:true})),size:3,mode,map,seed:4});s.hold=0;s.tick=99;s.players.forEach((p,i)=>Object.assign(p,{invulnUntil:0,x:1+i*3.5,y:i<3?4:29}));return s;};
const center=b=>({x:b.x+b.w/2,y:b.y+b.h/2});

test('延長に入ると草も全部なくなり、隠れられない',()=>{
 const s=make('vdk'),b=center(MAPS.field.bush[0]),p=s.players[0];Object.assign(p,b);Object.assign(s.ball,{x:10.5,y:16.5});step(s);assert.equal(isHidden(s,p),true);assert.equal(viewFor(s,0,0).cut,undefined);
 s.stopped=0;s.tick=ticks(ruleOf(s).time)-1;s.hold=0;step(s);assert.equal(s.phase,'overtime');const v=viewFor(s,0,0),n=turf(MAPS.field).length;assert.equal(s.cut.length,n);for(let i=0;i<n;i++)assert.ok(isCut(v.cut,i));
 for(const q of s.players){Object.assign(q,b);q.revealUntil=q.invulnUntil=0;}assert.equal(isHidden(s,s.players[0]),false);
});
test('ウルトが当たった所は、壁も草も消える。離れた所は残る',()=>{
 for(const char of ['ishihara','chiba','fujimura','kobe','mechael','nagoya','sasaki']){
  const wood=MAPS.yabu.wood.findIndex(w=>w.look==='stone'&&w.x===5&&w.y===8),grass=turf(MAPS.yabu).findIndex(b=>b.x===6&&b.y===8);assert.ok(wood>=0&&grass>=0);
  const s=make(char,'ball','yabu'),p=s.players[0],u=CHARS[char].super;Object.assign(p,{x:3.4,y:8.5,charge:CHARS[char].charge});
  // 2.5マス先をねらう。壁の向こうの草まで届く。
  step(s,{0:{sup:1,ax:2.7,ay:0}});for(let i=0;i<ticks(2.2);i++)step(s);
  assert.ok(s.wood[wood].hp<=0,`${char} の壁`);assert.ok(s.cut.includes(grass),`${char} の草`);assert.ok(s.cut.length<turf(MAPS.yabu).length/2,`${char} は全部は刈らない`);assert.ok(u.range);
 }
});
test('ふつうの攻撃では草が減らず、刈られた並びは送っても同じに戻る',()=>{
 const s=make('sasaki','ball','yabu'),p=s.players[0];Object.assign(p,{x:6.5,y:8.5});for(let i=0;i<60;i++)step(s,{0:{fire:1,ax:1,ay:0}});assert.equal(s.cut.length,0);
 const cut=[0,3,4,17,22],t=packCut(cut,23);for(let i=0;i<23;i++)assert.equal(isCut(t,i),cut.includes(i));
});
test('人数で勝っている間、守り役は自陣で立ち止まらず前へ上がる',()=>{
 const s=make('vdk'),meta=metaOf(s),cpu=createCpu(9,'hard');for(const q of s.players.slice(4))Object.assign(q,{alive:false,respawnAt:99999});
 Object.assign(s.players[0],{x:10.5,y:9});Object.assign(s.players[1],{x:9,y:17});Object.assign(s.players[2],{x:13,y:17});Object.assign(s.players[3],{x:1.5,y:29});Object.assign(s.ball,{x:10.5,y:18,owner:null});
 for(let i=0;i<75;i++){Object.assign(s.ball,{x:10.5,y:18,vx:0,vy:0,owner:null});Object.assign(s.players[1],{x:9,y:16});Object.assign(s.players[2],{x:12,y:16});step(s,{0:think(cpu,meta,viewFor(s,0,0),0)});}
 assert.ok(s.players[0].y>10.5,String(s.players[0].y));
});
