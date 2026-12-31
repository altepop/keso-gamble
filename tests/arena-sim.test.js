import test from 'node:test';
import assert from 'node:assert/strict';
import {createMatch,step,viewFor,eventsFor,openWindows,resultOf,cleanInput,isHidden,moveStep,wallsOf} from '../arena/shared/sim.js';
import {CHARS,MAPS,TICK,ticks,RADIUS} from '../arena/shared/config.js';
import {circleHitsRect,inRect,dist} from '../arena/shared/geometry.js';
import {createCpu,think,metaOf} from '../arena/shared/cpu.js';

const map=MAPS.station,still={mx:0,my:0,ax:0,ay:0,fire:0,sup:0,use:0};
// 1対1。伝票の生成と自動勝敗に邪魔されない位置から始める。
function duel(a='vdk',b='vdk',opt={}){
 const s=createMatch({seats:[{id:1,name:'甲',team:0,char:a},{id:2,name:'乙',team:1,char:b}],size:1,seed:3,...opt});s.first=0;
 return [s,...s.players];
}
const put=(p,x,y,extra={})=>Object.assign(p,{x,y},extra);
const run=(s,n,inputs={})=>{const events=[];for(let i=0;i<n;i++){step(s,typeof inputs==='function'?inputs(i):inputs);events.push(...s.events);}return events;};
const W=map.windows[0];

