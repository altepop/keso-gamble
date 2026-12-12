import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {build} from 'esbuild';
import {assertNewIds,validateOperator,compileWorkerSource,readClient} from '../scripts/coach-deployed-rehearsal.mjs';

test('explicit approval and confirmation required before any deployment',()=>{
 assert.throws(()=>validateOperator({}),/authorization/);
 assert.throws(()=>validateOperator({COACH_DEPLOYED_REHEARSAL:'950-EXPLICITLY-APPROVED'}),/confirmation/);
 assert.throws(()=>validateOperator({COACH_DEPLOYED_REHEARSAL:'950-EXPLICITLY-APPROVED',COACH_FREE_CONFIRMATION:'dashboard-free'}),/credentials/);
});
test('existing production ID or same dedicated ID fails closed',()=>{
 const a='00000000-0000-0000-0000-000000000001',b='00000000-0000-0000-0000-000000000002';
 assert.doesNotThrow(()=>assertNewIds({PRIMARY:a,ARCHIVE:b},[]));
 assert.throws(()=>assertNewIds({PRIMARY:a,ARCHIVE:b},[a]),/collision/);
 assert.throws(()=>assertNewIds({PRIMARY:a,ARCHIVE:a},[]),/collision/);
});
test('actual benchmark template compiles and rejects unauthenticated and non-GET requests without accessing D1',async()=>{
 const source=readFileSync('scripts/rehearse-position-archive.mjs','utf8');
 const begin='const sourceEntry='+String.fromCharCode(96),end=String.fromCharCode(96)+';\nconst bundle=';
 const i=source.indexOf(begin),j=source.indexOf(end,i);
 assert.ok(i>=0&&j>i);
 const template=source.slice(i+begin.length,j);
 const entry=new Function('legacy','main','checkpoints','return '+String.fromCharCode(96)+template+String.fromCharCode(96))(
  JSON.stringify('./src/coach-position-rollup.ts'),JSON.stringify('./src/coach-member-report.ts'),'http://127.0.0.1:1');
 const compiled=compileWorkerSource(entry);
 assert.ok(!compiled.includes('http://127.0.0.1:1'));
 const result=await build({stdin:{contents:compiled,resolveDir:process.cwd(),loader:'ts'},bundle:true,write:false,format:'esm',platform:'browser'});
 const mod=await import('data:text/javascript;base64,'+Buffer.from(result.outputFiles[0].text).toString('base64'));
 const env={BENCH_GATE:'offline-fixture-gate',BENCH_ROLE:'light'};
 const url='https://fixture.invalid/?count=250&mode=auth';
 const auth={Authorization:'Bearer '+env.BENCH_GATE};
 assert.equal((await mod.default.fetch(new Request(url),env)).status,404);
 assert.equal((await mod.default.fetch(new Request(url,{method:'POST',headers:auth}),env)).status,405);
 assert.equal((await mod.default.fetch(new Request('https://fixture.invalid/?count=250&mode=report',{headers:auth}),env)).status,404);
 assert.equal((await mod.default.fetch(new Request(url,{headers:auth}),env)).status,401);
});
test('actual browser client recovery works with fixture transport and never retries POST',async()=>{
 const token='a'.repeat(48),auth={Authorization:'Bearer '+token};let count=0,kind='recover',note=false;
 const response=(data,status=200)=>Response.json(data,{status,headers:{'X-Coach-Read-Scope':'scope-a'}});
 const fake=async(path,opts)=>{
  count++;
  if(path.startsWith('/api/kp/coach/read-access'))return response({authorized:true,scope:'scope-a'});
  if(opts.method==='POST')return response({error:'busy'},503);
  if(kind==='recover'&&count===1||kind==='fallback')return response({error:'busy'},503);
  if(kind==='denied')return response({error:'denied'},403);
  return response({positionCoverage:{sampleMatches:5}});
 };
 const req=readClient()('',fake,()=>token,()=>{note=true;},()=>({}));
 assert.deepEqual(await req('/api/kp/coach/positions',{headers:auth}),{positionCoverage:{sampleMatches:5}});
 assert.equal(count,2);
 kind='fallback';count=0;
 assert.deepEqual(await req('/api/kp/coach/positions',{headers:auth}),{positionCoverage:{sampleMatches:5}});
 assert.equal(count,3);assert.equal(note,true);
 kind='denied';count=0;
 await assert.rejects(req('/api/kp/coach/positions',{headers:auth}),e=>e.status===403);assert.equal(count,1);
 count=0;await assert.rejects(req('/api/kp/coach/notes',{method:'POST',headers:auth}),e=>e.status===503);assert.equal(count,1);
});

