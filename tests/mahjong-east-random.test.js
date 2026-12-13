import test from 'node:test';
import assert from 'node:assert/strict';
import {newEastSecret,secureEastGame} from '../services/valorant-results/src/mahjong-east-random.js';
import {createEastSession,baselineEastCpu} from '../services/valorant-results/src/mahjong-east-session.js';
test('secure secret and uniform permutation replay: each wall contains all 136 distinct tiles',async()=>{
 const secret=newEastSecret();assert.match(secret,/^[a-f0-9]{64}$/);assert.notEqual(secret,newEastSecret());
 const [a,b]=await Promise.all([secureEastGame(secret),secureEastGame(secret)]);
 for(let i=0;i<64;i++){
  const w=a.wallForRound(i);assert.deepEqual(w,b.wallForRound(i));
  assert.equal(new Set([...w.live,...w.rinshan,...w.doraIndicators,...w.uraIndicators]).size,136);
 }
 assert.notDeepEqual(a.wallForRound(0),a.wallForRound(1));
 assert.throws(()=>a.wallForRound(64));
 const one=await createEastSession({seed:secret,entry:1000000,chooseCpu:baselineEastCpu()});
 await one.move({sequence:0,choice:0});
 const two=await createEastSession({seed:secret,entry:1000000,chooseCpu:baselineEastCpu(),checkpoint:one.exportCheckpoint()});
 assert.deepEqual(two.snapshot(),one.snapshot());
 assert.equal(two.snapshot().seed,undefined);
});
