import test from 'node:test';
import assert from 'node:assert/strict';
import {newHanchan,playRound} from '../js/mahjong-east/vendor/src/modeb/game.js';
import {deal} from '../js/mahjong-east/vendor/src/modeb/wall.js';
import {discardFuriten} from '../js/mahjong-east/board.js';
import {capture} from '../js/mahjong-east/table-events.js';

// 34m 234456p 678s 55s, waiting on 2m/5m. Other seats discard the draw.
function round(first,reach=false,draw=4){
 const g=newHanchan(1),tiles=Array(136),pool=Array.from({length:136},(_,i)=>i);
 const put=(pos,k)=>{const idx=pool.findIndex(x=>(x>>2)===k);assert.ok(idx>=0);tiles[pos]=pool.splice(idx,1)[0];};
 deal({live:[...pool]}).hands[0].forEach((pos,i)=>put(pos,[2,3,10,11,12,12,13,14,23,24,25,22,22][i]));
 [first,1,4,30,draw,1].forEach((k,i)=>put(52+i,k));
 for(let i=0;i<136;i++)tiles[i]??=pool.shift();
 g.wallForRound=()=>({live:tiles.slice(0,122),rinshan:tiles.slice(122,126),doraIndicators:tiles.slice(126,131),uraIndicators:tiles.slice(131)});
 const game=playRound(g),firstTurn=game.next().value;
 let step=game.next({type:'discard',id:firstTurn.drawn,riichi:reach});
 const seen=[],frames=[];
 while(!step.done&&seen.length<6){
  const q=step.value;
  if(q.seat===0&&q.type==='turn'&&seen.some(x=>x.type==='turn'))break;
  if(!q.seat)seen.push(q);
  const a=q.type==='turn'?{type:'discard',id:q.drawn}:{type:'pass'};
  capture(frames,g,q,a);
  step=game.next(a);
 }
 return {seen,frames};
}
test('own discard blocks both waits including the red five but not tsumo',()=>{
 const {seen,frames}=round(1);
 assert.equal(seen.some(q=>q.options.ron),false);
 assert.ok(seen.find(q=>q.type==='turn').options.tsumo);
 assert.equal(frames[0].view.furiten,'discard');
});
test('passing blocks the other wait until own discard, and riichi makes it permanent',()=>{
 for(const reach of [false,true]){
  const {seen,frames}=round(29,reach);
  assert.ok(seen[0].options.ron);
  assert.ok(frames.some(f=>f.view.furiten===(reach?'riichi':'temp')));
  const turn=seen.find(q=>q.type==='turn');
  assert.ok(turn.options.tsumo);
  assert.equal(turn.view.furiten,reach?'riichi':'temp');
  const again=round(29,reach,28).seen;
  assert.equal(again.filter(q=>q.options.ron).length,reach?1:2);
  if(!reach)assert.equal(again.filter(q=>q.options.ron)[1].view.furiten,null);
 }
});
test('candidate waits include called discards, no-yaku sides and the tile about to be cut',()=>{
 const v={seat:0,discards:[[{id:4,called:true}]],furiten:'temp'};
 assert.equal(discardFuriten(v,[{k:1,ron:false},{k:4}],8),'discard');
 assert.equal(discardFuriten(v,[{k:4}],4),'discard');
 assert.equal(discardFuriten(v,[{k:4}],8),null);
 assert.equal(discardFuriten({...v,furiten:'riichi'},[{k:4}],8),'riichi');
});
