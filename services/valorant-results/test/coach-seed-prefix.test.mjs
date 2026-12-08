import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {LIMIT,MARGIN,canReserve,reserveCost,orderedJournal,prefixCandidates,reconcileCheckpoint,snapshot,localSelect,compareSnapshots,hash} from '../scripts/coach-seed-prefix.mjs';
import {seal,unseal} from '../scripts/coach-deployed-state.mjs';
function local(){
 const raw=new DatabaseSync(':memory:');
 const db={prepare(sql){return {bind(...params){return {async all(){return {results:raw.prepare(sql).all(...params)}}}}}}};
 const select=(sql,params)=>localSelect(db,sql,params);
 return {raw,db,select};
}
test('daily reservation is checked before the write; protects both limits, lag, and UTC rollover',()=>{
 assert.equal(LIMIT,40000);assert.equal(MARGIN,5000);
 const base={day:'2026-12-08',initialDay:'2026-12-08',observed:34000,baseline:33000,charged:1000,cost:1000,reads:1000};
 assert.equal(canReserve(base),true);
 assert.equal(canReserve({...base,cost:1001}),false);
 assert.equal(canReserve({...base,observed:43649}),false);
 assert.equal(canReserve({...base,observed:1,charged:2001}),false);
 assert.equal(canReserve({...base,day:'2026-12-09'}),false);
 assert.equal(canReserve({...base,reads:2300001}),false);
 assert.equal(canReserve({...base,nonSeedForecast:65000}),false);
 assert.equal(reserveCost(856),1060);
 assert.throws(()=>reserveCost(-1),/INVALID_COST/);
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
