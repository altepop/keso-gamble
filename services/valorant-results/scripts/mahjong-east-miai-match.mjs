// Offline only. Start mahjong-east-miai.py on loopback before running.
import assert from 'node:assert/strict';
import {createMiaiEastCpu,MIAI_VERSION} from '../src/mahjong-east-miai.js';
import {baselineEastCpu,createEastSession} from '../src/mahjong-east-session.js';
import {payoutFor} from '../../../js/mahjong-east/terms.js';
import {boardHtml,newControls} from '../../../js/mahjong-east/board.js';
const stats={inferences:0,latencies:[],matches:[]};
const count=Number(process.argv[2]||1);
const token=process.env.MAHJONG_C3_SERVICE_TOKEN;
const endpoint='http://127.0.0.1:'+Number(process.env.PORT||8788)+'/infer';
const cpu=createMiaiEastCpu(async input=>{
 const start=performance.now();
 const response=await fetch(endpoint,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(input),signal:AbortSignal.timeout(15000)});
 assert.equal(response.status,200);
 const value=await response.json();assert.equal(value.version,MIAI_VERSION);
 stats.inferences++;stats.latencies.push(performance.now()-start);
 return value.result;
});
 const same=(a,b)=>a.type===b.type&&a.id===b.id&&Boolean(a.riichi)===Boolean(b.riichi)&&a.kind===b.kind&&JSON.stringify(a.use)===JSON.stringify(b.use);
 for(let i=0;i<count;i++){
  const seed=(17+i).toString(16).padStart(64,'0'),player=baselineEastCpu();
  let session=await createEastSession({seed,entry:5000,chooseCpu:cpu});
  let snap=session.snapshot(),moves=0,restored=false;
  const start=performance.now();
  while(snap.status==='playing'){
   assert.equal(snap.request.seat,0);assert.equal(snap.seed,undefined);assert.equal(snap.request.view.hands,undefined);
   assert.ok(++moves<=4000);
   boardHtml(snap.request,snap.choices,newControls(),["A","B","C","D"],"offline",true,false);
   const action=player(structuredClone(snap.request));
   const choice=snap.choices.findIndex(a=>same(a,action));assert.ok(choice>=0,'baseline legal action');
   snap=await session.move({sequence:snap.seq,choice});
   if(!restored&&moves>=5&&snap.status==='playing'){
    const checkpoint=session.exportCheckpoint();
    session=await createEastSession({seed,entry:5000,chooseCpu:cpu,checkpoint});
    assert.deepEqual(session.snapshot(),snap);restored=true;
   }
  }
  assert.equal(snap.status,'finished');assert.ok(restored);
  assert.equal(snap.scores.reduce((a,b)=>a+b,0),100000);
  assert.deepEqual(snap.settlement,payoutFor(5000,snap.scores));
  assert.ok(snap.settlement.net>=-5000&&snap.settlement.net<=5000);
  stats.matches.push({scores:snap.scores,rank:snap.settlement.rank,net:snap.settlement.net,moves,ms:Math.round(performance.now()-start)});
 }
assert.ok(stats.inferences>0);
const sorted=stats.latencies.sort((a,b)=>a-b);
const p=q=>Math.round(sorted[Math.max(0,Math.ceil(sorted.length*q)-1)]);
console.log(JSON.stringify({inferences:stats.inferences,p50:p(.5),p95:p(.95),matches:stats.matches}));
