import test from 'node:test';
import assert from 'node:assert/strict';
import {newEast,playEast,runEast,createBossAgent} from '../js/mahjong-east/east.js';
import {basicAgent} from '../js/mahjong-east/vendor/src/modeb/ai-basic.js';
test('east only: point conservation, settled deposits and deterministic replay',async()=>{
 const agents=Array(4).fill(basicAgent);
 const a=await runEast(321,agents),b=await runEast(321,agents);
 assert.equal(a.round,4);assert.equal(a.kyotaku,0);
 assert.equal(a.scores.reduce((x,y)=>x+y,0),100000);
 assert.ok(a.log.every(r=>r.round>=0&&r.round<4));
 assert.deepEqual(a.scores,b.scores);assert.deepEqual(a.log,b.log);
 assert.equal(a.result.length,4);
});
test('boss receives only seat-local view, can select opening action',()=>{
 const g=newEast(17),it=playEast(g),q=it.next().value;
 assert.ok(q.view.hand.length>=13);
 assert.equal(q.view.hands,undefined);assert.equal(q.view.wall,undefined);
 const action=createBossAgent()(structuredClone(q));
 assert.ok(action&&typeof action.type==='string');
 assert.doesNotThrow(()=>it.next(action));
});
test('invalid seed and agent list rejected',async()=>{
 assert.throws(()=>newEast(-1));
 await assert.rejects(runEast(1,[]));
});
