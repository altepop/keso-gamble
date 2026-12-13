// Real pinned model + authenticated local HTTP inference + 3 CPU seats.
// Fixed synthetic games only. No D1, Discord, live KP, private secrets, or production configuration.
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {performance} from 'node:perf_hooks';
import {createC3Reviewer} from './mahjong-c3-infer.mjs';
import {createC3InferenceServer} from './mahjong-east-c3-service.mjs';
import {createC3EastCpu} from '../src/mahjong-east-c3.js';
import {createEastSession,baselineEastCpu} from '../src/mahjong-east-session.js';
import {payoutFor} from '../../../js/mahjong-east/terms.js';

const root=process.argv[2]||process.env.C3_ASSETS_ROOT;
const count=Number(process.argv[3]||1);
assert.ok(Number.isInteger(count)&&count>=1&&count<=4,'bounded match count');
const runtime=await createC3Reviewer(root);
let server;
const stats={inferences:0,decisions:{c3:0,forced:0,'rule-fallback':0},fallbacks:{},types:{},latencies:[],matches:[]};
try{
 await runtime.probe();
 const token=randomBytes(32).toString('hex');
 server=createC3InferenceServer({runtime,secret:token});
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 const endpoint='http://127.0.0.1:'+server.address().port+'/infer';
 const cpu=createC3EastCpu(async input=>{
  const start=performance.now();
  const response=await fetch(endpoint,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(input),signal:AbortSignal.timeout(30000)});
  assert.equal(response.status,200,'C3 HTTP response');
  const value=await response.json();assert.equal(value.version,runtime.version);
  stats.inferences++;stats.latencies.push(performance.now()-start);
  return value.result;
 },{onDecision:event=>{
  stats.decisions[event.source]++;
  stats.types[event.type]=(stats.types[event.type]||0)+1;
  if(event.reason)stats.fallbacks[event.reason]=(stats.fallbacks[event.reason]||0)+1;
 }});
 const same=(a,b)=>a.type===b.type&&a.id===b.id&&Boolean(a.riichi)===Boolean(b.riichi)&&a.kind===b.kind&&JSON.stringify(a.use)===JSON.stringify(b.use);
 for(let i=0;i<count;i++){
  const seed=(17+i).toString(16).padStart(64,'0'),player=baselineEastCpu();
  let session=await createEastSession({seed,entry:1000000,chooseCpu:cpu});
  let snap=session.snapshot(),moves=0,restored=false;
  const start=performance.now();
  while(snap.status==='playing'){
   assert.equal(snap.request.seat,0);assert.equal(snap.seed,undefined);assert.equal(snap.request.view.hands,undefined);
   assert.ok(++moves<=4000);
   const action=player(structuredClone(snap.request));
   const choice=snap.choices.findIndex(a=>same(a,action));assert.ok(choice>=0,'baseline legal action');
   snap=await session.move({sequence:snap.seq,choice});
   if(!restored&&moves>=5&&snap.status==='playing'){
    const checkpoint=session.exportCheckpoint();
    session=await createEastSession({seed,entry:1000000,chooseCpu:cpu,checkpoint});
    assert.deepEqual(session.snapshot(),snap);restored=true;
   }
  }
  assert.equal(snap.status,'finished');assert.ok(restored);
  assert.equal(snap.scores.reduce((a,b)=>a+b,0),100000);
  assert.deepEqual(snap.settlement,payoutFor(1000000,snap.scores));
  assert.ok(snap.settlement.net>=-1000000&&snap.settlement.net<=1000000);
  stats.matches.push({scores:snap.scores,rank:snap.settlement.rank,net:snap.settlement.net,moves,ms:Math.round(performance.now()-start)});
 }
 assert.ok(stats.decisions.c3>0&&stats.inferences>0);
 const sorted=stats.latencies.sort((a,b)=>a-b);
 const p=q=>Math.round(sorted[Math.max(0,Math.ceil(sorted.length*q)-1)]);
 const {latencies,...report}=stats;
 console.log('MAHJONG_EAST_C3_FULL_MATCH '+JSON.stringify({...report,model:runtime.version,p50Ms:p(.5),p95Ms:p(.95),maxMs:p(1)}));
}finally{
 if(server)await new Promise(resolve=>server.close(resolve));
 await runtime.close();
}
