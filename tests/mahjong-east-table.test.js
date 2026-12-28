import test from 'node:test';
import assert from 'node:assert/strict';
import {startClock,finishClock,timeoutIndex,present} from '../js/mahjong-east/table-controls.js';
import {boardHtml,newControls} from '../js/mahjong-east/board.js';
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
 // A ready hand keeps its draw payment even when the clock runs out.
 assert.equal(timeoutIndex({type:'draw'},[{type:'tenpai'},{type:'noten'}]),0);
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

test('a long river stays in three rows, six tiles wide, with a sideways tile or a 21st discard',()=>{
 const discards=[0,1,2,3].map(s=>Array.from({length:21},(_,i)=>({id:s*30+i,riichi:s===1&&i===2,called:false,tsumogiri:false})));
 const view={seat:0,round:0,honba:0,kyotaku:0,dealer:0,scores:[25000,25000,25000,25000],riichi:[false,false,false,false],wallLeft:1,doraIndicators:[130],melds:[[],[],[],[]],discards,hand:[131]};
 const state=newControls();state.number=1;
 const html=boardHtml({type:'watch',from:1,options:{},view},[],state,['a','b','c','d'],'t',true,false);
 const rows=[...html.matchAll(/mb-river-row" style="--squeeze:([\d.]+)"/g)].map(m=>Number(m[1]));
 assert.equal(rows.length,12);
 assert.deepEqual(rows.slice(0,3),[0,0,.375]); // nine tiles share the last row
 assert.ok(rows[3]>0&&rows[3]<.1); // the riichi row gives way for its sideways tile
});