import {seal,unseal} from '../scripts/coach-deployed-state.mjs';
test('resume state is encrypted and tampering or wrong credential fails closed',()=>{
 const fake='offline-only-fixture-credential',value=Buffer.from(JSON.stringify({gate:'synthetic-gate',status:'ready'}));
 const sealed=seal(value,fake);assert.ok(!sealed.includes('synthetic-gate'));assert.deepEqual(unseal(sealed,fake),value);
 assert.throws(()=>unseal(sealed,'different-fixture-credential'));
 const parsed=JSON.parse(sealed),tag=Buffer.from(parsed.tag,'base64');tag[0]^=1;parsed.tag=tag.toString('base64');assert.throws(()=>unseal(JSON.stringify(parsed),fake));
});


test('smoke SQL guard admits the real exact indexed SELECT CTE, never arbitrary WITH or DML',async()=>{
 const {smokeReadTemplates,smokeSqlAllowed,compileSmokeSource}=await import('../scripts/coach-seed-smoke.mjs');
 const templates=await smokeReadTemplates();
 assert.equal(templates.length,2);
 for(const sql of templates){
  assert.equal(/^SELECT\b/i.test(sql.trim()),false,'original smoke rejected the actual indexed CTE');
  assert.equal(smokeSqlAllowed(sql,templates),true);
  assert.equal(smokeSqlAllowed(sql+'; DELETE FROM fixture',templates),false);
 }
 for(const sql of ['WITH x AS (SELECT 1) DELETE FROM fixture','WITH x AS (SELECT 1) SELECT * FROM x','INSERT INTO fixture VALUES(1)','SELECT 1; DELETE FROM fixture','PRAGMA table_info(fixture)'])assert.equal(smokeSqlAllowed(sql,templates),false);
 assert.equal(smokeSqlAllowed('SELECT body FROM fixture WHERE scope=?',templates),true);
 const raw=readFileSync('scripts/rehearse-position-archive.mjs','utf8');
 const start='const sourceEntry='+String.fromCharCode(96),end=String.fromCharCode(96)+';\nconst bundle=';
 const i=raw.indexOf(start),j=raw.indexOf(end,i);assert.ok(i>=0&&j>i);
 const entry=new Function('legacy','main','checkpoints','return '+String.fromCharCode(96)+raw.slice(i+start.length,j)+String.fromCharCode(96))(JSON.stringify('./src/coach-position-rollup.ts'),JSON.stringify('./src/coach-member-report.ts'),'http://127.0.0.1:1');
 const built=await build({stdin:{contents:await compileSmokeSource(entry),resolveDir:process.cwd(),loader:'ts'},bundle:true,write:false,format:'esm',platform:'browser'});
 const mod=await import('data:text/javascript;base64,'+Buffer.from(built.outputFiles[0].text).toString('base64'));
 const observed=[];
 const db={prepare(sql){observed.push(sql);return {bind(){return {async all(){return {results:[],meta:{rows_read:0,rows_written:0,duration:0}}}}}}}};
 const env={BENCH_GATE:'offline-smoke-gate',BENCH_ROLE:'load',PRIMARY:db,ARCHIVE:db};
 const response=await mod.default.fetch(new Request('https://fixture.invalid/?count=250&mode=report',{headers:{Authorization:'Bearer '+env.BENCH_GATE,'X-Bench-Session':'Bearer '+'a'.repeat(48)}}),env);
 assert.equal(response.status,200);
 assert.ok(observed.some(x=>/^WITH c0 AS \(SELECT/i.test(x)));
});
