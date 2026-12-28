import assert from 'node:assert/strict';
import test from 'node:test';
import {continuedCasinoState as sync} from '../js/casino.js';

test('only confirmed, unfinished hands may skip the second wallet request',()=>{
 const state={cash:2000,holdings:{test:2}};
 const args={amount:500,mines:3};
 const card={r:2,s:1};
 const bj={bet:500,time:5,player:[card,card],dealer:[card],doubled:false};
 const vp={bet:500,time:5,cards:Array.from({length:5},(_,i)=>({r:i+1,s:0}))};
 const game={bet:500,time:5,mines:3,opened:[]};
 const result={done:null,cashAfter:1500};
 for(const [action,key,body] of [['mines-start','mines',{game}],['vp-deal','vp',{hand:vp}],['bj-start','blackjack',{hand:bj}]]){
  const r={...result,...body},next=sync(state,action,args,r);
  assert.equal(next.cash,1500);
  assert.equal(next.holdings,state.holdings);
  assert.ok(next[key]);
  assert.equal(sync(next,action,args,r),null);
  for(const change of [{cashAfter:undefined},{cashAfter:1499},{done:{net:250}},{relicBonus:15}])
   assert.equal(sync(state,action,args,{...r,...change}),null);
 }
 const prior={...state,blackjack:bj,mines:game};
 const hand={...bj,player:[card,card,card]};
 assert.equal(sync(prior,'bj-hit',{},{...result,hand}).blackjack,hand);
 assert.equal(sync(prior,'bj-hit',{},{...result,hand:{...hand,time:4}}),null);
 assert.equal(sync(prior,'bj-hit',{},{...result,hand:{...hand,player:[{r:7,s:1},card,card]}}),null);
 const pick={...result,game:{...game,opened:[5]}};
 assert.deepEqual(sync(prior,'mines-pick',{cell:5},pick).mines.opened,[5]);
 assert.equal(sync(prior,'mines-pick',{cell:4},pick),null);
 assert.equal(sync(prior,'mines-pick',{cell:5},{...pick,done:{net:-500}}),null);
 assert.equal(state.cash,2000);
});
