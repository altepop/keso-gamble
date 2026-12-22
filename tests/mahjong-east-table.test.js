import test from 'node:test';
import assert from 'node:assert/strict';
import {startClock,finishClock,timeoutIndex,present} from '../js/mahjong-east/table-controls.js';
import {newControls} from '../js/mahjong-east/board.js';
import {wallCode,newEastSecret} from '../js/mahjong-east/table-events.js';
import {createEastSession,baselineEastCpu} from '../services/valorant-results/src/mahjong-east-session.js';

test('5 seconds per decision and 20 seconds shared until the next hand',()=>{
 const st=newControls();
 startClock(st,1,0);
 assert.equal(startClock(st,1,3000).start,0);
 finishClock(st,7300);
 assert.equal(startClock(st,1,12000).bank,17700);
 finishClock(st,13500);
 assert.equal(startClock(st,1,14000).bank,17700);
 finishClock(st,44000);
 assert.equal(startClock(st,1,45000).bank,0);
 assert.equal(startClock(st,2,50000).bank,20000);
 const list=[{type:'discard',id:13},{type:'discard',id:22},{type:'discard',id:13,riichi:true}];
 assert.equal(timeoutIndex({type:'turn',drawn:13},list),0);
 assert.equal(timeoutIndex({type:'turn',drawn:null},list),1);
 assert.equal(timeoutIndex({type:'call'},[{type:'ron'},{type:'pass'}]),1);
});

test('sealed wall until hand end, public CPU sequence and disclosure check',async()=>{
 const s=await createEastSession({seed:newEastSecret(),entry:100,chooseCpu:baselineEastCpu()});
 let snap=s.snapshot();
 const st=newControls(),first=snap.proof.code;
 assert.match(first,/^[a-f0-9]{64}$/);
 let count=0;
 while(!snap.lastRound){
  assert.equal(snap.proof.previous,null);
  assert.equal(snap.proof.code,first);
  await present(st,snap.proof,snap.frames);
  assert.ok(count++<200);
  snap=await s.move({sequence:snap.seq,choice:0});
  for(const q of snap.frames){
   assert.equal(q.view.seat,0);
   assert.equal(q.view.hands,undefined);
   assert.equal(q.drawn,undefined);
   assert.equal(q.view.wall,undefined);
   if(q.tile!=null)assert.equal(q.view.discards[q.from].at(-1).id,q.tile);
  }
 }
 await present(st,snap.proof,[]);
 assert.equal(st.review.code,first);
 assert.equal(st.review.actual,first);
 const copy=st.review.order.slice();
 [copy[0],copy[1]]=[copy[1],copy[0]];
 assert.notEqual(await wallCode(copy),first);
});
