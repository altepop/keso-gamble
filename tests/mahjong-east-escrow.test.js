import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {createEastSession,baselineEastCpu} from '../services/valorant-results/src/mahjong-east-session.js';
import {createEastEscrow} from '../services/valorant-results/src/mahjong-east-escrow.js';
const schema=readFileSync(new URL('../services/valorant-results/schema/mahjong-east-isolated.sql',import.meta.url),'utf8');
const subject={guild:'100000000000000100',user:'100000000000000101'};
const matchId='match-000000000001',entry=5000;
function fixture(sql=schema){
 const db=new DatabaseSync(':memory:');
 db.exec("CREATE TABLE kp_wallets(guild TEXT,user TEXT,balance INTEGER CHECK(balance>=0),PRIMARY KEY(guild,user));CREATE TABLE kp_debts(guild TEXT,user TEXT,amount INTEGER);CREATE TABLE kp_ledger(id TEXT PRIMARY KEY,guild TEXT,user TEXT,delta INTEGER,kind TEXT,at INTEGER);CREATE TRIGGER kp_ledger_apply AFTER INSERT ON kp_ledger BEGIN UPDATE kp_wallets SET balance=balance+NEW.delta WHERE guild=NEW.guild AND user=NEW.user;SELECT CASE WHEN changes()!=1 THEN RAISE(ABORT,'missing wallet') END;END;");
 db.exec(sql);
 db.prepare('INSERT INTO kp_wallets VALUES(?,?,?)').run(subject.guild,subject.user,entry*2);
 const d1={prepare(sql){return {bind(...args){return {async run(){return db.prepare(sql).run(...args)},async first(){return db.prepare(sql).get(...args)??null}}}}}};
 const balance=()=>db.prepare('SELECT balance FROM kp_wallets').get().balance;
 return {db,escrow:createEastEscrow(d1),balance};
}
test('escrow once, owner isolation, refund once and no point creation',async()=>{
 const {db,escrow,balance}=fixture();
 try{
  const start={operationId:'operation-00000001',matchId,entry,at:1};
  assert.equal((await escrow.start(subject,start)).status,'open');
  await escrow.start(subject,start);
  assert.equal(balance(),entry);
  assert.equal(await escrow.read({...subject,user:'100000000000000102'},matchId),null);
  await assert.rejects(escrow.start(subject,{...start,operationId:'operation-00000002',matchId:'match-000000000002'}));
  const refund={operationId:'operation-00000003',matchId,entry,at:2};
  assert.equal((await escrow.refundFailed(subject,refund)).status,'refunded');
  await escrow.refundFailed(subject,refund);
  assert.equal(balance(),2*entry);
  await assert.rejects(escrow.refundFailed(subject,{...refund,operationId:'operation-00000004'}));
 }finally{db.close();}
});
test('system pays exact rank payouts once without a funded pool',async()=>{
 for(let rank=1;rank<=4;rank++){
  const {db,escrow,balance}=fixture();
  try{
   await escrow.start(subject,{operationId:'operation-00000001',matchId,entry,at:1});
   const scores=[40000,30000,20000,10000];[scores[0],scores[rank-1]]=[scores[rank-1],scores[0]];
   const session={snapshot:()=>({status:'finished',entry,scores})};
   const args={operationId:'operation-00000002',matchId,session,at:2};
   const end=await escrow.settle(subject,args);
   assert.equal(end.payout,[3,1.5,0.75,0][rank-1]*entry);
   await escrow.settle(subject,args);
   assert.equal(db.prepare("SELECT SUM(delta) AS total FROM kp_ledger").get().total,balance()-2*entry);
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
test('v3 commands reject old terms and insufficient player balance, then settle third place',()=>{
 const {db,balance}=fixture();
 try{
  const insert=db.prepare('INSERT INTO mahjong_east_commands(terms,guild,user,id,match_id,action,expected_seq,entry,rank,request_hash,checkpoint,response,at) VALUES(?,?,?,?,?,?,0,?,?,?,?,?,1)');
  const run=(terms,action,rank=null)=>insert.run(terms,subject.guild,subject.user,'command-0000000'+action,matchId,action,entry,rank,'hash','{}','{}');
  assert.throws(()=>run('east-miai-v2','start'));
  db.exec("UPDATE kp_wallets SET balance=4999");
  assert.throws(()=>run('east-miai-v3','start'));
  assert.equal(balance(),4999);assert.equal(db.prepare("SELECT COUNT(*) AS n FROM mahjong_east_matches").get().n,0);
  db.exec("UPDATE kp_wallets SET balance=10000");
  run('east-miai-v3','start');
  assert.equal(balance(),5000);
  run('east-miai-v3','move',3);
  assert.equal(balance(),8750);
 }finally{db.close();}
});

test('live additive schema preserves East games and settles each upper stake once',async()=>{
 const ledger=readFileSync(new URL('../services/valorant-results/schema/mahjong-east-ledger.sql',import.meta.url),'utf8');
 const {db,escrow,balance}=fixture(ledger.split('-- Additive:')[0]);
 try{
  db.exec("INSERT INTO mahjong_east_matches VALUES('old', '"+subject.guild+"','"+subject.user+"',5000,'east-miai-v3','open',NULL,1,NULL)");
  db.exec(ledger);db.exec(ledger);
  const first={operationId:'operation-00000001',matchId,entry:10000,at:1};
  await assert.rejects(escrow.start(subject,first),/match conflict/);
  db.exec("UPDATE mahjong_east_matches SET status='refunded',payout=entry,closed_at=2 WHERE id='old'");
  for(const stake of [10000,50000,100000,500000,1000000]){
   db.exec('UPDATE kp_wallets SET balance='+stake);
   const cmd={operationId:'start-operation-'+stake,matchId:'match-operation-'+stake,entry:stake,at:3};
   await escrow.start(subject,cmd);await escrow.start(subject,cmd);
   assert.equal(balance(),0);
   const close={...cmd,at:4,operationId:'close-operation-'+stake,session:{snapshot:()=>({status:'finished',entry:stake,scores:[40000,30000,20000,10000]})}};
   await escrow.settle(subject,close);await escrow.settle(subject,close);
   assert.equal(balance(),stake*3);
  }
 }finally{db.close();}
});
