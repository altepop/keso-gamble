import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {LIMIT,MARGIN,accountBudget,canReserve,PACE_POLICY,validatePaceApproval,paceSecondIntervalBudget,reserveCost,orderedJournal,prefixCandidates,reconcileCheckpoint,snapshot,localSelect,compareSnapshots,hash} from '../scripts/coach-seed-prefix.mjs';
import {seal,unseal} from '../scripts/coach-deployed-state.mjs';
function local(){
 const raw=new DatabaseSync(':memory:');
 const db={prepare(sql){return {bind(...params){return {async all(){return {results:raw.prepare(sql).all(...params)}}}}}}};
 const select=(sql,params)=>localSelect(db,sql,params);
 return {raw,db,select};
}
test('new reservations are separate from existing seed; account forecast, lag and UTC rollover fail closed',()=>{
 assert.equal(LIMIT,40000);assert.equal(MARGIN,5000);
 const base={day:'2026-12-08',initialDay:'2026-12-08',observed:43649,baseline:43649,confirmedActualNew:0,pendingReserved:0,seedPriorActualToday:40454,chargedNew:0,cost:1069,reads:574579,paceProjection:30320,intervalLimit:5000};
 assert.equal(accountBudget(base).available,2001);
 assert.equal(canReserve(base),true);
 const after={...base,confirmedActualNew:864,chargedNew:1069,intervalCharged:1069,cost:1060};
 assert.equal(accountBudget(after).available,1137);
 assert.equal(canReserve(after),true); // account-only room recovers unused reservation
 assert.equal(canReserve({...after,intervalLimit:2001}),false); // actual first interval is frozen at its starting reservation
 const twice={...after,confirmedActualNew:1720,chargedNew:2129,intervalCharged:2129,cost:1064};
 assert.equal(accountBudget(twice).available,281);
 assert.equal(canReserve(twice),false);
 assert.equal(canReserve({...base,day:'2026-12-09'}),false);
 assert.equal(canReserve({...base,reads:2300001}),false);
 assert.equal(canReserve({...base,paceProjection:60000}),false);
 assert.equal(canReserve({...base,pendingReserved:1069,chargedNew:1069,cost:1060}),false);
 assert.equal(reserveCost(856),1060);
 assert.throws(()=>reserveCost(-1),/INVALID_COST/);
});
test('two intervals cannot reset the 40k UTC daily reservation; actual audited plan requires additional day unless user approves a different reservation policy',()=>{
 const base={day:'2026-12-09',initialDay:'2026-12-09',observed:0,baseline:0,confirmedActualNew:0,pendingReserved:0,seedPriorActualToday:0,chargedNew:0,cost:0,reads:1000,paceProjection:0};
 assert.equal(accountBudget(base).available,40000);
 assert.equal(canReserve({...base,confirmedActualNew:31000,chargedNew:39000,cost:1000}),true);
 assert.equal(canReserve({...base,confirmedActualNew:31000,chargedNew:39000,cost:1001}),false);
 assert.ok(52653-2129>40000);
});
test('checkpoint reconciliation permits only exact confirmed prefix or one ambiguous group; never blindly resend',()=>{
 assert.deepEqual(reconcileCheckpoint(null,395),{next:395,pending:null});
 assert.deepEqual(reconcileCheckpoint({next:395,pending:null},395),{next:395,pending:null});
 assert.throws(()=>reconcileCheckpoint({next:395,pending:null},396),/CHECKPOINT_PREFIX_MISMATCH/);
 assert.deepEqual(reconcileCheckpoint({next:395,pending:395},395),{next:395,pending:null});
 assert.deepEqual(reconcileCheckpoint({next:395,pending:395},396),{next:396,pending:null});
 assert.throws(()=>reconcileCheckpoint({next:395,pending:395},397),/AMBIGUOUS_PREFIX_MISMATCH/);
 assert.throws(()=>reconcileCheckpoint({next:395,pending:394},395),/AMBIGUOUS_PREFIX_MISMATCH/);
});
test('summary count narrows a unique journal boundary but does not prove content',()=>{
 const primary=[[{sql:'CREATE TABLE fixture(k TEXT PRIMARY KEY)',params:[]}]];
 const archive=Array.from({length:65},()=>Array.from({length:8},()=>({sql:'INSERT INTO archived_position_summaries VALUES (?)',params:['x']})));
 const ordered=orderedJournal({PRIMARY:primary,ARCHIVE:archive});
 assert.equal(prefixCandidates(ordered,104),14);
 assert.equal(prefixCandidates(ordered,256),33);
 assert.equal(prefixCandidates(ordered,520),66);
 assert.throws(()=>prefixCandidates(ordered,250),/PREFIX_NOT_UNIQUE/);
 assert.throws(()=>prefixCandidates([...ordered.slice(0,14),{role:'ARCHIVE',batch:[{sql:'SELECT 1',params:[]}]},...ordered.slice(14)],104),/PREFIX_NOT_UNIQUE/);
});
test('real local SQLite snapshot checks schema, exact primary keys, every value and full pagination',async()=>{
 const a=local(),b=local();
 try{
  for(const x of [a,b]){
   x.raw.exec('CREATE TABLE fixture(a TEXT NOT NULL,b INTEGER NOT NULL,v TEXT,PRIMARY KEY(a,b)) WITHOUT ROWID; CREATE INDEX fixture_v ON fixture(v);');
   const s=x.raw.prepare('INSERT INTO fixture VALUES(?,?,?)');
   for(let i=0;i<100;i++)s.run('owner-'+(i%3),i,i%5===0?null:'data-'+i);
  }
  const first=await snapshot(a.select,a.db),second=await snapshot(b.select,b.db);
  assert.equal(first.tables[0].count,100);
  assert.equal(compareSnapshots(first,second).ok,true);
  b.raw.prepare('UPDATE fixture SET v=? WHERE a=? AND b=?').run('different','owner-0',0);
  const changed=await snapshot(b.select,b.db);
  assert.equal(changed.tables[0].pkHash,first.tables[0].pkHash);
  assert.equal(compareSnapshots(first,changed).ok,false);
  b.raw.prepare('DELETE FROM fixture WHERE a=? AND b=?').run('owner-0',0);
  b.raw.prepare('INSERT INTO fixture VALUES(?,?,?)').run('owner-extra',0,null);
  const replaced=await snapshot(b.select,b.db);
  assert.equal(replaced.tables[0].count,100);
  assert.notEqual(replaced.tables[0].pkHash,first.tables[0].pkHash);
  assert.equal(compareSnapshots(first,replaced).ok,false);
  b.raw.exec('CREATE INDEX unexpected ON fixture(b)');
  assert.notEqual((await snapshot(b.select,b.db)).schemaHash,first.schemaHash);
 }finally{a.raw.close();b.raw.close();}
});
test('ambiguous committed write is recognized by exact prefix and skipped, duplicate is rejected locally',()=>{
 const {raw}=local();
 try{
  raw.exec('CREATE TABLE s(k INTEGER PRIMARY KEY,v TEXT NOT NULL);');
  const insert=raw.prepare('INSERT INTO s VALUES(?,?)');
  insert.run(1,'one');
  const saved={next:1,pending:1};
  insert.run(2,'two'); // response lost after commit
  const found=raw.prepare('SELECT COUNT(*) AS n FROM s').get().n;
  const resume=reconcileCheckpoint(saved,found);
  assert.equal(resume.next,2);
  assert.throws(()=>insert.run(2,'two'));
  insert.run(3,'three');
  assert.equal(raw.prepare('SELECT COUNT(*) AS n FROM s').get().n,3);
 }finally{raw.close();}
});
test('checkpoint encrypted state rejects wrong key and modification',()=>{
 const checkpoint={next:395,pending:395,charged:1060,day:'2026-12-08'};
 const key='offline-test-key-not-a-real-credential',data=Buffer.from(JSON.stringify(checkpoint));
 const encrypted=seal(data,key);
 assert.equal(hash(JSON.parse(unseal(encrypted,key).toString())),hash(checkpoint));
 assert.throws(()=>unseal(encrypted,key+'wrong'));
 const changed=JSON.parse(encrypted);const buf=Buffer.from(changed.body,'base64');buf[0]^=1;changed.body=buf.toString('base64');
 assert.throws(()=>unseal(JSON.stringify(changed),key));
});

