// Runs only in an isolated local Miniflare runtime and against pinned public model assets.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {fileURLToPath} from 'node:url';
import {Miniflare,Response as MfResponse} from 'miniflare';
import {build} from 'esbuild';
import {createC3Reviewer} from './mahjong-c3-infer.mjs';
import {initializeKp,createKpSession} from '../src/kp.ts';
import {kpApi} from '../src/kp-api.ts';
import {baselineEastCpu} from '../src/mahjong-east-session.js';
const owner={guild:'100000000000000100',user:'100000000000000101'};
const mapping={guildId:owner.guild,accounts:[{riotId:'EastFixture#JP1',discordUserId:owner.user}]};
const entry=5000,base='https://east-isolated.test/api/kp/mahjong-east';
const miai=process.argv[2]==='--miai';
async function localMiai(path,input){
 const r=await fetch('http://127.0.0.1:'+Number(process.env.PORT||8788)+path,{
  method:input?'POST':'GET',headers:{Authorization:'Bearer '+process.env.MAHJONG_C3_SERVICE_TOKEN,'Content-Type':'application/json'},
  body:input?JSON.stringify(input):undefined,signal:AbortSignal.timeout(15000)
 });
 assert.equal(r.status,200);
 const value=await r.json();assert.equal(value.version,'miai-4p-east-B-v1');return value;
}
const runtime=miai?{
 version:'miai-4p-east-B-v1',
 probe:async()=>assert.ok((await localMiai('/health')).ready),
 infer:async input=>(await localMiai('/infer',input)).result,
 close:async()=>{}
}:await createC3Reviewer(process.argv[2]||process.env.C3_ASSETS_ROOT);
let mf,metrics=null,offline=false,inferences=0;
try{
 await runtime.probe();
 const bundle=await build({entryPoints:[fileURLToPath(new URL('./fixtures/mahjong-east-miniflare-worker.js',import.meta.url))],bundle:true,platform:'browser',format:'esm',target:'es2022',write:false});
 const worker=bundle.outputFiles[0].text;
 // Actual workerd SQLite Durable Object and D1. No credentials or remote bindings.
 // Miniflare 5.20261019.2-beta uses workers[].config, a module manifest,
 // typed env bindings and explicit DO exports (not the legacy v4 options).
 const workerName='east-real-do';
 mf=new Miniflare({workers:[{config:{
  name:workerName,compatibilityDate:'2026-10-24',
  manifest:{mainModule:'worker.mjs',modules:{'worker.mjs':{type:'esm',contents:worker}}},
  exports:{MahjongEastMatch:{type:'durable-object',storage:'sqlite'}},
  env:{
   EAST_C3_TEST_ONLY:{type:'text',value:miai?'0':'1'},
   DB:{type:'d1'},
   KP_MAHJONG_EAST_MODE:{type:'text',value:'durable-isolated'},
   MAHJONG_EAST_MATCH:{type:'durable-object',worker:workerName,exportName:'MahjongEastMatch'},
   MAHJONG_EAST_C3:{type:'fetcher',handler:async request=>{
    if(offline)return new MfResponse(null,{status:503});
    const path=new URL(request.url).pathname;
    if(path==='/health')return MfResponse.json({ready:true,version:runtime.version});
    if(path!=='/infer')return new MfResponse(null,{status:404});
    const input=await request.json();inferences++;
    return MfResponse.json({version:runtime.version,result:await runtime.infer(input)});
   }}
  }
 }}]});
 const DB=await mf.getD1Database('DB',workerName),ns=await mf.getDurableObjectNamespace('MAHJONG_EAST_MATCH',workerName);
 console.log('MAHJONG_EAST_MF5_BINDINGS_OK');
 const env={DB,KP_MAHJONG_EAST_MODE:'durable-isolated',
  MAHJONG_EAST_C3:{fetch:async()=>new Response(null,{status:503})},
  MAHJONG_EAST_MATCH:{idFromName:name=>ns.idFromName(name),get:id=>({fetch:async(url,init)=>{
   const response=await ns.get(id).fetch(url,init);
   const header=response.headers.get('x-east-fixture-metrics');
   assert.ok(header,'missing actor metrics: status '+response.status);
   metrics=JSON.parse(header);
   return response;
  }})}
 };
 await initializeKp(env,mapping);
 const schema=readFileSync(new URL('../schema/mahjong-east-isolated.sql',import.meta.url),'utf8');
 const sqlite=new DatabaseSync(':memory:');
 try{
  sqlite.exec(schema);
  for(const {sql} of sqlite.prepare('SELECT sql FROM sqlite_schema WHERE sql IS NOT NULL ORDER BY rowid').all())await DB.prepare(sql).run();
 }finally{sqlite.close();}
 await DB.prepare('UPDATE kp_wallets SET balance=? WHERE guild=? AND user=?').bind(2*entry,owner.guild,owner.user).run();
 await DB.prepare('INSERT INTO mahjong_east_pool VALUES(?,?)').bind(owner.guild,2*entry).run();
 const token=await createKpSession(env,owner.guild,owner.user);
 const req=(body,auth=true)=>kpApi(new Request(base,{headers:{...(auth?{Authorization:'Bearer '+token}:{}),...(body?{'Content-Type':'application/json'}:{})},...(body?{method:'POST',body:JSON.stringify(body)}:{})}),env,mapping);
 const ok=async(body)=>{const r=await req(body),v=await r.json();assert.equal(r.status,200,JSON.stringify(v));return v;};
 const balance=async()=>(await DB.prepare('SELECT balance FROM kp_wallets WHERE guild=? AND user=?').bind(owner.guild,owner.user).first()).balance;
 const pool=async()=>(await DB.prepare('SELECT available FROM mahjong_east_pool WHERE guild=?').bind(owner.guild).first()).available;
 assert.equal((await req(null,false)).status,401);
 console.log('MAHJONG_EAST_MF5_AUTH_OK');
 const start={action:'start',operationId:'east-real-start-00001',entry,terms:'east-miai-v3'};
 offline=true;
 assert.equal((await req(start)).status,503);assert.equal(await balance(),2*entry);
 offline=false;
 let s=(await ok(start)).session;assert.equal(s.status,'playing');assert.equal(s.seed,undefined);assert.equal(await balance(),entry);
 const startMetrics=structuredClone(metrics);
 console.log('MAHJONG_EAST_MF5_ESCROW_OK '+JSON.stringify(startMetrics));
 assert.deepEqual((await ok(start)).session,s);
 assert.deepEqual((await ok()).session,s);
 assert.deepEqual([metrics.reads,metrics.writes,metrics.statements],[startMetrics.reads,startMetrics.writes,startMetrics.statements]);
 const same=(a,b)=>a.type===b.type&&a.id===b.id&&Boolean(a.riichi)===Boolean(b.riichi)&&a.kind===b.kind&&JSON.stringify(a.use)===JSON.stringify(b.use);
 const player=baselineEastCpu();let moves=0,midFailureChecked=false;
 while(s.status==='playing'){
  assert.ok(++moves<4000);
  const action=player(s.request),choice=s.choices.findIndex(a=>same(a,action));assert.ok(choice>=0);
  const move={action:'move',operationId:'east-real-move-'+String(moves).padStart(8,'0'),matchId:s.matchId,sequence:s.seq,choice};
  if(!midFailureChecked){
   offline=true;
   const r=await req(move);offline=false;
   if(r.status===503){assert.deepEqual((await ok()).session,s);assert.equal(await balance(),entry);midFailureChecked=true;}
   else{assert.equal(r.status,200);s=(await r.json()).session;continue;}
  }
  s=(await ok(move)).session;
  assert.deepEqual((await ok(move)).session,s);
  assert.deepEqual((await ok()).session,s);
  if(s.status==='playing')assert.deepEqual([metrics.reads,metrics.writes,metrics.statements],[startMetrics.reads,startMetrics.writes,startMetrics.statements]);
 }
 assert.equal(s.status,'finished');assert.ok(midFailureChecked);assert.ok(inferences>0);
 assert.equal(s.scores.reduce((x,y)=>x+y,0),100000);
 assert.equal(await balance(),entry+s.settlement.payout);
 assert.equal(await balance()+await pool(),4*entry);
 const ledger=await DB.prepare("SELECT kind,COUNT(*) n FROM kp_ledger WHERE kind IN ('mahjong-east-entry','mahjong-east-settle') GROUP BY kind").all();
 assert.equal(ledger.results.find(x=>x.kind==='mahjong-east-entry')?.n,1);
 assert.equal(ledger.results.find(x=>x.kind==='mahjong-east-settle')?.n??0,s.settlement.payout>0?1:0);
 console.log('MAHJONG_EAST_REAL_DO '+JSON.stringify({moves,inferences,startMetrics,finalMetrics:metrics,rank:s.settlement.rank,midFailureChecked,net:s.settlement.net,authD1Included:false}));
}finally{if(mf)await mf.dispose();await runtime.close();}
