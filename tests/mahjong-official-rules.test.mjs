import test from 'node:test';
import assert from 'node:assert/strict';
import {newHanchan,playRound,swapKinds} from '../js/mahjong-east/vendor/src/modeb/game.js';
import {deal} from '../js/mahjong-east/vendor/src/modeb/wall.js';
import {kindOf} from '../js/mahjong-east/vendor/src/modeb/tiles.js';
import {createEastSession,baselineEastCpu,legalActions} from '../services/valorant-results/src/mahjong-east-session.js';
import {newEastSecret} from '../services/valorant-results/src/mahjong-east-random.js';

// Deals the wanted kinds to each seat, then the wanted draws; the rest of the wall follows in order.
function table(hands,draws,legacy=false){
 const g=newHanchan(1),pool=Array.from({length:136},(_,i)=>i),live=Array(122);
 const take=k=>{const i=pool.findLastIndex(x=>(x>>2)===k);assert.ok(i>=0);return pool.splice(i,1)[0];};
 const places=deal({live:Array.from({length:52},(_,i)=>i)}).hands;
 hands.forEach((h,s)=>h.forEach((k,i)=>{live[places[s][i]]=take(k);}));
 draws.forEach((k,i)=>{live[52+i]=take(k);});
 for(let i=0;i<122;i++)live[i]??=pool.shift();
 g.wallForRound=()=>({live,rinshan:pool.slice(0,4),doraIndicators:pool.slice(4,9),uraIndicators:pool.slice(9,14)});
 if(legacy)g.legacyRules=true;
 return g;
}
test('swap calling: the called tile and the other end of the run',()=>{
 const id=k=>k*4;
 assert.deepEqual([...swapKinds('chi',[id(3),id(4)],2)],[2,5]);
 assert.deepEqual([...swapKinds('chi',[id(3),id(4)],5)],[5,2]);
 assert.deepEqual([...swapKinds('chi',[id(2),id(4)],3)],[3]); // a closed wait has no other end
 assert.deepEqual([...swapKinds('chi',[id(0),id(1)],2)],[2]); // 1-2 completed by 3
 assert.deepEqual([...swapKinds('chi',[id(7),id(8)],6)],[6]); // 8-9 completed by 7
 assert.deepEqual([...swapKinds('chi',[id(10),id(11)],9)],[9,12]); // never into another suit
 assert.deepEqual([...swapKinds('pon',[id(30),id(30)+1],30)],[30]);
});
test('a call that would leave only swap tiles is not offered',()=>{
 // Seat 1 has three open sets and 3m 4m 5m 6m left. 3m or 6m with 4-5 leaves 3m-6m: nothing legal to cut.
 for(const legacy of [false,true]){
  const hands=[[],[27,27,28,28,29,29,2,3,4,5,9,13,17],[],[]];
  const g=table(hands,[27],legacy),it=playRound(g);let s=it.next();
  const script=[27,9,28,13,29,17,2];
  for(let n=0;!s.done&&n<200;n++){
   const q=s.value;
   if(q.type==='call'){
    if(q.seat===1&&q.options.pon&&[27,28,29].includes(kindOf(q.tile))){s=it.next({type:'pon'});continue;}
    if(q.seat===1&&kindOf(q.tile)===2&&g.current.melds[1].length===3){
     const uses=(q.options.chi??[]).map(u=>u.map(kindOf).join());
     assert.equal(uses.includes('3,4'),legacy);return;
    }
    s=it.next({type:'pass'});continue;
   }
   // The other seats feed the script by swapping the wanted kind into the drawn tile's place.
   const want=script[0];
   if(q.seat===1){const own=q.view.hand.find(x=>kindOf(x)===want);assert.ok(own!=null);script.shift();s=it.next({type:'discard',id:own});continue;}
   const r=g.current,hand=r.hands[q.seat];
   if(q.seat===0&&![9,13,17].includes(want)){
    if(!hand.some(x=>kindOf(x)===want)){
     const from=[r.wall.live,...[2,3].map(i=>r.hands[i])].find(l=>l.some((x,i)=>kindOf(x)===want&&(l!==r.wall.live||i>=r.next)));
     const i=from.findIndex((x,j)=>kindOf(x)===want&&(from!==r.wall.live||j>=r.next)),spare=hand.findIndex(x=>x!==q.drawn);
     [hand[spare],from[i]]=[from[i],hand[spare]];q.options.discard.splice(0,99,...hand);
    }
    script.shift();s=it.next({type:'discard',id:hand.find(x=>kindOf(x)===want)});continue;
   }
   s=it.next({type:'discard',id:q.drawn??q.options.discard[0]});
  }
  assert.fail('the call was never reached');
 }
});
test('at the draw a wait on a tile used up in the own hand and melds is not ready',()=>{
 // 123m 456p 789s + the closed kan's kind as the only wait: 6m7m... built directly on the round.
 for(const legacy of [false,true]){
  const g=table([[],[],[],[]],[],legacy),it=playRound(g);let s=it.next();const r=g.current;
  let asked=false;
  while(!s.done){
   const q=s.value;
   if(q.type==='draw'){asked||=q.seat===0;s=it.next({type:'tenpai'});continue;}
   if(q.type==='call'){s=it.next({type:'pass'});continue;}
   if(r.next>=122){
    // Seat 0: ponned 5p with the fourth 5p as a lone pair wait.
    r.melds[0]=[{type:'pon',kind:13,tiles:[52,53,54],from:1},{type:'chi',kind:0,tiles:[0,4,8],from:3},{type:'chi',kind:18,tiles:[72,76,80],from:3},{type:'chi',kind:21,tiles:[84,89,92],from:3}];
    r.hands[0]=[55];if(q.seat===0){r.hands[0].push(q.drawn);}
   }
   s=it.next({type:'discard',id:q.drawn??q.options.discard[0]});
  }
  assert.equal(asked||s.value.tenpai[0],legacy);
 }
});
test('a match begun before the rule fix resumes by its own rules',async()=>{
 const cpu=baselineEastCpu(),seed=newEastSecret();
 const s=await createEastSession({seed,entry:100,chooseCpu:cpu});
 for(let i=0;i<4;i++){const q=s.snapshot();await s.move({sequence:q.seq,choice:0});}
 const now=s.exportCheckpoint();assert.equal(now.ruleVersion,1);
 const {ruleVersion:_,...before}=now;
 const old=await createEastSession({seed,entry:100,checkpoint:before,chooseCpu:cpu});
 assert.equal(old.exportCheckpoint().ruleVersion,0);
 assert.ok(legalActions(old.snapshot().request).length);
 await assert.rejects(createEastSession({seed,entry:100,checkpoint:{...now,ruleVersion:2},chooseCpu:cpu}),/rule version/);
});
