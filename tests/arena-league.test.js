import test from 'node:test';
import assert from 'node:assert/strict';
import {Show,RIVALS,ROUNDS,cleanPlan,fixtures,table,readLeague,newSeason,applyRound,planOf,nextDiv} from '../arena/shared/league.js';
import {STARTERS,ROAD} from '../arena/shared/roster.js';
import {JOBS,GAPS} from '../arena/shared/cpu.js';
const mine=cleanPlan(null,STARTERS);
const place=(x,y,job)=>STARTERS.map((char,i)=>({char,x:i-1,y,job,gap:'mid',...(x!==null&&{x})}));
test('最初の3人だけで組め、仲間にしていない人・同じ人・同じ場所は直される',()=>{
 assert.deepEqual(mine.map(p=>p.char).sort(),[...STARTERS].sort());
 const p=cleanPlan([{char:'kobe',x:0,y:0,job:'ball',gap:'near'},{char:'vdk',x:0,y:0,job:'x',gap:'far'},{char:'vdk',x:9,y:0}],STARTERS);
 assert.equal(new Set(p.map(q=>q.char)).size,3);assert.ok(p.every(q=>STARTERS.includes(q.char)&&Object.hasOwn(JOBS,q.job)&&Object.hasOwn(GAPS,q.gap)));assert.equal(new Set(p.map(q=>q.x+','+q.y)).size,3);
 for(const v of ['a',3,[null],{}])assert.equal(cleanPlan(v,STARTERS).length,3);
 for(const r of RIVALS)assert.deepEqual(cleanPlan(r.plan,ROAD),r.plan,r.name+'の作戦はそのまま使える');
});
test('5節で全チームが1回ずつ当たり、自分の試合はいつも先頭',()=>{
 const seen=new Set();for(let n=0;n<ROUNDS;n++){const f=fixtures(n);assert.equal(f[0][0],0);assert.equal(new Set(f.flat()).size,6);for(const p of f)seen.add([...p].sort().join());}assert.equal(seen.size,15);
});
test('同じ種と作戦なら、見ていても飛ばしても同じ結果になる。計算は最後まで終わる',async()=>{
 const a=new Show([mine,RIVALS[0].plan],77).open(),b=new Show([mine,RIVALS[0].plan],77),got=[];b.join(m=>got.push(m),{name:'観戦',newToken:'t'});b.open();
 for(let i=0;i<400;i++)b.tick();const [x,y]=[await a.run(async()=>{}),await b.run(async()=>{})];assert.deepEqual(x.score,y.score);assert.equal(x.void,undefined);assert.ok(x.players.every(p=>p.cpu));
 assert.equal(got.find(m=>m.t==='start').me,null);assert.ok(got.some(m=>m.t==='end'));
});
test('配置どおりに陣取る：前に置いた3人は、守りに置いた3人より敵陣側にいる。左右も分かれる',()=>{
 const mean=(y,team)=>{const plans=team?[RIVALS[4].plan,place(null,y,'hunt')]:[place(null,y,'hunt'),RIVALS[4].plan];const s=new Show(plans,5).open();let sum=0,n=0,l=0,r=0,k=0;const L=s.match.players.find(p=>p.team===team&&p.char===STARTERS[0]).id,R=s.match.players.find(p=>p.team===team&&p.char===STARTERS[2]).id;
  while(s.phase==='play'&&s.match.tick<1500){s.tick();for(const p of s.match.players)if(p.team===team&&p.alive){sum+=team?33-p.y:p.y;n++;const x=team?21-p.x:p.x;if(p.id===L){l+=x;k++;}if(p.id===R)r+=x;}}return {deep:sum/n,left:l/k,right:r/k};};
 for(const t of [0,1]){const f=mean(1,t),b=mean(-1,t);assert.ok(f.deep>b.deep+2,`チーム${t}：前${f.deep} 守り${b.deep}`);assert.ok(f.left<f.right,`チーム${t}の左右`);}
});
test('順位は勝ち点、得失点差、得点の順。優勝だけを数え、5節より後は増えない',()=>{
 let l={...readLeague(null,STARTERS),season:newSeason(3)};for(let i=0;i<ROUNDS;i++)l=applyRound(l,[[2,0],[1,1],[0,1]]);const t=table(l.season);assert.equal(t[0].id,0);assert.equal(t[0].pt,15);assert.equal(l.wins,1);assert.equal(l.best,1);assert.equal(applyRound(l,[[0,0],[0,0],[0,0]]),l);assert.ok(t.every(x=>x.play===5));assert.deepEqual([nextDiv(3,1),nextDiv(2,2),nextDiv(1,1),nextDiv(2,3),nextDiv(2,6),nextDiv(3,6)],[2,1,1,2,3,3]);
 assert.deepEqual(table(newSeason(1)).map(x=>x.rank),[1,1,1,1,1,1]);
});
test('壊れた記録は、読める節までを残して読む',()=>{
 const r=readLeague({season:{seed:4,n:2,rounds:[[[1,0],[0,0],[2,1]],[[1]],[[1,0],[0,0],[2,1]]]},wins:-1,best:99},STARTERS);assert.equal(r.season.rounds.length,1);assert.equal(r.wins,0);assert.equal(r.best,0);for(const v of ['x',[],7,{season:{seed:'a'}}])assert.equal(readLeague(v,STARTERS).season,null);assert.equal(planOf(0,mine),mine);
});
