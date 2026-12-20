import {test} from 'node:test';
import assert from 'node:assert/strict';
import {gzipSync} from 'node:zlib';
import {readSnapshot} from '../src/kp-snapshot.ts';
const raw=JSON.stringify({relics:{items:['遺物💎'.repeat(18000)]},raceBets:[{id:'bet'}]});
const encode=(size=Buffer.byteLength(raw),data=gzipSync(raw))=>JSON.stringify({_kpGzipV1:data.toString('base64'),size});
test('KP compensation sees identical bytes across legacy and compressed history',async()=>{
 assert.equal(await readSnapshot(raw),raw);
 assert.equal(await readSnapshot(encode()),raw);
});
test('corrupt and over-limit snapshots must never become an empty inventory',async()=>{
 for(const bad of [encode(12),encode(2000001),encode(200000),encode(24,Buffer.of(4)),encode(2,gzipSync('[]'))])
  await assert.rejects(readSnapshot(bad));
});
