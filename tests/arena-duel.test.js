import test from 'node:test';
import assert from 'node:assert/strict';
import {Duel,PICK,cleanTrio} from '../arena/shared/duel.js';
import {readRates,applyRate,skillOf,START} from '../arena/shared/rating.js';
import {createCpu,think,metaOf,LEVELS} from '../arena/shared/cpu.js';
import {createMatch,step,viewFor} from '../arena/shared/sim.js';
import {LIMITS} from '../arena/shared/room.js';
import {ticks,CHARS,CHAR_IDS} from '../arena/shared/config.js';
let serial=0;
function guest(room,opt={}){const inbox=[],send=m=>inbox.push(JSON.parse(JSON.stringify(m)));const m=room.join(send,{name:'g'+ ++serial,newToken:'t'+serial,trio:['kobe','vdk','sasaki'],rate:1200,...opt});return {m,send,inbox,last:t=>inbox.findLast(x=>x.t===t),say:x=>room.receive(m,x)};}
const spin=(r,n)=>{for(let i=0;i<n;i++)r.tick();};
const two=(o={})=>{const r=new Duel('D',{seed:5,mode:'vault',...o});return [r,guest(r),guest(r,{trio:['chiba','nagoya','ishihara'],rate:900})];};

test('2人そろうと相手の3人が見え、相手が誰を選んだかは始まるまで知らせない',()=>{
 const [r,a,b]=two();assert.equal(r.phase,'draft');const d=a.last('draft');assert.equal(d.mode,'vault');assert.equal(d.left,PICK);assert.deepEqual(d.sides[1].trio,['chiba','nagoya','ishihara']);assert.equal(d.sides[1].rate,900);
 b.say({t:'lead',i:2,lock:true});const seen=a.last('draft').sides[1];assert.equal(seen.lock,true);assert.equal('lead' in seen,false);assert.equal(b.last('draft').sides[1].lead,2);
 b.say({t:'lead',i:0});assert.equal(r.sides[1].lead,2,'決めた後は変えられない');
});
test('両方が決めるとすぐ始まり、選んだ1人だけ自分が動かし、残り2人はCPU',()=>{
 const [r,a,b]=two();a.say({t:'lead',i:1,lock:true});r.tick();assert.equal(r.phase,'draft');b.say({t:'lead',i:0,lock:true});r.tick();assert.equal(r.phase,'play');
 const P=r.match.players,side=t=>P.filter(p=>p.team===t);assert.equal(P.length,6);assert.equal(P.find(p=>p.id===a.m.id).char,'vdk');assert.deepEqual(side(0).map(p=>p.char).sort(),['kobe','sasaki','vdk']);assert.deepEqual([0,1].map(t=>side(t).filter(p=>p.cpu).length),[2,2]);assert.equal(a.last('start').me,a.m.id);assert.equal(b.last('start').team,1);
});
test('決めなくても15秒で、その時に選んでいたキャラで始まる',()=>{const [r,a]=two();a.say({t:'lead',i:2});spin(r,ticks(PICK)-1);assert.equal(r.phase,'draft');r.tick();assert.equal(r.phase,'play');assert.equal(r.match.players.find(p=>p.id===a.m.id).char,'sasaki');});
test('選んでいる間に切れても席は残り、戻れば続きから選べる。知らない人は入れない',()=>{
 const [r,a,b]=two();spin(r,60);r.drop(b.m,b.send);assert.equal(r.join(()=>{},{name:'x',newToken:'q'}),null);const back=guest(r,{token:b.m.token});assert.equal(back.m.id,b.m.id);assert.equal(back.last('draft').left,PICK-2);
 r.drop(back.m,back.send);spin(r,ticks(PICK));assert.equal(r.phase,'play');const p=r.match.players.find(x=>x.id===b.m.id),at=[p.x,p.y];spin(r,LIMITS.cpuAfter+60);assert.notDeepEqual([p.x,p.y],at,'戻らなければCPUが代わる');assert.ok(a.last('snap'));
});
test('1人ならCPUの3人が相手になり、CPUレートが高いほど強い',()=>{
 const r=new Duel('C',{seed:9,humans:1}),a=guest(r,{rate:1900}),d=a.last('draft');assert.equal(d.sides[1].cpu,true);assert.equal(new Set(d.sides[1].trio).size,3);a.say({t:'lead',i:0,lock:true});r.tick();assert.equal(r.match.players.filter(p=>p.cpu).length,5);
 const foe=r.match.players.find(p=>p.team===1).id;assert.equal(r.cpus[foe].react,LEVELS.hard.react);assert.equal(createCpu(1,0).error,LEVELS.easy.error);assert.ok(skillOf(1000)<skillOf(1300));assert.equal(skillOf(5000),1);
});
test('終わっても勝手に次へ進まず、全員が抜けた部屋は消える',()=>{let gone=0;const r=new Duel('E',{seed:9,mode:'vault',humans:1,onEmpty:()=>gone++}),a=guest(r);a.say({t:'lead',i:0,lock:true});r.tick();r.match.hold=0;r.match.safes[1].hp=0;r.tick();assert.equal(r.phase,'result');assert.ok(a.last('end'));spin(r,LIMITS.voteFor+5);assert.equal(r.phase,'result');r.drop(a.m,a.send);spin(r,LIMITS.lobbyGrace+5);assert.equal(gone>0,true);});
test('連れて行く3人は必ず重複なしの3人になる',()=>{for(const v of [null,['vdk','vdk'],['__proto__','kobe',3],Object.keys(CHARS)]){const t=cleanTrio(v);assert.equal(t.length,3);assert.equal(new Set(t).size,3);assert.ok(t.every(c=>Object.hasOwn(CHARS,c)));}assert.deepEqual(cleanTrio(['kobe','chiba','vdk']),['kobe','chiba','vdk']);});
test('レートはモードごと、対人とCPUで別々に動く',()=>{
 const r=readRates(null),x=applyRate(r,'ball','cpu','win',START);assert.deepEqual([x.change.from,x.change.to],[1000,1015]);assert.equal(x.rates.ball.human.n,START);assert.equal(x.rates.vault.cpu.n,START);assert.equal(r.ball.cpu.n,START,'元の記録は変えない');
 assert.equal(applyRate(r,'ball','cpu','lose',START).change.to,990);assert.equal(applyRate(r,'ball','human','win',START).change.to,1016);assert.equal(applyRate(r,'ball','human','lose',START).change.to,984);assert.equal(applyRate(r,'ball','cpu','draw',START).change.to,1000);
 assert.ok(applyRate(r,'ball','human','win',1400).change.to>1016,'格上に勝つと多く増える');
});
test('壊れた保存値は初期値にし、知らないモードの記録は残す',()=>{const r=readRates({ball:{cpu:{n:-3,best:'x',win:4}},old:{z:1}});assert.equal(r.ball.cpu.n,START);assert.equal(r.ball.cpu.win,4);assert.deepEqual(r.old,{z:1});for(const v of ['a',[],3])assert.equal(readRates(v).vault.human.n,START);});
test('CPUだけの試合が、守りの空いたまま一瞬で終わらない',()=>{
 // 9試合の中央値は、強さが同じでも76〜150秒まで動く。まぐれで落ちない数だけ試す。
 const time=[];for(let g=0;g<18;g++){const seats=[0,1].flatMap(t=>[0,1,2].map(i=>({id:t*10+i+1,name:'c',team:t,char:CHAR_IDS[(g*3+t*4+i*2)%9],cpu:true}))),s=createMatch({id:'x',mode:'ball',size:3,seats,seed:g*31+7,map:['field','danchi','kasen'][g%3]}),meta=metaOf(s),cpus=Object.fromEntries(seats.map(q=>[q.id,createCpu(g*97+q.id,q.team?skillOf(START):1)]));
  while(s.phase!=='end'){const i={};for(const p of s.players)i[p.id]=think(cpus[p.id],meta,viewFor(s,p.team,p.id),p.id);step(s,i);}time.push((s.tick-s.stopped)/30);}
 time.sort((a,b)=>a-b);const mid=(time[8]+time[9])/2;assert.ok(mid>=80,'中央の長さ '+mid);
});

test('操作するキャラのトロフィーが500に届くと、相手のCPUが本気になり、味方も少し強くなる',async()=>{
 const {foeSkill,SERIOUS}=await import('../arena/shared/rating.js');assert.equal(SERIOUS,500);assert.equal(foeSkill(900,499),0);assert.equal(foeSkill(900,500),1.5);assert.equal(foeSkill(900,9999),2);
 const run=cups=>{const d=new Duel('T',{humans:1,seed:9}),m=d.join(()=>{},{name:'人',trio:['vdk','kobe','chiba'],rate:900,cups,newToken:'t'});d.receive(m,{t:'lead',i:1,lock:true});d.tick();return {foe:d.cpus[1010].rate,mate:d.cpus[1001].rate};};
 const low=run({vdk:900,kobe:499}),high=run({kobe:1000});assert.ok(low.foe<.5);assert.equal(low.mate,1);assert.equal(high.foe,1.25);assert.ok(high.mate>1&&high.mate<1.25);
 for(const bad of [null,'x',{kobe:'900'},{kobe:-5},{kobe:1e99}])assert.ok(run(bad).foe<.5);
});
