import {test} from 'node:test';
import assert from 'node:assert/strict';
import worker from './worker.js';
const origin='https://activity.example';
const env={SEIKAN_PUBLIC_ORIGIN:origin,SEIKAN_COOKIE_SECRET:'x'.repeat(44),
  SEIKAN_DISCORD_CLIENT_ID:'test',SEIKAN_DISCORD_CLIENT_SECRET:'private'};
test('unauthenticated and forged cookies get 404 on hall, title, content and API',async()=>{
  for(const [method,path] of [['GET','/pachinko'],['HEAD','/pachinko/seikan/'],
    ['GET','/pachinko/seikan/assets/file.mp4'],['POST','/pachinko/api/draw']]){
    for(const cookie of ['', '__Host-seikan=123.9999999999999.'+'a'.repeat(32)+'.'+'b'.repeat(64),
      '__Host-seikan=606119536697278464.9999999999999.'+'a'.repeat(32)+'.'+'b'.repeat(64)]) {
      const res=await worker.fetch(new Request(origin+path,{method,headers:{Cookie:cookie}}),env);
      assert.equal(res.status,404);
      assert.match(res.headers.get('Cache-Control'),/no-store/);
    }
  }
});
test('an application on an unexpected hostname cannot use this gate',async()=>{
  assert.equal((await worker.fetch(new Request('https://preview.example/pachinko'),env)).status,404);
});
