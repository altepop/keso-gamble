import test from 'node:test';
import assert from 'node:assert/strict';
import {createMatch,step,viewFor,eventsFor,openWindows,resultOf,cleanInput,isHidden,moveStep,wallsOf} from '../arena/shared/sim.js';
import {CHARS,MAPS,MODES,ROTATE,mapAt,WINDOW,TICK,ticks,RADIUS,BALL} from '../arena/shared/config.js';
import {circleHitsRect,connected,dist,inRect} from '../arena/shared/geometry.js';
import {createCpu,think,metaOf} from '../arena/shared/cpu.js';

const map=MAPS.station,still={mx:0,my:0,ax:0,ay:0,fire:0,sup:0,use:0,gad:0};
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
 const [s,p,e]=duel('chiba','ishihara');put(p,12,2);put(e,12,3);step(s,{1:{...still,fire:1,ay:3}});run(s,14);assert.equal(p.charge,1);assert.ok(CHARS.ishihara.hp-e.hp>=CHARS.chiba.attack.damage*3);
});
test('突進の途中でも壁を抜けない',()=>{const q={x:6.5,y:9,dash:{vx:14,vy:0,left:30},push:null};for(let i=0;i<30;i++)moveStep(q,still,map.stone,map);assert.ok(q.x<=7-RADIUS+1e-6);});
test('競走馬は0.7秒後に走り、ダメージと2マスの押し出し、石壁で止まる',()=>{
 const [s,p,e]=duel('ishihara','ishihara');put(p,12,1,{charge:5});put(e,12,4);step(s,{1:{...still,sup:1,ay:5}});run(s,ticks(.7)-1);assert.equal(e.hp,CHARS.ishihara.hp);run(s,30);assert.equal(e.stats.deaths,0);assert.ok(Math.abs(e.y-6)<.05,String(e.y));assert.equal(p.stats.damage,CHARS.ishihara.super.damage);assert.equal(p.charge,0,'必殺で再充填しない');
 const [t,q,r]=duel('ishihara','ishihara');put(q,9,4.8,{charge:5});put(r,9,9);step(t,{1:{...still,sup:1,ay:5}});run(t,60);assert.equal(r.hp,CHARS.ishihara.hp);
});
test('聴牌は辺の上だけに当たり、中心は安全',()=>{
 const at=(x,y)=>{const [s,p,e]=duel('chiba','vdk');put(p,12,2,{charge:CHARS.chiba.charge});put(e,12+x,5+y,{});step(s,{1:{...still,sup:1,ay:3}});e.x=12+x;e.y=5+y;run(s,30);return CHARS.vdk.hp-e.hp;};
 assert.equal(at(0,0),0);assert.equal(at(0,-1.2),CHARS.chiba.super.damage);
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
 assert.deepEqual(cleanInput(null),still);const i=cleanInput({mx:50,my:NaN,ax:Infinity,ay:'x',fire:7,sup:1,use:1,x:3});assert.deepEqual(i,{mx:1,my:0,ax:0,ay:0,fire:0,sup:1,use:1,gad:0});assert.ok(Math.hypot(cleanInput({mx:1,my:1}).mx,cleanInput({mx:1,my:1}).my)<=1.0001);
});
function cpuMatch(seed){
 const chars=[0,1,2].map(i=>Object.keys(CHARS)[(i+seed)%Object.keys(CHARS).length]),seats=[0,1].flatMap(t=>chars.map((char,i)=>({id:t*10+i,name:char,team:t,char,cpu:true}))),s=createMatch({seats,size:3,seed}),cpu=Object.fromEntries(seats.map(x=>[x.id,createCpu(seed+x.id)])),meta=metaOf(s);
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

// ---- ケソストライカー ----
const F=MAPS.field;
function soccer(a='vdk',b='vdk'){const s=createMatch({seats:[{id:1,name:'甲',team:0,char:a},{id:2,name:'乙',team:1,char:b}],size:1,seed:3,mode:'ball'});run(s,ticks(2));return [s,...s.players];}
const give=(s,p)=>{Object.assign(s.ball,{owner:p.id,last:p.id,team:p.team,vx:0,vy:0});};
test('グラウンドは対称で、開始・復活位置と球が壁に埋まらない',()=>{
 const same=(a,b)=>a.x===b.x&&a.y===b.y&&a.w===b.w&&a.h===b.h;for(const k of ['stone','wood','bush','posts'])for(const r of F[k]){assert.ok(F[k].some(q=>same(q,{...r,y:F.h-r.y-r.h})));assert.ok(F[k].some(q=>same(q,{...r,x:F.w-r.x-r.w})));}
 for(const p of [...F.spawn.flatMap(p=>[-2,0,2].map(o=>({x:p.x+o,y:p.y}))),...F.exits.flat(),F.ball])assert.ok(![...F.stone,...F.wood,...F.posts].some(r=>circleHitsRect(p.x,p.y,RADIUS,r)));
});
test('ゴールは3マスで、箱が壊れても広がらない',()=>{const open=rects=>Array.from({length:F.w},(_,x)=>x+.5).filter(x=>!rects.some(r=>x>r.x&&x<r.x+r.w&&1>r.y&&1<r.y+r.h)&&x>F.goals[0].x&&x<F.goals[0].x+F.goals[0].w).length;assert.equal(open(F.posts),3);for(const x of [F.goals[0].x-.5,F.goals[0].x+3.5])assert.ok(F.posts.some(r=>x>r.x&&x<r.x+r.w),'両脇は壊れない柱');});
test('倒されると、自分のゴールのくぼみの中から復活する',()=>{const [s,p,e]=soccer('kobe','vdk');put(p,10.5,14);put(e,10.5,18,{hp:1});step(s,{1:{...still,fire:1,ay:5}});for(let i=0;i<ticks(5)&&!e.stats.deaths;i++)step(s);assert.equal(e.stats.deaths,1);for(let i=0;i<ticks(5)&&!e.alive;i++)step(s);assert.ok(e.alive&&e.x>9&&e.x<12&&e.y>31,`${e.x},${e.y}`);});
test('開始前は動けず、その間は時計も進まない',()=>{const s=createMatch({seats:[{id:1,name:'a',team:0,char:'vdk'},{id:2,name:'b',team:1,char:'vdk'}],size:1,mode:'ball'}),p=s.players[0],x=p.x;run(s,59,{1:{...still,mx:1}});assert.equal(p.x,x);assert.equal(s.tick-s.stopped,0);run(s,2,{1:{...still,mx:1}});assert.ok(p.x>x);});
test('触れると持ち、持っている間は攻撃せず弾1発でシュートする',()=>{
 const [s,p,e]=soccer();put(e,2,30);put(p,10.5,16);step(s);assert.equal(s.ball.owner,1);step(s,{1:{...still,fire:1,ay:5}});assert.equal(s.shots.length,0);assert.equal(p.ammo,2);assert.equal(s.ball.owner,null);assert.ok(s.ball.vy>10);
 run(s,5);assert.equal(s.ball.owner,null,'蹴った直後に拾い直さない');p.ammo=0;give(s,p);step(s,{1:{...still,fire:1,ay:5}});assert.equal(s.ball.owner,1,'弾がなければ蹴れない');
});
test('必殺シュートは通常より遠くへ飛び、ゲージだけを使う',()=>{
 const far=(key)=>{const [s,p,e]=soccer();for(const w of s.wood)w.hp=0;put(e,2,30);put(p,7.5,14,{charge:5});give(s,p);step(s,{1:{...still,[key]:1,ay:-5}});const y=s.ball.y,ammo=p.ammo,charge=p.charge;put(p,2,20);run(s,90);return [y-s.ball.y,ammo,charge];};
 const a=far('fire'),b=far('sup');const d=BALL.kick.distance;assert.ok(a[0]>d-1&&a[0]<=d+.1,String(a));assert.ok(b[0]>a[0]+2,String(b));assert.deepEqual([a[1],a[2],b[1],b[2]],[2,5,3,0]);
});
test('ドリブルでもシュートでも得点し、全員が開始位置へ戻って再開する',()=>{
 const [s,p,e]=soccer();put(e,2,20,{hp:10});put(p,10.5,31.7);give(s,p);let ev=run(s,3,{1:{...still,my:1}});assert.ok(ev.some(x=>x.type==='goal'&&x.team===0));assert.deepEqual(s.score,[1,0]);
 const played=s.tick-s.stopped;run(s,ticks(3)-1);assert.equal(s.tick-s.stopped,played);assert.deepEqual([p.y,e.y,e.hp,s.ball.y,s.ball.owner],[F.spawn[0].y,F.spawn[1].y,CHARS.vdk.hp,16.5,null]);run(s,3);
 put(e,2,20);put(p,10.5,28);give(s,p);step(s,{1:{...still,fire:2}});run(s,20);assert.deepEqual(s.score,[2,0]);assert.equal(s.winner,0);assert.equal(resultOf(s).moments.length,2);
});
test('自分のゴールへ蹴っても自殺点にならない',()=>{const [s,p,e]=soccer();put(e,2,30);put(p,10.5,3);give(s,p);step(s,{1:{...still,fire:1,ay:-5}});put(p,2,10);run(s,60);assert.deepEqual(s.score,[0,0]);assert.ok(s.ball.y>1);});
test('撃破と押し出しで落とし、奪った側の記録になる',()=>{
 const [s,p,e]=soccer('ishihara','ishihara');put(p,10.5,16,{hp:1});give(s,p);put(e,10.5,18);step(s,{2:{...still,fire:1,ay:-3}});run(s,8);assert.equal(p.alive,false);assert.equal(s.ball.owner,null);put(e,s.ball.x,s.ball.y);run(s,1);assert.equal(s.ball.owner,2);assert.equal(e.stats.steal,1);
 const [t,q,r]=soccer('ishihara','ishihara');put(q,12,16);give(t,q);put(r,12,19,{charge:5});step(t,{2:{...still,sup:1,ay:-5}});let dropped=false;for(let i=0;i<40;i++){step(t);dropped||=t.ball.owner!==1;}assert.ok(dropped);
});
test('草むらでボールを持つと隠れられない',()=>{const [s,p]=soccer(),b=F.bush[0];put(p,b.x+1,b.y+1);step(s);assert.equal(isHidden(s,p),true);give(s,p);assert.equal(isHidden(s,p),false);});
test('同点なら障害物が消えた1分の延長、1点で決着、無得点なら引き分け',()=>{
 const [s,p,e]=soccer();s.stopped=s.tick-(ticks(150)-1);step(s);assert.equal(s.phase,'overtime');assert.equal(wallsOf(s).length,F.posts.length);run(s,ticks(3)+1);put(p,10.5,31.5);give(s,p);run(s,10,{1:{...still,my:1}});assert.equal(s.winner,0);assert.equal(s.reason,'overtime');
 const [t]=soccer();t.stopped=t.tick-(ticks(150)-1);run(t,1+ticks(63)+1);assert.equal(t.phase,'end');assert.equal(t.winner,null);
});
test('サッカーのCPU戦も必ず終わり、球と選手は場内に残る',()=>{
 for(const seed of [1,2,3]){const chars=[0,1,2].map(i=>Object.keys(CHARS)[(i+seed)%Object.keys(CHARS).length]),seats=[0,1].flatMap(t=>chars.map((char,i)=>({id:t*10+i,name:char,team:t,char,cpu:true}))),s=createMatch({seats,size:3,seed,mode:'ball'}),cpu=Object.fromEntries(seats.map(x=>[x.id,createCpu(seed+x.id)])),meta=metaOf(s);
  while(s.phase!=='end'){step(s,Object.fromEntries(seats.map(x=>[x.id,think(cpu[x.id],meta,viewFor(s,x.team,x.id),x.id)])));assert.ok(s.tick<ticks(260));assert.ok(s.ball.x>=.2&&s.ball.x<=20.8&&s.ball.y>=.2&&s.ball.y<=32.8);if(s.overtimeAt===null)assert.ok(!F.stone.some(r=>inRect(s.ball,r)));}}
});

test('マップは30分ごとに順番に変わり、全モードのマップが実在する',()=>{for(const [mode,m] of Object.entries(MODES)){assert.ok(m.maps.length>1);const at=1000*ROTATE;assert.equal(mapAt(mode,at),mapAt(mode,at+ROTATE-1));assert.notEqual(mapAt(mode,at),mapAt(mode,at+ROTATE));assert.equal(new Set(m.maps.map((_,i)=>mapAt(mode,at+i*ROTATE))).size,m.maps.length);for(const id of m.maps){assert.equal(MAPS[id].id,id);const s=createMatch({seats:[{id:1,name:'a',team:0,char:'vdk'},{id:2,name:'b',team:1,char:'vdk'}],size:1,mode,map:id});assert.equal(s.mapId,id);}}});
test('どのマップも左右上下が対称で、大事な場所が壁に埋まらず、壁を壊さなくても全部つながっている',()=>{for(const m of Object.values(MAPS)){const walls=[...m.posts??[],...m.stone,...m.wood],key=r=>[r.x,r.y,r.w,r.h].map(v=>+v.toFixed(3)).join();
 for(const list of [walls,m.bush]){const set=new Set(list.map(key));assert.equal(set.size,list.length,m.id+' 重なり');for(const r of list){assert.ok(set.has(key({...r,y:m.h-r.y-r.h})),m.id+key(r));assert.ok(set.has(key({...r,x:m.w-r.x-r.w})),m.id+key(r));}}
 const spots=[...m.spawn.flatMap(p=>[-2,0,2].map(d=>({x:p.x+d,y:p.y}))),...m.exits.flat(),...m.windows,...m.bells,...(m.ball?[m.ball]:[]),...(m.goals??[]).map(g=>({x:g.x+g.w/2,y:g.y?m.h-.6:.6}))];
 for(const p of spots)assert.ok(!walls.some(r=>circleHitsRect(p.x,p.y,RADIUS,r)),m.id+JSON.stringify(p));assert.ok(connected(m,walls,spots,RADIUS),m.id);}});

test('画面の書体に、使っている文字がすべて入っている（足りない時は docs/KESO_ARENA.md の手順で作り直す）',async()=>{const {readFile,readdir}=await import('node:fs/promises'),root=new URL('../arena/',import.meta.url),have=new Set(await readFile(new URL('../services/arena/round-chars.txt',import.meta.url),'utf8'));
 let text=await readFile(new URL('index.html',root),'utf8');for(const d of ['client/','shared/'])for(const f of await readdir(new URL(d,root)))if(f.endsWith('.js'))text+=await readFile(new URL(d+f,root),'utf8');assert.equal([...new Set(text)].filter(c=>c>='\u3040'&&!have.has(c)).join(''),'');});
