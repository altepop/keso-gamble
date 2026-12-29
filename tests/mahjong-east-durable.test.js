import test from 'node:test';
import assert from 'node:assert/strict';
import {gunzipSync} from 'node:zlib';
import {createDurableEast} from '../services/valorant-results/src/mahjong-east-durable.js';
import {baselineEastCpu,createEastSession} from '../services/valorant-results/src/mahjong-east-session.js';
const owner={guild:'100000000000000100',user:'100000000000000101'};
const start={operationId:'start-op-0000000001',entry:5000,terms:'east-miai-v3'};
function fixture(){
 const data=new Map(),matches=new Map();
 let starts=0,settles=0,failSave=false,allowStart=true;
 const storage={
  async get(key){return structuredClone(data.get(key));},
  async put(key,value){if(failSave){failSave=false;throw Error('simulated storage outage');}data.set(key,structuredClone(value));},
  async delete(key){data.delete(key);}
 };
 const escrow={
  async start(o,x){starts++;if(!matches.has(x.matchId))matches.set(x.matchId,{status:'open',entry:x.entry});return structuredClone(matches.get(x.matchId));},
  async settle(o,x){settles++;const row=matches.get(x.matchId);if(row.status==='open'){row.status='settled';row.payout=x.session.snapshot().settlement.payout;}return structuredClone(row);}
 };
 const open=()=>createDurableEast({storage,escrow,chooseCpu:baselineEastCpu(),clock:()=>1,canStart:()=>allowStart});
 return {open,counts:()=>({starts,settles}),storage,matches,fail:()=>{failSave=true;},pause:()=>{allowStart=false;}};
}
const same=(a,b)=>a.type===b.type&&a.id===b.id&&Boolean(a.riichi)===Boolean(b.riichi)&&a.kind===b.kind&&JSON.stringify(a.use)===JSON.stringify(b.use);
test('complete match persists through recreation with no escrow IO per ordinary move',async()=>{
 const f=fixture();let service=f.open(),s=await service.start(owner,start),moves=0;
 assert.equal(s.status,'playing');assert.equal(s.seed,undefined);
 assert.deepEqual(f.counts(),{starts:1,settles:0});
 const player=baselineEastCpu();
 while(s.status==='playing'){
  assert.ok(++moves<4000);
  const a=player(s.request);const choice=s.choices.findIndex(x=>same(x,a));assert.ok(choice>=0);
  const cmd={operationId:'move-op-'+String(moves).padStart(12,'0'),matchId:s.matchId,sequence:s.seq,choice};
  s=await service.move(owner,cmd);
  service=f.open();assert.deepEqual(await service.get(owner),s);
  assert.deepEqual(await service.move(owner,cmd),s);
  if(s.status==='playing')assert.deepEqual(f.counts(),{starts:1,settles:0});
 }
 assert.equal(s.status,'finished');assert.deepEqual(f.counts(),{starts:1,settles:1});
 assert.equal(s.scores.reduce((a,b)=>a+b,0),100000);
 assert.deepEqual(await service.start(owner,start),s);
 const text=await service.record(owner);assert.match(text,/^KISHIN1:[A-Za-z0-9+\/=]+$/);assert.ok(text.length<6000);
 const copied=JSON.parse(gunzipSync(Buffer.from(text.slice(8),'base64')));assert.equal(copied.journal.length>100,true);assert.equal(copied.last,undefined);
 // The next match replaces the live record, so the finished one is kept and can be played back to the same result.
 assert.equal(await f.storage.get('game:'+s.matchId),undefined);
 await service.start(owner,{...start,operationId:'start-op-0000000002'});
 assert.equal(await service.record(owner),text,'an open match never gives its walls away: this is still the one before');
 const kept=await f.storage.get('game:'+s.matchId);assert.equal(kept.entry,5000);
 const again=await createEastSession({seed:kept.checkpoint.seed,entry:kept.entry,checkpoint:kept.checkpoint,chooseCpu:()=>assert.fail('nothing is decided again')});
 assert.deepEqual(again.snapshot().scores,s.scores);
 console.log('MAHJONG_DURABLE_ESCROW_IO',JSON.stringify({moves,starts:1,settles:1}));
});
test('without a finished match there is no record',async()=>{
 const service=fixture().open();await assert.rejects(service.record(owner),/no finished match/);await service.start(owner,start);await assert.rejects(service.record(owner),/no finished match/);
});
test('failed move checkpoint write does not publish a new view or debit',async()=>{
 const f=fixture(),service=f.open(),s=await service.start(owner,start);
 const move={operationId:'move-op-000000000001',matchId:s.matchId,sequence:s.seq,choice:0};
 f.fail();await assert.rejects(service.move(owner,move),/simulated storage outage/);
 assert.deepEqual(await f.open().get(owner),s);
 const next=await f.open().move(owner,move);assert.equal(next.seq,s.seq+1);
 assert.deepEqual(f.counts(),{starts:1,settles:0});
 await assert.rejects(f.open().get({...owner,user:'100000000000000102'}),/owner mismatch/);
});
test('concurrent commands on one coordinator serialize and reject stale sequence',async()=>{
 const f=fixture(),service=f.open(),s=await service.start(owner,start);
 const cmd={operationId:'move-op-000000000001',matchId:s.matchId,sequence:0,choice:0};
 const out=await Promise.allSettled([service.move(owner,cmd),service.move(owner,{...cmd,operationId:'move-op-000000000002'})]);
 assert.deepEqual(out.map(x=>x.status),['fulfilled','rejected']);
 assert.deepEqual(f.counts(),{starts:1,settles:0});
});

test('drain rejects new entries, preserves existing start receipt and legal moves',async()=>{
 const empty=fixture();empty.pause();await assert.rejects(empty.open().start(owner,start),/new matches paused/);assert.deepEqual(empty.counts(),{starts:0,settles:0});
 const f=fixture();let service=f.open();const s=await service.start(owner,start);f.pause();service=f.open();
 assert.deepEqual(await service.start(owner,start),s);
 assert.deepEqual(await service.get(owner),s);
 const next=await service.move(owner,{operationId:'move-op-000000000001',matchId:s.matchId,sequence:0,choice:0});
 assert.equal(next.seq,1);assert.deepEqual(f.counts(),{starts:1,settles:0});
});

test('consecutive moves reuse the live game, match a cold replay, and a failed save falls back to storage',async()=>{
 const f=fixture(),warm=f.open(),g=fixture();let s=await warm.start(owner,start);
 g.storage.put('match',await f.storage.get('match'));
 g.matches.set(s.matchId,{status:'open',entry:s.entry});
 for(let i=1;i<=12&&s.status==='playing';i++){
  const cmd={operationId:'move-op-'+String(i).padStart(12,'0'),matchId:s.matchId,sequence:s.seq,choice:0};
  if(i===6){
   f.fail();await assert.rejects(warm.move(owner,cmd),/simulated storage outage/);
   assert.deepEqual(await warm.get(owner),s);
  }
  s=await warm.move(owner,cmd);
  assert.deepEqual(s,await g.open().move(owner,cmd));
  assert.deepEqual(await f.storage.get('match'),await g.storage.get('match'));
 }
});
