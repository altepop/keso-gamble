import test from 'node:test';
import assert from 'node:assert/strict';
import {createC3InferenceServer} from '../scripts/mahjong-east-c3-service.mjs';
const secret='x'.repeat(40);
const event={type:'start_kyoku',tehais:[Array(13).fill('1m'),...Array.from({length:3},()=>Array(13).fill('?'))],can_act:true};
const input={seat:0,events:[{type:'start_game',can_act:false},event]};
test('C3 inference endpoint authenticates and rejects private opponent tiles',async()=>{
 let calls=0;
 const runtime={version:'c3-v1.0-observation-1',infer:async()=>{calls++;return {action:0,q:Array(46).fill(null)};}};
 const server=createC3InferenceServer({runtime,secret});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const url='http://127.0.0.1:'+server.address().port+'/infer';
 const post=(x,token)=>fetch(url,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(x)});
 try{
  assert.equal((await post(input,'wrong')).status,401);
  const bad=structuredClone(input);bad.events[1].tehais[1][0]='2m';
  assert.equal((await post(bad,secret)).status,400);
  const result=await post(input,secret);assert.equal(result.status,200);assert.equal((await result.json()).version,runtime.version);assert.equal(calls,1);
 }finally{await new Promise(r=>server.close(r));}
});
