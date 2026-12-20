import {DatabaseSync} from 'node:sqlite';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {main,processHistory,pack} from './kp-history-pack.mjs';
import {readSnapshot} from '../services/valorant-results/src/kp-snapshot.ts';
function fixture(){
 const db=new DatabaseSync(':memory:');
 db.exec(`CREATE TABLE kp_operations(id TEXT UNIQUE,state TEXT NOT NULL,response TEXT);
 CREATE TABLE live(data TEXT);
 CREATE TRIGGER kp_operation_apply AFTER INSERT ON kp_operations BEGIN
 INSERT INTO live VALUES(NEW.state); END;`);
 const insert=db.prepare("INSERT INTO kp_operations VALUES(?,?,'ok')");
 for(let i=0;i<24;i++)insert.run('race-settle:'+i,JSON.stringify({relics:'星'.repeat(4000),raceBets:[{id:i}]}));
 const query=async(sql,args=[])=>db.prepare(sql).all(...args);
 return {db,query};
}
test('preview, canary, full run and replay preserve all historical JSON and race news',async()=>{
 const {db,query}=fixture();
 const before=await query('SELECT * FROM kp_operations ORDER BY rowid');
 assert.equal((await processHistory(query)).written,0);
 assert.deepEqual(await query('SELECT * FROM kp_operations ORDER BY rowid'),before);
 assert.equal((await processHistory(query,{apply:true,limit:10})).written,10);
 assert.equal((await processHistory(query,{apply:true})).written,14);
 assert.equal((await processHistory(query,{apply:true})).written,0);
 const after=await query('SELECT * FROM kp_operations ORDER BY rowid');
 for(const row of after)row.state=await readSnapshot(row.state);
 assert.deepEqual(after,before);
 assert.deepEqual((await query('SELECT data FROM live')).map(x=>x.data),before.map(x=>x.state));
 assert.equal((await query("SELECT * FROM kp_operations o,json_each(o.state,'$.raceBets') b")).length,24);
 assert.equal(await pack('{}',false),null);
 db.close();
});
test('trigger changes, concurrent updates and non-owner runs stop safely',async()=>{
 const {db,query}=fixture();
 await assert.rejects(processHistory(async(sql,args)=>{
  if(sql.startsWith('UPDATE'))db.exec("UPDATE kp_operations SET state='{}' WHERE rowid=1");
  return query(sql,args);
 },{apply:true}),/concurrent change/);
 assert.equal((await query('SELECT state FROM kp_operations WHERE rowid=1'))[0].state,'{}');
 db.exec('CREATE TRIGGER dangerous AFTER UPDATE ON kp_operations BEGIN DELETE FROM live; END;');
 await assert.rejects(processHistory(query,{apply:true}),/unknown operation triggers/);
 await assert.rejects(main({}),/owner only/);
 db.close();
});
test('owner run checks the first ten a second time, daily tail and preview cannot double-write',async t=>{
 const {db,query}=fixture();
 const env={CLOUDFLARE_ACCOUNT_ID:'a'.repeat(32),CLOUDFLARE_API_TOKEN:'fixture',GITHUB_REPOSITORY:'altepop/keso-gamble',
 GITHUB_REF:'refs/heads/main',GITHUB_EVENT_NAME:'workflow_dispatch',GITHUB_ACTOR:'altepop',KP_HISTORY_MODE:'pack'};
 let writes=0;
 t.mock.method(globalThis,'setTimeout',cb=>cb());
 t.mock.method(globalThis,'fetch',async(url,opt)=>{
  const metadata={uuid:'bf23ab40-814f-4626-9e0b-36739ac41750',name:'valorant-results',file_size:500};
  let result=metadata;
  if(opt.body){
   const {sql,params}=JSON.parse(opt.body);
   assert.ok(params.length<=100);
   const results=await query(sql,params);
   if(sql.startsWith('UPDATE'))writes+=results.length;
   result=[{success:true,results}];
  }
  return {ok:true,json:async()=>({success:true,result})};
 });
 await assert.rejects(main({...env,GITHUB_REF:'refs/heads/test'}));
 await main({...env,KP_HISTORY_MODE:'preview'});
 assert.equal(writes,0);
 await main(env);
 assert.equal(writes,24);
 await main({...env,GITHUB_EVENT_NAME:'schedule',KP_HISTORY_MODE:'recent'});
 assert.equal(writes,24);
 db.close();
});
