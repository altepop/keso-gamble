// Only ephemeral D1 bindings obtained from the fixture's Miniflare runtime.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {writeFileSync} from 'node:fs';
import {readCoachIndexedRows} from '../src/coach-report-storage.ts';
import {readCoachMemberReport} from '../src/coach-member-report.ts';
import {projectCoachSelfReport} from '../src/coach-self-report.ts';
import {measureD1,planOrderedPages,scanSnapshotOnce} from './coach-input-projection-local-budget.mjs';
import {projectMatch,makeStub,sufficientAnalysis} from './coach-sufficient-statistics-local.mjs';
import {reserveCost,SCHEMA_SQL} from './coach-seed-prefix.mjs';
const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const bytes=x=>Buffer.byteLength(JSON.stringify(x),'utf8');
const MAX=262144,table='coach_bench_sufficient_v1',header='coach_bench_sufficient_generation_v1';
const select=async(db,q,p=[])=>{assert.match(q,/^(SELECT|EXPLAIN QUERY PLAN)\b/);return (await db.prepare(q).bind(...p).all()).results;};
const scopeFor=size=>({size,owner:'cpu-owner-'+size,key:JSON.stringify(['fixture-guild-'+size,'cpu-owner-'+size,['cpu-owner-'+size],1])});
const accountsFor=scope=>[{riotId:'Dolly#SDGs',name:'Dolly',tag:'SDGs',puuid:scope.owner}];
const sourceSql=cursor=>`SELECT r.match_id,r.ended_at,r.recorded_at,r.map,r.act_name,r.players_json,r.teams_json,
 e.rounds_json,e.kills_json,e.recorded_at AS events_recorded_at,f.rounds AS round_count,f.kills AS kill_count
 FROM coach_report_candidates c JOIN bench_full_rosters r ON r.match_id=c.match_id
 LEFT JOIN bench_full_rounds e ON e.match_id=c.match_id
 LEFT JOIN coach_report_round_facts f ON f.match_id=c.match_id AND f.version=1 AND f.events_recorded_at=e.recorded_at
 WHERE c.puuid=?${cursor?' AND (c.ended_at,c.match_id)<(?,?)':''}
 ORDER BY c.ended_at DESC,c.match_id DESC LIMIT ?`;
