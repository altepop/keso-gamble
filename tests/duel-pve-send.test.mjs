import test from 'node:test';
import assert from 'node:assert/strict';
import {createPveSender,transientPveError} from '../js/duel-pve-send.js';
const move={session:'a',requestId:'1',version:1,cell:3};
const idle=()=>{},current=()=>true;
test('burst sends once, ignores trailing tap but accepts new choice and later repeat',async()=>{
 let now=0,calls=0;
 const send=createPveSender(()=>now);
 const play=m=>send(m,async()=>++calls,idle,idle,current);
 await Promise.all(Array.from({length:50},()=>play(move)));
 assert.equal(calls,1);
 const next={...move,version:2,requestId:'2'};
 assert.equal(await play(next),null);
 now=351;
 assert.equal(await play(next),2);
 assert.equal(await play({...next,cell:4}),3);
});
test('temporary failure retries once with the identical move',async()=>{
 for(const err of [{status:401},{status:429},{status:503},{network:true},{relayed:true}]){
  const sent=[];
  const result=await createPveSender()(move,async m=>{sent.push(m);if(sent.length===1)throw err;return true;},idle,idle,current);
  assert.equal(result,true);
  assert.deepEqual(sent,[move,move]);
 }
});
test('no replay after account change or invalid move, no endless retries',async()=>{
 for(const [status,active,count] of [[401,false,1],[400,true,1],[403,true,1],[503,true,2],[401,true,2]]){
  let calls=0;
  const task=createPveSender()(move,async()=>{calls++;throw {status};},idle,idle,()=>active);
  if(active)await assert.rejects(task);else assert.equal(await task,null);
  assert.equal(calls,count);
 }
 assert.equal(transientPveError({status:503}),true);
 assert.equal(transientPveError({status:401}),false);
});