test('地図は両陣営で対称、出現・窓口・ベルは壁に埋まらない',()=>{
 const flip=r=>({x:r.x,y:map.h-r.y-r.h,w:r.w,h:r.h}),same=(a,b)=>a.x===b.x&&a.y===b.y&&a.w===b.w&&a.h===b.h;
 for(const k of ['stone','wood','bush'])for(const r of map[k])assert.ok(map[k].some(q=>same(q,flip(r))),k);
 for(const p of [...map.spawn,...map.exits.flat(),...map.windows,...map.bells,map.slip])assert.ok(![...map.stone,...map.wood].some(r=>circleHitsRect(p.x,p.y,RADIUS,r)));
 for(const w of map.windows)assert.ok(!map.bush.some(b=>circleHitsRect(w.x,w.y,1.3,b)),'窓口直近の草');
});
test('0.8秒とどまると全枚入金し、攻撃・移動・被弾で進捗を失う',()=>{
 const [s,p,e]=duel();put(e,20,16);put(p,W.x,W.y,{slips:3});run(s,23);assert.equal(s.score[0],0);assert.equal(p.dep,23);step(s);assert.equal(s.score[0],3);assert.equal(p.slips,0);
 put(p,W.x,W.y,{slips:1});run(s,10);step(s,{1:{...still,fire:1,ay:-5}});assert.equal(p.dep,0,'攻撃');
 run(s,20);assert.ok(p.dep>0);put(p,W.x,W.y-3);step(s);assert.equal(p.dep,0,'範囲外');
 put(p,W.x,W.y);run(s,5);s.shots.push({id:999,team:1,by:2,x:W.x+.5,y:W.y,vx:-11,vy:0,left:2,r:.12,damage:480,volley:1});
 const events=run(s,1);assert.equal(p.dep,0,'被弾');assert.ok(events.some(x=>x.type==='block'&&x.id===2));assert.equal(e.stats.block,1);
});
test('敵が同じ円にいる間は進捗が止まり、離れると続きから進む',()=>{
 const [s,p,e]=duel();put(p,W.x,W.y,{slips:1});put(e,20,16);run(s,10);put(e,W.x+1,W.y);run(s,30);assert.equal(p.dep,10);put(e,20,16);run(s,14);assert.equal(s.score[0],1);
});
test('窓口は25秒で交代し、閉じた窓口の進捗は消える',()=>{
 const [s,p,e]=duel();put(e,20,16);assert.deepEqual(openWindows(s,ticks(25)-1),[true,false]);assert.deepEqual(openWindows(s,ticks(25)),[false,true]);
 run(s,ticks(25)-10);put(p,W.x,W.y,{slips:1});run(s,9);assert.equal(p.dep,9);run(s,2);assert.equal(p.dep,0);assert.equal(s.score[0],0);
});
test('ベルは1秒長押しで両窓口を6秒開き、各陣営1回だけ使える',()=>{
 const [s,p,e]=duel(),b=map.bells[0];put(e,20,16);put(p,b.x,b.y);const use={1:{...still,use:1}};
 run(s,29,use);assert.equal(s.bells[0],0);p.bell=29;step(s,use);assert.ok(s.bells[0]);assert.deepEqual(openWindows(s),[true,true]);
 const until=s.bellUntil;assert.equal(until-s.tick,ticks(6));run(s,ticks(6));assert.deepEqual(openWindows(s),[true,false]);run(s,40,use);assert.equal(s.bellUntil,until,'2回目は不可');
 const [t,q,r]=duel();put(r,20,16);put(q,map.bells[1].x,map.bells[1].y);run(t,40,use);assert.equal(t.bells[0],0,'敵陣のベル');
 const [n,z]=duel('vdk','vdk',{bell:false});put(z,b.x,b.y);run(n,40,use);assert.equal(n.bells[0],0,'ベルなし設定');
});
test('撃破で全枚を落とし、0.4秒後から双方が拾え、4秒後に全回復で復活する',()=>{
 const [s,p,e]=duel('chiba','vdk');s.slips=[];put(p,2,13,{charge:3});put(e,2.2,13,{slips:3,hp:1});
 s.hazards.push({id:900,type:'lob',team:0,by:1,x:2.2,y:13,fx:2,fy:13,r:1.1,damage:1200,start:0,at:1,volley:1});
 step(s);assert.equal(e.alive,false);assert.equal(s.slips.length,3);assert.equal(s.score[0],0,'撃破は得点にならない');assert.equal(p.charge,4);
 run(s,ticks(.4)-1);assert.equal(p.slips,0);run(s,1);assert.equal(p.slips,3);
 e.ammo=0;run(s,ticks(4)-ticks(.4)-1);assert.equal(e.alive,false);step(s);assert.equal(e.alive,true);assert.equal(e.hp,CHARS.vdk.hp);assert.equal(e.ammo,3);
 assert.ok(e.invulnUntil>s.tick);step(s,{2:{...still,fire:1,ay:-5}});assert.ok(e.invulnUntil<=s.tick,'攻撃で無敵解除');
});
test('同じ時刻の致命傷は相打ちになる',()=>{
 const [s,p,e]=duel();put(p,12,2,{hp:100});put(e,12,3,{hp:100});const b=(id,team,by,y,vy)=>({id,team,by,x:12,y,vx:0,vy,left:3,r:.12,damage:480,volley:id});
 s.shots.push(b(901,0,1,2,11),b(902,1,2,3,-11));run(s,2);assert.deepEqual([p.alive,e.alive,p.stats.kills,e.stats.kills],[false,false,1,1]);
});
test('弾は薄い距離でも石壁を抜けず、木柵は耐久2,400で壊れる',()=>{
 const [s,p,e]=duel();put(p,9,5.5);put(e,9,8);run(s,60,{1:{...still,fire:1,ay:5}});assert.equal(e.hp,CHARS.vdk.hp);
 const w=s.wood[0];put(p,w.x+.5,w.y-1);put(e,20,16);p.ammo=3;run(s,ticks(1.2),{1:{...still,fire:1,ay:5}});assert.ok(w.hp<=0);assert.ok(!wallsOf(s).includes(w));
});
test('1回の発射で増えるゲージは1、散弾を全部当てても同じ',()=>{
 const [s,p,e]=duel('ishihara','ishihara');put(p,12,2);put(e,12,3);step(s,{1:{...still,fire:1,ay:3}});run(s,6);assert.equal(p.charge,1);assert.ok(CHARS.ishihara.hp-e.hp>=420*3);
});
test('VDKの突進は0.5秒空けて2回、壁を抜けない',()=>{
 const [s,p,e]=duel();put(e,20,16);put(p,12,2,{charge:5});const d={1:{...still,sup:1,ax:-3}};step(s,d);run(s,8);assert.ok(Math.abs(p.x-(12-2.8))<.01);assert.equal(p.charge,0);
 const x=p.x;step(s,d);run(s,3);assert.equal(p.x,x,'0.5秒前は不可');run(s,5);step(s,d);run(s,8);assert.ok(p.x<x-2);const y=p.x;run(s,20);step(s,d);run(s,8);assert.equal(p.x,y,'3回目は不可');
 const q={x:6.5,y:9,dash:{vx:14,vy:0,left:30},push:null};for(let i=0;i<30;i++)moveStep(q,still,map.stone,map);assert.ok(q.x<=7-RADIUS+1e-6);
});
test('競走馬は0.7秒後に走り、1,200ダメージと2マスの押し出し、石壁で止まる',()=>{
 const [s,p,e]=duel('ishihara','ishihara');put(p,12,1,{charge:5});put(e,12,4);step(s,{1:{...still,sup:1,ay:5}});run(s,ticks(.7)-1);assert.equal(e.hp,CHARS.ishihara.hp);run(s,30);assert.equal(e.stats.deaths,0);assert.ok(Math.abs(e.y-6)<.05,String(e.y));assert.equal(p.stats.damage,1200);assert.equal(p.charge,0,'必殺で再充填しない');
 const [t,q,r]=duel('ishihara','ishihara');put(q,9,4.8,{charge:5});put(r,9,9);step(t,{1:{...still,sup:1,ay:5}});run(t,60);assert.equal(r.hp,CHARS.ishihara.hp);
});
test('聴牌は辺の上だけに当たり、中心は安全',()=>{
 const at=(x,y)=>{const [s,p,e]=duel('chiba','vdk');put(p,12,2,{charge:4});put(e,12+x,5+y,{});step(s,{1:{...still,sup:1,ay:3}});e.x=12+x;e.y=5+y;run(s,30);return CHARS.vdk.hp-e.hp;};
 assert.equal(at(0,0),0);assert.equal(at(0,-1.2),2000);
});
test('草むらの敵の位置・HP・行動は相手へ送らず、接近か発射で見える',()=>{
 const [s,p,e]=duel(),b=map.bush[0];put(p,12,2);put(e,b.x+1,b.y+1);step(s);assert.ok(isHidden(s,e));
 const seen=viewFor(s,0,1).players.find(x=>x.id===2);assert.deepEqual(seen,{id:2,alive:true,hidden:true});assert.equal(viewFor(s,1,2).players.find(x=>x.id===2).bush,1);
 s.events=[{type:'pick',id:2}];assert.equal(eventsFor(s,0).length,0);assert.equal(eventsFor(s,1).length,1);
 put(p,e.x+1.9,e.y);assert.equal(isHidden(s,e),false);put(p,12,2);step(s,{2:{...still,fire:1,ay:-5}});assert.equal(isHidden(s,e),false);run(s,ticks(1)+8);assert.equal(isHidden(s,e),true);
 for(const k of ['ammo','sup'])assert.equal(viewFor(s,1,2).players[0][k],undefined,'敵の残弾とゲージ');
});
test('終了時刻ちょうどの入金は有効、同点なら金伝票の延長',()=>{
 const [s,p,e]=duel();s.first=0;const end=ticks(120);s.tick=end-ticks(.8);while(!openWindows(s,end)[0])s.first=1-s.first;put(e,20,16);put(p,W.x,W.y,{slips:1});run(s,ticks(.8));assert.equal(s.tick,end);assert.equal(s.phase,'end');assert.equal(s.winner,0);
 const [t,q,r]=duel();t.tick=end-1;q.slips=2;put(r,20,16);step(t);assert.equal(t.phase,'overtime');assert.deepEqual([q.slips,t.slips.length,t.slips[0].gold],[0,1,true]);assert.deepEqual(openWindows(t),[true,true]);
 put(q,W.x,W.y,{slips:1});run(t,24);assert.equal(t.winner,0);const [u]=duel();u.tick=end-1;run(u,1+ticks(30));assert.equal(u.phase,'end');assert.equal(u.winner,null);
});
test('同時入金は両軍を集計してから高得点側を勝ちとする',()=>{
 const [s,p,e]=duel();s.score=[7,7];s.bellUntil=9999;put(p,W.x,W.y,{slips:1});put(e,map.windows[1].x,map.windows[1].y,{slips:2});run(s,24);assert.deepEqual(s.score,[8,9]);assert.equal(s.winner,1);assert.deepEqual(resultOf(s).score,[8,9]);
});
test('未入金の伝票は上限を超えて生成しない',()=>{const [s,p,e]=duel();put(p,12,2);put(e,12,16);run(s,ticks(60));assert.ok(s.slips.length<=6);assert.equal(s.slips.length,6);});
test('壊れた入力は無害な値に直す',()=>{
 assert.deepEqual(cleanInput(null),still);const i=cleanInput({mx:50,my:NaN,ax:Infinity,ay:'x',fire:7,sup:1,use:1,x:3});assert.deepEqual(i,{mx:1,my:0,ax:0,ay:0,fire:0,sup:1,use:1});assert.ok(Math.hypot(cleanInput({mx:1,my:1}).mx,cleanInput({mx:1,my:1}).my)<=1.0001);
});
function cpuMatch(seed){
 const chars=Object.keys(CHARS),seats=[0,1].flatMap(t=>chars.map((char,i)=>({id:t*10+i,name:char,team:t,char,cpu:true}))),s=createMatch({seats,size:3,seed}),cpu=Object.fromEntries(seats.map(x=>[x.id,createCpu(seed+x.id)])),meta=metaOf(s);
 while(s.phase!=='end'){
  const held=s.slips.length+s.players.reduce((n,p)=>n+p.slips,0);assert.ok(held<=8);
  for(const p of s.players){assert.ok(Number.isFinite(p.x+p.y+p.hp)&&p.x>=RADIUS-1e-6&&p.x<=map.w-RADIUS+1e-6);assert.ok(!map.stone.some(r=>inRect(p,r)),'壁の中');assert.ok(p.slips<=3);}
  step(s,Object.fromEntries(seats.map(x=>[x.id,think(cpu[x.id],meta,viewFor(s,x.team,x.id),x.id)])));assert.ok(s.tick<=ticks(180));
 }
 return s;
}
test('CPU戦は必ず決着し、同じ種なら同じ結果になる',()=>{
 const a=resultOf(cpuMatch(11));assert.deepEqual(resultOf(cpuMatch(11)),a);for(const seed of [21,31,41])cpuMatch(seed);
 assert.equal(a.players.reduce((n,p)=>n+p.deposit,0),a.score[0]+a.score[1]);
});
