import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {Miniflare} from 'miniflare';
import {initializeKp,createKpSession} from '../src/kp.ts';
import {kpApi} from '../src/kp-api.ts';
import {mahjongEastApi} from '../src/mahjong-east-api.js';
import {baselineEastCpu} from '../src/mahjong-east-session.js';
const guild='100000000000000100',user='100000000000000101',owner={guild,user};
const other={guild,user:'100000000000000102'};
const mapping={guildId:guild,accounts:[{riotId:'Test#JP1',discordUserId:user}]};
const endpoint='http://localhost/api/kp/mahjong-east';
const reply=(body,status=200)=>Response.json(body,{status});
const op=n=>'east-op-'+String(n).padStart(12,'0');
test('mahjong route is off by default without touching DB',async()=>{
 assert.equal((await kpApi(new Request(endpoint),{DB:null},mapping)).status,404);
});
test('isolated Miniflare: auth, atomic start, restore, owner and stale move checks',async()=>{
 const mf=new Miniflare({workers:[{config:{name:'east-isolated',compatibilityDate:'2026-10-24',env:{DB:{type:'d1'}},manifest:{mainModule:'worker.mjs',modules:{'worker.mjs':{type:'esm',contents:'export default {fetch(){return new Response("fixture")}}'}}}}}]});
 try{
  const DB=await mf.getD1Database('DB','east-isolated');
  const env={DB,KP_MAHJONG_EAST_MODE:'isolated',MAHJONG_EAST_C3:{fetch:async()=>new Response(null,{status:503})}};
  await initializeKp(env,mapping);
  const sqlite=new DatabaseSync(':memory:');
  try{
   sqlite.exec(readFileSync(new URL('../schema/mahjong-east-isolated.sql',import.meta.url),'utf8'));
   for(const {sql} of sqlite.prepare('SELECT sql FROM sqlite_schema WHERE sql IS NOT NULL ORDER BY rowid').all())await DB.prepare(sql).run();
  }finally{sqlite.close();}
  await DB.prepare('UPDATE kp_wallets SET balance=10000 WHERE guild=? AND user=?').bind(guild,user).run();
  assert.equal((await kpApi(new Request(endpoint),env,mapping)).status,401);
  const token=await createKpSession(env,guild,user);
  const authenticated=new Request(endpoint,{headers:{Authorization:'Bearer '+token}});
  assert.equal((await kpApi(authenticated,env,mapping)).status,200);
  const req=(body,subject=owner,query='')=>mahjongEastApi(new Request(endpoint+query,body?{method:'POST',body:JSON.stringify(body)}:{}),env,subject,reply,{chooseCpu:baselineEastCpu(),now:1});
  const balance=async()=>(await DB.prepare('SELECT balance FROM kp_wallets WHERE guild=? AND user=?').bind(guild,user).first()).balance;
  const start={action:'start',operationId:op(1),entry:5000,terms:'east-miai-v3'};
  assert.equal((await req({...start,seed:1})).status,400);
  // Use the real binding path, not the injected CPU: unavailable and wrong-version services must never charge.
  const actualStart=()=>mahjongEastApi(new Request(endpoint,{method:'POST',body:JSON.stringify(start)}),env,owner,reply);
  assert.equal((await actualStart()).status,503);
  env.MAHJONG_EAST_C3={fetch:async()=>Response.json({ready:true,version:'wrong-model'})};
  assert.equal((await actualStart()).status,503);
  assert.equal(await balance(),10000);
  assert.equal((await DB.prepare("SELECT COUNT(*) n FROM mahjong_east_matches").first()).n,0);
  const initial=await req(start);assert.equal(initial.status,200);
  const a=await initial.json(),id=a.session.matchId;
  assert.equal(a.session.status,'playing');assert.equal(a.session.seed,undefined);assert.equal(a.session.checkpoint,undefined);
  assert.equal(await balance(),5000);
  assert.deepEqual(await (await req(start)).json(),a);
  assert.equal((await req({...start,operationId:op(2)})).status,409);
  assert.equal((await req(null,other,'?matchId='+id)).status,404);
  const move={action:'move',operationId:op(3),matchId:id,sequence:0,choice:0};
  assert.equal((await req({...move,score:[1,2,3,4]})).status,400);
  assert.equal((await req({...move,choice:200})).status,400);
  const m=await req(move);assert.equal(m.status,200);
  const b=await m.json();assert.equal(b.session.seq,1);
  assert.deepEqual(await (await req(move)).json(),b);
  assert.deepEqual((await (await req(null,owner,'?matchId='+id)).json()).session,b.session);
  assert.equal((await req({...move,operationId:op(4)})).status,409);
  assert.equal(await balance(),5000);
  assert.equal((await DB.prepare("SELECT COUNT(*) n FROM kp_ledger WHERE kind='mahjong-east-entry'").first()).n,1);
 }finally{await mf.dispose();}
});

test('the scheduled wake-up calls only /health, every 10 minutes, and never throws',async()=>{
 const {keepMiaiAwake}=await import('../src/mahjong-east-api.js');
 const calls=[];let reply=async()=>Response.json({ready:true});
 const env={KP_MAHJONG_EAST_MODE:'durable-live',MAHJONG_EAST_MATCH:{idFromName(){}},MAHJONG_EAST_C3:{fetch:async(url,init)=>{calls.push([new URL(url).pathname,init.method]);return reply();}}};
 const results=[];for(let m=0;m<60;m++)results.push(await keepMiaiAwake(env,m*60000));
 assert.deepEqual(calls,Array.from({length:6},()=>['/health','GET']));
 assert.equal(results.filter(r=>r==='awake').length,6);
 reply=async()=>new Response(null,{status:502});assert.equal(await keepMiaiAwake(env,6*60000),'waking');
 reply=async()=>{throw Object.assign(Error('t'),{name:'TimeoutError'});};assert.equal(await keepMiaiAwake(env,6*60000),'waking');
 calls.length=0;
 assert.equal(await keepMiaiAwake({...env,KP_MAHJONG_EAST_MODE:'off'},6*60000),'skipped');
 assert.equal(await keepMiaiAwake({KP_MAHJONG_EAST_MODE:'durable-live',MAHJONG_EAST_MATCH:env.MAHJONG_EAST_MATCH},6*60000),'skipped');
 assert.equal(calls.length,0);
});