const paceProof={approval:PACE_POLICY,interval:2,target:407,capacity:{utc:'2026-12-08T06:00:10Z',day:'2026-12-08',completeHistory:true,estimated:true,mutations:0,historicalMean:44255.29,todayRate:28951/24,today:{totalWrites:44061,seedWrites:40454,nonSeedWrites:3607}},remainingRows:9462,remainingReservation:11712};
const paceInput={day:'2026-12-08',initialDay:'2026-12-08',observed:44925,baseline:44061,confirmedActualNew:864,pendingReserved:0,seedPriorActualToday:40454,chargedNew:1069,cost:1060,reads:642856,paceProjection:28951,intervalLimit:11712};
test('explicit 15:00 pace variant requires both scenarios and leaves the default maximum gate closed',()=>{
 const r=paceSecondIntervalBudget(paceInput,paceProof);
 assert.equal(r.projectedTotal,79731);assert.equal(r.averageTotal,95036);
 assert.equal(r.scenarioA,true);assert.equal(r.scenarioB,true);assert.equal(r.ok,true);
 assert.equal(accountBudget(paceInput).available,1137);
 assert.equal(accountBudget({...paceInput,cost:11712}).ok,false);
 assert.equal(paceSecondIntervalBudget({...paceInput,paceProjection:45000},paceProof).scenarioA,false);
 assert.equal(paceSecondIntervalBudget(paceInput,{...paceProof,capacity:{...paceProof.capacity,historicalMean:50000}}).scenarioB,false);
});
test('pace variant rejects missing relay, wrong interval/day, pre-15 evidence and missing historical data',()=>{
 for(const changes of [{approval:''},{interval:1},{target:408},{capacity:{...paceProof.capacity,utc:'2026-12-08T05:59:59Z'}},{capacity:{...paceProof.capacity,completeHistory:false}}])assert.throws(()=>paceSecondIntervalBudget(paceInput,{...paceProof,...changes}));
 assert.throws(()=>validatePaceApproval({...paceProof,day:'2026-12-09'}));
});
test('pace variant preserves reservation limits, stale telemetry, and requires whole remaining target funding',()=>{
 assert.equal(paceSecondIntervalBudget({...paceInput,observed:44061},paceProof).projectedTotal,79731);
 assert.equal(paceSecondIntervalBudget({...paceInput,chargedNew:30000},paceProof).ok,false);
 assert.equal(paceSecondIntervalBudget({...paceInput,intervalLimit:11711},paceProof).ok,false);
 assert.equal(paceSecondIntervalBudget({...paceInput,reads:2300001},paceProof).ok,false);
 assert.equal(paceSecondIntervalBudget({...paceInput,paceProjection:42500},paceProof).ok,false); // actual scenario may fit but inflated full reservation does not
});
