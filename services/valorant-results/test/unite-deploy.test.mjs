import test from 'node:test';import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';import {DatabaseSync} from 'node:sqlite';
import {ensureUniteSchema,auditUniteSchema} from '../scripts/ensure-unite-rewards.mjs';
const env={CLOUDFLARE_ACCOUNT_ID:'a'.repeat(32),CLOUDFLARE_API_TOKEN:'test-only'};
function fixture(){
 const dir=mkdtempSync(join(tmpdir(),'unite-atomic-deploy-')),sql=new DatabaseSync(':memory:');
 writeFileSync(join(dir,'wrangler.jsonc'),JSON.stringify({name:'valorant-results',d1_databases:[{binding:'DB',database_id:'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'}]}));
 sql.exec("CREATE TABLE kp_state(guild TEXT,user TEXT,data TEXT,version INTEGER,PRIMARY KEY(guild,user));CREATE TABLE kp_wallets(guild TEXT,user TEXT,balance INTEGER,PRIMARY KEY(guild,user));CREATE TABLE kp_ledger(id TEXT PRIMARY KEY,guild TEXT,user TEXT,delta INTEGER,kind TEXT,at INTEGER);CREATE TABLE kp_debt_events(id TEXT PRIMARY KEY,guild TEXT,user TEXT,amount INTEGER,kind TEXT,at INTEGER)");
 const statements=[];
 const request=async(_url,opts)=>{
  const body=JSON.parse(opts.body),batch=body.batch??[body],results=[];
  for(const q of batch){statements.push(q.sql);if(/^(SELECT|PRAGMA)\b/.test(q.sql))results.push({success:true,results:sql.prepare(q.sql).all(...(q.params??[]))});else{sql.exec(q.sql);results.push({success:true,results:[]});}}
  return {ok:true,json:async()=>({success:true,result:results})};
 };
 return {dir,sql,request,statements,close(){sql.close();rmSync(dir,{recursive:true,force:true});}};
}
test('Unite provision is additive, repeatable, verifies trigger SQL and fails on drift',async()=>{
 const f=fixture();try{
  await ensureUniteSchema(f.dir,env,f.request);await ensureUniteSchema(f.dir,env,f.request);
  assert.equal(f.sql.prepare('SELECT COUNT(*) n FROM unite_atomic_receipts').get().n,0);
  assert.ok(f.statements.every(q=>/^(CREATE|SELECT|PRAGMA)\b/.test(q)));
  f.sql.exec("DROP TRIGGER unite_atomic_apply_v1;CREATE TRIGGER unite_atomic_apply_v1 AFTER INSERT ON unite_atomic_receipts BEGIN SELECT 1; END");
  await assert.rejects(ensureUniteSchema(f.dir,env,f.request),/trigger mismatch/);
 }finally{f.close();}
});
test('Unite audit is read-only, rejects missing ledger and stalled pending receipt',async()=>{
 const f=fixture();try{
  await ensureUniteSchema(f.dir,env,f.request);const now=1700000000000;
  f.statements.length=0;await auditUniteSchema(f.dir,env,f.request,now);
  assert.ok(f.statements.every(q=>q.startsWith('SELECT')));
  f.sql.prepare("INSERT INTO unite_pending_receipts VALUES('p','g','u','uid','f','name','{}','null',?,0)").run(now-16*60000);
  await assert.rejects(auditUniteSchema(f.dir,env,f.request,now),/pending receipts/);
  f.sql.exec("DELETE FROM unite_pending_receipts;DROP TRIGGER unite_atomic_apply_v1");
  f.sql.prepare("INSERT INTO unite_atomic_receipts VALUES('x','g','uid','u','f',1,4000,4000,1,0,'n',0,0,?,0,4000,'{}')").run(now-60000);
  await assert.rejects(auditUniteSchema(f.dir,env,f.request,now),/anomalies/);
 }finally{f.close();}
});
