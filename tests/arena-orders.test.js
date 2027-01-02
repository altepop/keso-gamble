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
 // 1試合ごとの振れが大きいので、8試合の平均で見る。
 for(const seed of [1,2,3,4,5,6,7,8]){
  const s=createMatch({seats:['vdk','matsumoto','chiba','sasaki','kobe','fujimura'].map((char,i)=>({id:i,name:char,team:i<3?0:1,char,cpu:i>0})),size:3,mode,map:MODES[mode].maps[(seed-1)%4],seed}),meta=metaOf(s),orders={1:order,2:order},cpu=s.players.map(p=>createCpu(seed*31+p.id,'hard',p.team?{}:orders)),W=MAPS[s.mapId].w/2;
  while(s.phase!=='end'&&s.tick<ticks(45)){step(s,Object.fromEntries(s.players.map(p=>[p.id,think(cpu[p.id],meta,viewFor(s,p.team,p.id),p.id)])));const a=s.players[0];
   for(const p of s.players.slice(1,3))if(p.alive&&a.alive){sum.x+=Math.abs(p.x-W);sum.y+=p.y;sum.near+=Math.hypot(p.x-a.x,p.y-a.y);sum.n++;}}
 }
 return {wide:sum.x/sum.n,ahead:sum.y/sum.n,near:sum.near/sum.n};
}
for(const mode of ['ball','vault'])test(`立ち回りの指定で、味方の居場所が変わる：${MODES[mode].name}`,()=>{
 const r=Object.fromEntries(ORDERS.map(o=>[o,roam(mode,o)]));
 const say=JSON.stringify(r);for(const o of ['auto','push','guard','near'])assert.ok(r.side.wide>r[o].wide+.8,'サイドが一番外 '+say);
 // サッカーの守る役は味方と一緒に上がるので、居場所は下の試験で場面ごとに見る。
 if(mode==='vault')assert.ok(r.push.ahead>r.guard.ahead+2,'突っ込むは守るより前 '+say);for(const o of ['auto','push','side','guard'])assert.ok(r.near.near<r[o].near,'いっしょにが一番近い '+say);
});
test('サッカーの「守る」は、味方が持てば上がり、敵に持たれたら球より後ろへ戻る',()=>{
 const spot=owner=>{const s=createMatch({seats:['vdk','matsumoto','chiba','sasaki','kobe','fujimura'].map((char,i)=>({id:i,name:char,team:i<3?0:1,char,cpu:i>0})),size:3,mode:'ball',map:'kasen',seed:3}),meta=metaOf(s),cpu=createCpu(5,'hard',{1:'guard',2:'auto'});s.hold=0;s.tick=99;
  // 球は owner が持ったまま動かない。敵は遠く。守る役だけを動かす。
  const at=owner===0?{x:10.5,y:21}:{x:10.5,y:11};s.players.forEach((p,i)=>Object.assign(p,{x:3+i*3,y:i<3?12:31}));Object.assign(s.players[owner],at);Object.assign(s.players[1],{x:6,y:13});Object.assign(s.ball,{...at,owner,team:s.players[owner].team});
  let y=0;for(let i=0;i<150;i++){s.players[1].hp=99999;step(s,{1:{...think(cpu,meta,viewFor(s,0,1),1),fire:0,sup:0,gad:0}});y=s.players[1].y;}return y;};
 const up=spot(0),back=spot(4);assert.ok(up>17,`上がる ${up}`);assert.ok(back<11,`戻る ${back}`);
});
test('球を運ぶCPUは、進む先にお湯を置かれても足踏みせず、回り込んで進む',()=>{
 const run=pools=>{let sum=0;for(let g=0;g<24;g++){const s=createMatch({seats:['vdk','nagoya'].map((char,i)=>({id:i,name:char,team:i,char,cpu:true})),size:1,mode:'ball',map:MODES.ball.maps[g%4],seed:g+1}),meta=metaOf(s),c=createCpu(g*7+1,'hard'),[p,e]=s.players;s.hold=0;s.tick=99;Object.assign(p,{x:4+g%13,y:12.5});let y=p.y;
  for(let t=0;t<150&&p.alive;t++){Object.assign(s.ball,{owner:0,team:0});Object.assign(e,{x:1,y:31.4,hp:9999});if(pools&&t%50===8){const a=Math.atan2(31.8-p.y,10.5-p.x);s.hazards.push({id:5000+t,type:'lob',team:1,by:1,fx:1,fy:31.4,x:p.x+Math.cos(a)*2.6,y:p.y+Math.sin(a)*2.6,r:1.6,damage:950,start:s.tick,at:s.tick+22,volley:5000+t});}
   step(s,{0:{...think(c,meta,viewFor(s,0,0),0),fire:0,sup:0,gad:0}});y=p.y;if(s.phase==='end'||s.hold>s.tick)break;}sum+=y-12.5;}return sum/24;};
 const dry=run(false),wet=run(true);assert.ok(wet>dry*.68,`お湯なし ${dry} お湯あり ${wet}`);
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
