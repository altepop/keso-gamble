// 味方への立ち回りの指定。選んだとおりに動きが変わり、相手には見えず、サーバーでも同じ試合になる。
import test from 'node:test';
import assert from 'node:assert/strict';
import {createMatch,step,viewFor} from '../arena/shared/sim.js';
import {createCpu,think,metaOf,ORDERS,cleanOrder} from '../arena/shared/cpu.js';
import {MAPS,MODES,ticks} from '../arena/shared/config.js';
import {Duel} from '../arena/shared/duel.js';
import {readBook,applyMatch,career} from '../arena/shared/trophies.js';

/** 同じ試合を指定だけ変えて1分ずつ進め、指定した2人の居場所の平均を測る。 */
function roam(mode,order){
 const sum={x:0,y:0,near:0,n:0};
 for(const seed of [1,2,3,4]){
  const s=createMatch({seats:['vdk','matsumoto','chiba','sasaki','kobe','fujimura'].map((char,i)=>({id:i,name:char,team:i<3?0:1,char,cpu:i>0})),size:3,mode,map:MODES[mode].maps[seed-1],seed}),meta=metaOf(s),orders={1:order,2:order},cpu=s.players.map(p=>createCpu(seed*31+p.id,'hard',p.team?{}:orders)),W=MAPS[s.mapId].w/2;
  while(s.phase!=='end'&&s.tick<ticks(60)){step(s,Object.fromEntries(s.players.map(p=>[p.id,think(cpu[p.id],meta,viewFor(s,p.team,p.id),p.id)])));const a=s.players[0];
   for(const p of s.players.slice(1,3))if(p.alive&&a.alive){sum.x+=Math.abs(p.x-W);sum.y+=p.y;sum.near+=Math.hypot(p.x-a.x,p.y-a.y);sum.n++;}}
 }
 return {wide:sum.x/sum.n,ahead:sum.y/sum.n,near:sum.near/sum.n};
}
for(const mode of ['ball','vault'])test(`立ち回りの指定で、味方の居場所が変わる：${MODES[mode].name}`,()=>{
 const r=Object.fromEntries(ORDERS.map(o=>[o,roam(mode,o)]));
 const say=JSON.stringify(r);for(const o of ['auto','push','guard','near'])assert.ok(r.side.wide>r[o].wide+.8,'サイドが一番外 '+say);
 assert.ok(r.push.ahead>r.guard.ahead+2,'突っ込むは守るより前 '+say);for(const o of ['auto','push','side','guard'])assert.ok(r.near.near<r[o].near,'いっしょにが一番近い '+say);
});
test('指定は選ぶ画面で変えられ、知らない値は「おまかせ」になり、相手には見えない',()=>{
 const seen=[[],[]],d=new Duel('X',{seed:5,humans:2}),[a,b]=[0,1].map(i=>d.join(m=>seen[i].push(m),{name:'p'+i,newToken:'t'+i,trio:['vdk','sasaki','matsumoto'],orders:{sasaki:'side',matsumoto:'<b>'}}));
 assert.deepEqual(d.sides[0].orders,['auto','side','auto']);d.receive(a,{t:'order',i:2,v:'guard'});d.receive(a,{t:'order',i:9,v:'push'});d.receive(a,{t:'lead',i:1,lock:true});d.receive(a,{t:'order',i:0,v:'push'});
 assert.deepEqual(d.sides[0].orders,['auto','side','guard']);
 const mine=seen[0].findLast(m=>m.t==='draft'),theirs=seen[1].findLast(m=>m.t==='draft');assert.deepEqual(mine.sides[0].orders,['auto','side','guard']);assert.equal(theirs.sides[0].orders,undefined);assert.equal(mine.sides[1].orders,undefined);
 d.receive(b,{t:'lead',lock:true});d.tick();
 // 先頭は佐々木。残りは VDK（おまかせ）・松本（守る）の順に座る。
 assert.deepEqual(d.match.players.filter(p=>p.team===0&&p.cpu).map(p=>[p.char,d.cpus[p.id].orders[p.id]]),[['vdk','auto'],['matsumoto','guard']]);
 for(const p of d.match.players.filter(p=>p.team===1&&p.cpu))assert.ok(!Object.hasOwn(d.cpus[p.id].orders,1001),'相手の指定を知らない');
 assert.equal(cleanOrder(null),'auto');assert.equal(cleanOrder('constructor'),'auto');
});
test('通算の記録：全キャラ・全モードの合計',()=>{
 let b=readBook(null);for(const [c,m] of [['vdk','ball'],['vdk','vault'],['kobe','ball']])b=applyMatch(b,c,m,'win','easy').book;const c=career(b);assert.equal(c.now,24);assert.equal(c.win,3);assert.equal(c.kp,0);
 assert.equal(career(readBook({vdk:{ball:{n:10,best:130}}})).kp,8000);
});