async function sourceRows(db,scope){
 const rows=[];let cursor=null;
 for(;;){const page=await select(db,sourceSql(cursor),[scope.owner,...(cursor??[]),16]);rows.push(...page);if(page.length<16)break;const r=page.at(-1);cursor=[r.ended_at,r.match_id];}
 assert.equal(rows.length,scope.size);assert.equal(new Set(rows.map(r=>r.match_id)).size,rows.length);return rows;
}
async function revision(db,scope){const a=await select(db,'SELECT revision FROM coach_report_revisions WHERE puuid=?',[scope.owner]);return JSON.stringify([a[0]?.revision??0]);}
async function ready(db,scope,gen,manifest,rev,archiveDigest){
 const a=await select(db,'SELECT * FROM '+header+' WHERE scope_key=? AND generation=?',[scope.key,gen]);assert.equal(a.length,1);
 const h=a[0];assert.ok(h.state==='ready'&&h.manifest===manifest&&h.revision===rev&&h.archive_digest===archiveDigest&&h.algorithm==='sufficient-v1'&&h.expected_count===scope.size);return h;
}
function oldDb(db){return {prepare(q){return db.prepare(q.replaceAll('valorant_match_rosters','bench_full_rosters').replaceAll('valorant_match_round_events','bench_full_rounds'));}};}
async function inputAdapter(owner,rows){
 let expected;
 await readCoachIndexedRows({prepare(sql){return {bind(...params){expected={sql,params};return {all:async()=>({results:[]})};}};}},[owner]);
 let calls=0;
 return {db:{prepare(q){assert.equal(q,expected.sql);return {bind(...p){assert.deepEqual(p,expected.params);return {all:async()=>{calls++;return {results:structuredClone(rows)};}};}};}},calls:()=>calls};
}
export async function runSufficientProjection({runtime,workerName,manifest,oracleRoot,output,remoteWrites}){
 assert.equal(process.env.COACH_PROJECTION_LOCAL_ONLY,'1');assert.ok(!process.env.COACH_DEPLOYED_REHEARSAL&&!process.env.COACH_SEED_PHASE);
 assert.equal(remoteWrites,0);assert.equal(manifest,'e1eb46c97ae9de05faa943c56de283c3ee548b43962f7685dc60d58a9c4df4e0');
 const meter={phase:'before',byPhase:{}},db=measureD1(await runtime.getD1Database('PRIMARY',workerName),meter),archive=measureD1(await runtime.getD1Database('ARCHIVE',workerName),meter);
 const before=await scanSnapshotOnce(db),beforeArchive=await scanSnapshotOnce(archive);
 const archiveDigest=digest(beforeArchive),generation=digest([manifest,'sufficient-v1',before,beforeArchive]);
 const baseSchema=await select(db,SCHEMA_SQL),baseArchiveSchema=await select(archive,SCHEMA_SQL);
 meter.phase='generation';
 let reserved=0,batches=0;
 async function batch(q){const r=await db.batch(q);reserved+=reserveCost(r.reduce((n,x)=>n+x.meta.rows_written,0));batches++;assert.ok(reserved<=5000);return r;}
 await batch([
 db.prepare('CREATE TABLE '+header+"(scope_key TEXT NOT NULL,generation TEXT NOT NULL,state TEXT NOT NULL,manifest TEXT NOT NULL,revision TEXT NOT NULL,archive_digest TEXT NOT NULL,algorithm TEXT NOT NULL,expected_count INTEGER NOT NULL,input_digest TEXT NOT NULL,PRIMARY KEY(scope_key,generation)) WITHOUT ROWID"),
 db.prepare('CREATE TABLE '+table+'(scope_key TEXT NOT NULL,generation TEXT NOT NULL,ended_at INTEGER NOT NULL,match_id TEXT NOT NULL,body TEXT NOT NULL,input_digest TEXT NOT NULL,source_digest TEXT NOT NULL,PRIMARY KEY(scope_key,generation,ended_at DESC,match_id DESC)) WITHOUT ROWID')]);
 const old=await import(pathToFileURL(resolve(oracleRoot,'services/valorant-results/src/coach-member-report.ts')).href),oldProject=await import(pathToFileURL(resolve(oracleRoot,'services/valorant-results/src/coach-self-report.ts')).href);
 const cases=[];
 for(const size of [250,520]){
  const scope=scopeFor(size),accounts=accountsFor(scope);
  meter.phase='generation';
  const rev=await revision(db,scope),source=await sourceRows(db,scope);
  const generatedStart=performance.now(),projection=source.map(row=>projectMatch(row,accounts)),generationWallMs=performance.now()-generatedStart;
  const records=projection.map((x,i)=>({ended_at:x.ended_at,match_id:x.match_id,body:JSON.stringify(x),input_digest:digest(x),source_digest:digest(source[i])}));
  const inputDigest=digest(records);
  await batch([db.prepare('INSERT INTO '+header+' VALUES (?,?,?,?,?,?,?,?,?)').bind(scope.key,generation,'staging',manifest,rev,archiveDigest,'sufficient-v1',size,inputDigest)]);
  for(let i=0;i<records.length;i+=16)await batch(records.slice(i,i+16).map(r=>db.prepare('INSERT INTO '+table+' VALUES (?,?,?,?,?,?,?)').bind(scope.key,generation,r.ended_at,r.match_id,r.body,r.input_digest,r.source_digest)));
  const stored=await select(db,'SELECT ended_at,match_id,body,input_digest,source_digest FROM '+table+' WHERE scope_key=? AND generation=? ORDER BY ended_at DESC,match_id DESC',[scope.key,generation]);
  assert.equal(stored.length,size);assert.equal(digest(stored),inputDigest);assert.equal(await revision(db,scope),rev);
  const pub=await batch([db.prepare('UPDATE '+header+' SET state=? WHERE scope_key=? AND generation=? AND state=? AND input_digest=? AND revision=?').bind('ready',scope.key,generation,'staging',inputDigest,rev)]);
  assert.equal(pub[0].meta.changes,1);
  meter.phase='scan-'+size;
  const window=records.slice(0,250),wireSizes=window.map(bytes),decodedSizes=projection.slice(0,250).map(bytes);
  // Conservative max per row of the two encodings. Neither envelope nor
  // checkpoint bytes are yet included in the full invocation bound.
  const sizes=wireSizes.map((n,i)=>Math.max(n,decodedSizes[i]));
  const plan=planOrderedPages(sizes,MAX,18),fixed=planOrderedPages(sizes,MAX,14);
  const decoded=[];let cursor=null,maxWire=0,maxDecoded=0,maxPageRows=0;
  await ready(db,scope,generation,manifest,rev,archiveDigest);
  for(const take of plan.sizes){
   assert.equal(await revision(db,scope),rev);await ready(db,scope,generation,manifest,rev,archiveDigest);
   const page=await select(db,'SELECT ended_at,match_id,body,input_digest,source_digest FROM '+table+' WHERE scope_key=? AND generation=?'+(cursor?' AND (ended_at,match_id)<(?,?)':'')+' ORDER BY ended_at DESC,match_id DESC LIMIT ?',[scope.key,generation,...(cursor??[]),take]);
   assert.equal(page.length,take);const vals=page.map(r=>{const x=JSON.parse(r.body);assert.equal(digest(x),r.input_digest);assert.equal(x.match_id,r.match_id);assert.equal(x.ended_at,r.ended_at);return x;});
   maxWire=Math.max(maxWire,bytes(page));maxDecoded=Math.max(maxDecoded,bytes(vals));maxPageRows=Math.max(maxPageRows,take);assert.ok(maxWire<=MAX&&maxDecoded<=MAX);
   decoded.push(...vals);const last=page.at(-1);cursor=[last.ended_at,last.match_id];
  }
  assert.equal(await revision(db,scope),rev);await ready(db,scope,generation,manifest,rev,archiveDigest);assert.equal(digest(decoded),digest(projection.slice(0,250)));
  meter.phase='oracle';
  const coverage={people:[],enabled:true},verified=accounts.map(({riotId,puuid})=>({riotId,puuid}));
  const ref=await old.readCoachMemberReport(oldDb(db),'VDK',coverage,verified,archive,true,true);
  const fullDigest=digest(ref),projectedDigest=digest(oldProject.projectCoachSelfReport(ref));assert.equal(ref.archivedMatches,250);
  const checks=[];
  for(const n of [1,8,14,18]){
   const adapt=await inputAdapter(scope.owner,decoded.map(makeStub)),h=sufficientAnalysis(decoded,n);
   const report=await readCoachMemberReport(adapt.db,'VDK',coverage,verified,archive,true,true,undefined,h.analysis);
   assert.equal(adapt.calls(),1);const fullMatch=digest(report)===fullDigest,projectedMatch=digest(projectCoachSelfReport(report))===projectedDigest;
   // Keep only differing top-level field names, no private values.
   checks.push({batch:n,fullMatch,projectedMatch,differences:Object.keys(ref).filter(k=>digest([ref[k]])!==digest([report[k]])),...h.metrics});
  }
  cases.push({size,sourceCount:source.length,inputDigest,fullDigest,projectedDigest,generationWallMs,verifiedMatches:projection.filter(x=>x.observation!==null).length,verifiedWindow:decoded.filter(x=>x.observation!==null).length,meanRowBytes:Math.round(records.reduce((n,r)=>n+bytes(r),0)/records.length),maxRowBytes:Math.max(...records.map(bytes)),maxWire,maxDecoded,maxPageRows,pages:plan.sizes.length,pageSizes:plan.sizes,atMost14Pages:fixed.sizes.length,plannedInvocations:1+plan.sizes.length+6+2,scan:meter.byPhase['scan-'+size],checks});
 }
 meter.phase='after';
 const after=await scanSnapshotOnce(db),afterArchive=await scanSnapshotOnce(archive),added=new Set([table,header]);
 assert.deepEqual(after.tables.filter(t=>!added.has(t.name)),before.tables);assert.equal(after.tables.length,before.tables.length+2);assert.deepEqual(afterArchive,beforeArchive);
 const finalSchema=await select(db,SCHEMA_SQL);assert.deepEqual(finalSchema.filter(t=>!added.has(t.name)),baseSchema);assert.deepEqual(await select(archive,SCHEMA_SQL),baseArchiveSchema);
 const totals=Object.values(meter.byPhase).reduce((a,x)=>({reads:a.reads+x.reads,writes:a.writes+x.writes,queries:a.queries+x.queries}),{reads:0,writes:0,queries:0});
 const generationReads=meter.byPhase.generation.reads,verificationReads=totals.reads-generationReads;
 const result={manifest,generation,archiveDigest,sourceWrites:remoteWrites,cloudMutations:0,oldTablesUnchanged:true,reserved,batches,totals,generationReads,verificationReads,phaseMetadata:meter.byPhase,allReadGate:totals.reads<=20000,writeGate:reserved<=5000,allParity:cases.every(c=>c.checks.every(t=>t.fullMatch&&t.projectedMatch)),cases};
 writeFileSync(output,JSON.stringify(result,null,2)+'\n',{mode:0o600});console.log('COACH_SUFFICIENT_LOCAL '+JSON.stringify(result));
}
