import test from 'node:test';
import assert from 'node:assert/strict';
import {MAX_ENTRY_KP,ENTRY_OPTIONS,entryKP,payoutFor} from '../js/mahjong-east/terms.js';
import {createEastSession,baselineEastCpu} from '../services/valorant-results/src/mahjong-east-session.js';
import {createC3EastCpu} from '../services/valorant-results/src/mahjong-east-c3.js';
test('entry and rank payout cap: net loss before relics is bounded by entry',()=>{
 assert.equal(MAX_ENTRY_KP,1000000);
 for(const n of [0,-1,5001,9999,10001,1000001,10000000,'5000',NaN,500001])assert.throws(()=>entryKP(n));
 assert.deepEqual(ENTRY_OPTIONS,[100,500,1000,5000,10000,50000,100000,500000,1000000]);
 for(const entry of ENTRY_OPTIONS){
  const scores=[40000,30000,20000,10000];
  const results=scores.map((_,i)=>payoutFor(entry,scores,i));
  assert.deepEqual(results.map(r=>r.net),[2*entry,entry/2,-entry/4,-entry]);
  assert.equal(results.reduce((s,r)=>s+r.net,0),5*entry/4);
 }
 assert.deepEqual([0,1,2,3].map(i=>payoutFor(5000,[25000,25000,25000,25000],i).rank),[1,2,3,4]);
});
test('session masks hidden state, rejects invalid move and supports retry',async()=>{
 const s=await createEastSession({seed:17,entry:5000,chooseCpu:baselineEastCpu()});
 const first=s.snapshot();
 assert.equal(first.request.seat,0);
 assert.equal(first.seed,undefined);assert.equal(first.request.view.hands,undefined);
 await assert.rejects(s.move({sequence:1,choice:0}));
 await assert.rejects(s.move({sequence:0,choice:999}));
 const a=await s.move({sequence:0,choice:0});
 assert.deepEqual(await s.move({sequence:0,choice:0}),a);
 await assert.rejects(s.move({sequence:0,choice:1}));
 assert.equal(a.seq,1);
});
test('C3 receives only masked MJAI history and rejects model failure',async()=>{
 const {newEast,playEast}=await import('../js/mahjong-east/east.js');
 const g=newEast(17),it=playEast(g),q=it.next().value;
 const cpu=createC3EastCpu(async input=>{
  assert.equal(input.seat,0);
  assert.ok(input.events[1].tehais.slice(1).every(h=>h.every(t=>t==='?')));
  throw Error('fixture model unavailable');
 });
 await assert.rejects(cpu(q,g.current),/fixture model unavailable/);
});

test('upper table continues through South 4, including a South checkpoint restore',async()=>{
 const opts={seed:17,entry:1000000,chooseCpu:baselineEastCpu()};
 let session=await createEastSession(opts),s=session.snapshot(),restored=false;
 while(s.status==='playing'){
  assert.ok(s.seq<4000);
  if(!restored&&s.request.view.round>=4){
   session=await createEastSession({...opts,checkpoint:session.exportCheckpoint()});
   assert.equal(session.snapshot().request.view.round,s.request.view.round);
   restored=true;
  }
  s=await session.move({sequence:s.seq,choice:0});
 }
 assert.ok(restored);
 assert.equal(s.lastRound.round,7);
 assert.equal(s.status,'finished');
 assert.equal(s.settlement.entry,1000000);
});
