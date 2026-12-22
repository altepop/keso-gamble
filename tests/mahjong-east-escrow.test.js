import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {createEastSession,baselineEastCpu} from '../services/valorant-results/src/mahjong-east-session.js';
import {createEastEscrow} from '../services/valorant-results/src/mahjong-east-escrow.js';
const schema=readFileSync(new URL('../services/valorant-results/schema/mahjong-east-isolated.sql',import.meta.url),'utf8');
const subject={guild:'100000000000000100',user:'100000000000000101'};
const matchId='match-000000000001',entry=5000;
function fixture(){
 const db=new DatabaseSync(':memory:');
 db.exec("CREATE TABLE kp_wallets(guild TEXT,user TEXT,balance INTEGER CHECK(balance>=0),PRIMARY KEY(guild,user));CREATE TABLE kp_debts(guild TEXT,user TEXT,amount INTEGER);CREATE TABLE kp_ledger(id TEXT PRIMARY KEY,guild TEXT,user TEXT,delta INTEGER,kind TEXT,at INTEGER);CREATE TRIGGER kp_ledger_apply AFTER INSERT ON kp_ledger BEGIN UPDATE kp_wallets SET balance=balance+NEW.delta WHERE guild=NEW.guild AND user=NEW.user;SELECT CASE WHEN changes()!=1 THEN RAISE(ABORT,'missing wallet') END;END;");
 db.exec(schema);
 db.prepare('INSERT INTO kp_wallets VALUES(?,?,?)').run(subject.guild,subject.user,entry*2);
 db.prepare('INSERT INTO mahjong_east_pool VALUES(?,?)').run(subject.guild,entry*2);
 const d1={prepare(sql){return {bind(...args){return {async run(){return db.prepare(sql).run(...args)},async first(){return db.prepare(sql).get(...args)??null}}}}}};
 const balance=()=>db.prepare('SELECT balance FROM kp_wallets').get().balance;
 const pool=()=>db.prepare('SELECT available FROM mahjong_east_pool').get().available;
 return {db,escrow:createEastEscrow(d1),balance,pool};
}
test('escrow once, owner isolation, refund once and no point creation',async()=>{
 const {db,escrow,balance,pool}=fixture();
 try{
  const start={operationId:'operation-00000001',matchId,entry,at:1};
  assert.equal((await escrow.start(subject,start)).status,'open');
  await escrow.start(subject,start);
  assert.equal(balance(),entry);assert.equal(pool(),0);
  assert.equal(await escrow.read({...subject,user:'100000000000000102'},matchId),null);
  await assert.rejects(escrow.start(subject,{...start,operationId:'operation-00000002',matchId:'match-000000000002'}));
  const refund={operationId:'operation-00000003',matchId,entry,at:2};
  assert.equal((await escrow.refundFailed(subject,refund)).status,'refunded');
  await escrow.refundFailed(subject,refund);
  assert.equal(balance(),2*entry);assert.equal(pool(),2*entry);
  await assert.rejects(escrow.refundFailed(subject,{...refund,operationId:'operation-00000004'}));
 }finally{db.close();}
});
test('pool funded and exact rank payouts conserve points',async()=>{
 for(let rank=1;rank<=4;rank++){
  const {db,escrow,balance,pool}=fixture();
  try{
   await escrow.start(subject,{operationId:'operation-00000001',matchId,entry,at:1});
   const scores=[40000,30000,20000,10000];[scores[0],scores[rank-1]]=[scores[rank-1],scores[0]];
   const session={snapshot:()=>({status:'finished',entry,scores})};
   const args={operationId:'operation-00000002',matchId,session,at:2};
   const end=await escrow.settle(subject,args);
   assert.equal(end.payout,[3,1.5,0.75,0][rank-1]*entry);
   await escrow.settle(subject,args);
   assert.equal(balance()+pool(),4*entry);
   assert.equal(balance()-2*entry,[10000,2500,-1250,-5000][rank-1]);
   await assert.rejects(escrow.settle(subject,{...args,operationId:'operation-00000003'}));
  }finally{db.close();}
 }
});
test('checkpoint restores without calling CPU and resends previous move',async()=>{
 const s=await createEastSession({seed:17,entry,chooseCpu:baselineEastCpu()});
 const response=await s.move({sequence:0,choice:0});
 const checkpoint=s.exportCheckpoint();
 const t=await createEastSession({seed:17,entry,chooseCpu:()=>{throw Error('must not infer on replay')},checkpoint});
 assert.deepEqual(t.snapshot(),s.snapshot());
 assert.deepEqual(await t.move({sequence:0,choice:0}),response);
 const broken=structuredClone(checkpoint);broken.journal[0].seat=3;
 await assert.rejects(createEastSession({seed:17,entry,chooseCpu:baselineEastCpu(),checkpoint:broken}));
});
test('v3 commands reject old terms and underfunding, then settle third place',()=>{
 const {db,balance,pool}=fixture();
 try{
  const insert=db.prepare('INSERT INTO mahjong_east_commands(terms,guild,user,id,match_id,action,expected_seq,entry,rank,request_hash,checkpoint,response,at) VALUES(?,?,?,?,?,?,0,?,?,?,?,?,1)');
  const run=(terms,action,rank=null)=>insert.run(terms,subject.guild,subject.user,'command-0000000'+action,matchId,action,entry,rank,'hash','{}','{}');
  assert.throws(()=>run('east-miai-v2','start'));
  db.exec('UPDATE mahjong_east_pool SET available=9999');
  assert.throws(()=>run('east-miai-v3','start'));
  assert.deepEqual([balance(),pool()],[10000,9999]);
  db.exec('UPDATE mahjong_east_pool SET available=10000');
  run('east-miai-v3','start');
  assert.deepEqual([balance(),pool()],[5000,0]);
  run('east-miai-v3','move',3);
  assert.deepEqual([balance(),pool()],[8750,11250]);
 }finally{db.close();}
});
