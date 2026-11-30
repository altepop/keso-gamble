import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {MahjongEastMatch} from '../src/mahjong-east-match.js';
import {mahjongEastApi} from '../src/mahjong-east-api.js';
const owner={guild:'100000000000000100',user:'100000000000000101'};
const schema=readFileSync(new URL('../schema/mahjong-east-isolated.sql',import.meta.url),'utf8');
const reply=(x,status=200)=>Response.json(x,{status});
const start={action:'start',operationId:'start-op-0000000001',entry:1000000,terms:'east-boss-v1'};
test('durable actor route binds owner and keeps GET/retry off D1',async()=>{
 const sql=new DatabaseSync(':memory:');
 sql.exec("CREATE TABLE kp_wallets(guild TEXT,user TEXT,balance INTEGER CHECK(balance>=0),PRIMARY KEY(guild,user));CREATE TABLE kp_debts(guild TEXT,user TEXT,amount INTEGER);CREATE TABLE kp_ledger(id TEXT PRIMARY KEY,guild TEXT,user TEXT,delta INTEGER,kind TEXT,at INTEGER);CREATE TRIGGER kp_ledger_apply AFTER INSERT ON kp_ledger BEGIN UPDATE kp_wallets SET balance=balance+NEW.delta WHERE guild=NEW.guild AND user=NEW.user;SELECT CASE WHEN changes()!=1 THEN RAISE(ABORT,'missing wallet') END;END;");
 sql.exec(schema);sql.prepare('INSERT INTO kp_wallets VALUES(?,?,?)').run(owner.guild,owner.user,2000000);sql.prepare('INSERT INTO mahjong_east_pool VALUES(?,?)').run(owner.guild,2000000);
 let reads=0,writes=0;
 const DB={prepare(q){return {bind(...args){return {async first(){reads++;return sql.prepare(q).get(...args)??null;},async run(){writes++;return sql.prepare(q).run(...args);}};}};}};
 const data=new Map(),storage={async get(k){return structuredClone(data.get(k));},async put(k,v){data.set(k,structuredClone(v));},async delete(k){data.delete(k);}};
 const key=owner.guild+':'+owner.user;
 let actor;
 const namespace={idFromName:x=>x,get:id=>({fetch:(url,init)=>actor.fetch(new Request(url,init))})};
 const env={DB,KP_MAHJONG_EAST_MODE:'durable-isolated',MAHJONG_EAST_MATCH:namespace,MAHJONG_EAST_C3:{fetch:async url=>url.endsWith('/health')?Response.json({ready:true,version:'c3-v1.0-observation-1'}):new Response(null,{status:503})}};
 const open=()=>new MahjongEastMatch({id:key,storage},env);
 actor=open();
 const request=(body,subject=owner)=>mahjongEastApi(new Request('https://example.test/api/kp/mahjong-east',body?{method:'POST',body:JSON.stringify(body)}:{}),env,subject,reply);
 try{
  assert.equal((await request(null)).status,200);assert.deepEqual([reads,writes],[0,0]);
  const x=await request(start);assert.equal(x.status,200);
  const s=await x.json();assert.equal(s.session.status,'playing');assert.equal(s.session.seed,undefined);
  assert.equal(sql.prepare('SELECT balance FROM kp_wallets').get().balance,1000000);
  const io=[reads,writes];actor=open();
  assert.deepEqual((await (await request(null)).json()).session,s.session);
  assert.deepEqual(await (await request(start)).json(),s);assert.deepEqual([reads,writes],io);
  assert.equal((await request(null,{...owner,user:'100000000000000102'})).status,404);
  const move={action:'move',operationId:'move-op-0000000001',matchId:s.session.matchId,sequence:1,choice:0};
  assert.equal((await request(move)).status,409);assert.deepEqual([reads,writes],io);
 }finally{sql.close();}
});
