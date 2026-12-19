// #950 LOCAL ONLY: no Cloudflare client, no remote database handles.
// Build and verify a proposed immutable input generation in ephemeral Miniflare D1.
// Do not reuse this builder as a remote provisioning or production migration script.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {readCoachIndexedRows} from '../src/coach-report-storage.ts';
import {readCoachMemberReport} from '../src/coach-member-report.ts';
import {projectCoachSelfReport} from '../src/coach-self-report.ts';
import {snapshot,reserveCost,SCHEMA_SQL} from './coach-seed-prefix.mjs';
import {planOrderedPages,measureD1,scanSnapshotOnce} from './coach-input-projection-local-budget.mjs';
const fields=['match_id','ended_at','recorded_at','map','act_name','players_json','teams_json','rounds_json','kills_json','events_recorded_at','round_count','kill_count'];
const cols=fields.join(',');
const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const bytes=x=>Buffer.byteLength(JSON.stringify(x),'utf8');
const table='coach_bench_input_v1',header='coach_bench_input_generation_v1';
const scopes=[250,520].map(size=>({size,owner:'cpu-owner-'+size,key:JSON.stringify(['fixture-guild-'+size,'cpu-owner-'+size,['cpu-owner-'+size],1])}));
const rowShape=r=>Object.fromEntries(fields.map(k=>[k,r[k]]));
const ddl=[
 'CREATE TABLE '+header+'(scope_key TEXT NOT NULL,generation TEXT NOT NULL,state TEXT NOT NULL CHECK(state IN (\'staging\',\'ready\')),source_manifest TEXT NOT NULL,source_revision TEXT NOT NULL,archive_digest TEXT NOT NULL,algorithm_version TEXT NOT NULL,expected_count INTEGER NOT NULL,input_digest TEXT NOT NULL,PRIMARY KEY(scope_key,generation)) WITHOUT ROWID',
 'CREATE TABLE '+table+'(scope_key TEXT NOT NULL,generation TEXT NOT NULL,match_id TEXT NOT NULL,ended_at INTEGER NOT NULL,recorded_at INTEGER,map TEXT,act_name TEXT,players_json TEXT,teams_json TEXT,rounds_json TEXT,kills_json TEXT,events_recorded_at INTEGER,round_count INTEGER,kill_count INTEGER,input_digest TEXT NOT NULL,PRIMARY KEY(scope_key,generation,ended_at DESC,match_id DESC)) WITHOUT ROWID'
];
const sourceSql=(cursor)=>`SELECT r.match_id,r.ended_at,r.recorded_at,r.map,r.act_name,r.players_json,r.teams_json,
 e.rounds_json,e.kills_json,e.recorded_at AS events_recorded_at,f.rounds AS round_count,f.kills AS kill_count
 FROM coach_report_candidates c JOIN bench_full_rosters r ON r.match_id=c.match_id
 LEFT JOIN bench_full_rounds e ON e.match_id=c.match_id
 LEFT JOIN coach_report_round_facts f ON f.match_id=c.match_id AND f.version=1 AND f.events_recorded_at=e.recorded_at
 WHERE c.puuid=?${cursor?' AND (c.ended_at,c.match_id)<(?,?)':''}
 ORDER BY c.ended_at DESC,c.match_id DESC LIMIT ?`;
const pageSql=(cursor)=>'SELECT '+cols+',input_digest FROM '+table+' WHERE scope_key=? AND generation=?'+(cursor?' AND (ended_at,match_id)<(?,?)':'')+' ORDER BY ended_at DESC,match_id DESC LIMIT ?';
const MAX_BYTES=262144;
function counter(){
 return {reads:0,writes:0,queries:0,reserved:0,batches:0};
}
function count(c,r){
 assert.ok(r.success===true&&Number.isSafeInteger(r.meta?.rows_read)&&r.meta.rows_read>=0&&Number.isSafeInteger(r.meta?.rows_written)&&r.meta.rows_written>=0,'Missing local D1 metadata');
 c.reads+=r.meta.rows_read;c.writes+=r.meta.rows_written;c.queries++;
}
async function select(db,c,sql,args=[]){
 assert.match(sql,/^(SELECT|EXPLAIN QUERY PLAN)\b/);const r=await db.prepare(sql).bind(...args).all();count(c,r);assert.equal(r.meta.rows_written,0);return r.results;
}
async function batch(db,c,stmts){
 const r=await db.batch(stmts);let writes=0;
 for(const x of r){count(c,x);writes+=x.meta.rows_written;}
 c.reserved+=reserveCost(writes);c.batches++;
 assert.ok(c.reserved<=5000,'Local projection generation reservation exceeds 5000');
 return r;
}
async function stamp(db,c,scope){
 const r=await select(db,c,'SELECT puuid,revision FROM coach_report_revisions WHERE puuid=?',[scope.owner]);
 return JSON.stringify([r[0]?.revision??0]);
}
async function allSource(db,c,scope){
 const rows=[];let cursor=null;
 for(;;){
  const part=await select(db,c,sourceSql(cursor),[scope.owner,...(cursor??[]),16]);
  for(const row of part){assert.equal(bytes(rowShape(row))<=MAX_BYTES,true,'Oversize source input');rows.push(rowShape(row));}
  if(part.length<16)break;
  const last=part.at(-1);cursor=[last.ended_at,last.match_id];
 }
 assert.equal(rows.length,scope.size,'Unexpected owner membership count');
 assert.equal(new Set(rows.map(r=>r.match_id)).size,rows.length);
 return rows;
}
async function headerReady(db,c,scope,generation,manifest,revision,archiveDigest){
 const r=await select(db,c,'SELECT state,source_manifest,source_revision,archive_digest,algorithm_version,expected_count,input_digest FROM '+header+' WHERE scope_key=? AND generation=?',[scope.key,generation]);
 assert.equal(r.length,1);
 const h=r[0];assert.ok(h.state==='ready'&&h.source_manifest===manifest&&h.source_revision===revision&&h.archive_digest===archiveDigest&&h.algorithm_version==='raw-v1'&&h.expected_count===scope.size,'Stale or incomplete generation');
 return h;
}
async function scan(db,c,scope,generation,limit,batchSize,{manifest,revision,archiveDigest,checkEveryPage=true,pageSizes=null}){
 assert.ok(Number.isSafeInteger(batchSize)&&batchSize>=1&&batchSize<=18&&Number.isSafeInteger(limit)&&limit>=1&&limit<=scope.size);
 let cursor=null,rows=[],pages=0,maxPageBytes=0,maxRowBytes=0,oversizePages=0;
 const start=await headerReady(db,c,scope,generation,manifest,revision,archiveDigest);
 while(rows.length<limit){
  if(checkEveryPage){assert.equal(await stamp(db,c,scope),revision,'Source revision changed');await headerReady(db,c,scope,generation,manifest,revision,archiveDigest);}
  const take=pageSizes?pageSizes[pages]:Math.min(batchSize,limit-rows.length);
  assert.ok(Number.isSafeInteger(take)&&take>=1&&take<=batchSize&&take<=limit-rows.length);
  const page=await select(db,c,pageSql(cursor),[scope.key,generation,...(cursor??[]),take]);
  assert.equal(page.length,take,'Projection page boundary mismatch');
  assert.ok(page.length>0&&page.length<=batchSize,'Incomplete input page');
  const shaped=page.map(row=>{const v=rowShape(row);assert.equal(digest(v),row.input_digest,'Input digest mismatch');maxRowBytes=Math.max(maxRowBytes,bytes(v));return v;});
  const n=bytes(shaped);maxPageBytes=Math.max(maxPageBytes,n);if(n>MAX_BYTES)oversizePages++;
  rows.push(...shaped);const last=page.at(-1);cursor=[last.ended_at,last.match_id];pages++;
 }
 assert.equal(await stamp(db,c,scope),revision,'Source revision changed before finish');
 await headerReady(db,c,scope,generation,manifest,revision,archiveDigest);
 if(limit===scope.size)assert.equal(digest(rows),start.input_digest,'Full input generation mismatch');
 return {rows,pages,maxPageBytes,maxRowBytes,oversizePages};
}
async function baseSnapshot(db,c){
 // Separately report full source attestation cost; no hidden remote exemption.
 const r=await snapshot((sql,args)=>select(db,c,sql,args),db);
 return r;
}
function oldDb(db){return {prepare(sql){return db.prepare(sql.replaceAll('valorant_match_rosters','bench_full_rosters').replaceAll('valorant_match_round_events','bench_full_rounds'));}};}
async function oracleAdapter(rows,owner){
 let expected;
 await readCoachIndexedRows({prepare(sql){return {bind(...params){expected={sql,params};return {all:async()=>({results:[]})};}};}},[owner]);
 let calls=0;
 return {db:{prepare(sql){assert.equal(sql,expected.sql,'Unexpected report SQL');return {bind(...params){assert.deepEqual(params,expected.params);return {all:async()=>{calls++;return {results:structuredClone(rows)};}};}};}},calls:()=>calls};
}
export async function runLocalInputProjection({runtime,workerName,manifest,oracleRoot,output,remoteWrites}){
 assert.equal(remoteWrites,0);assert.equal(manifest,'e1eb46c97ae9de05faa943c56de283c3ee548b43962f7685dc60d58a9c4df4e0');
 assert.equal(process.env.COACH_PROJECTION_LOCAL_ONLY,'1');assert.ok(!process.env.COACH_DEPLOYED_REHEARSAL);
 const rawDb=await runtime.getD1Database('PRIMARY',workerName),rawArchive=await runtime.getD1Database('ARCHIVE',workerName);
 const meter={phase:'baseline',byPhase:{}};
 const db=measureD1(rawDb,meter),archive=measureD1(rawArchive,meter);
 const build=counter(),attest=counter(),parity=counter();
 const original=await baseSnapshot(db,attest),originalArchive=await baseSnapshot(archive,attest);
 const originalSchema=await select(db,attest,SCHEMA_SQL),archiveSchema=await select(archive,attest,SCHEMA_SQL);
 meter.phase='singlePassAttest';
 const onePrimary=await scanSnapshotOnce(db),oneArchive=await scanSnapshotOnce(archive);
 assert.deepEqual(onePrimary,original);assert.deepEqual(oneArchive,originalArchive);
 meter.phase='generation';
 const generation=digest([manifest,'raw-v1',original,originalArchive]),archiveDigest=digest(originalArchive);
 await batch(db,build,ddl.map(q=>db.prepare(q)));
 const tests=[];
 const old=await import(pathToFileURL(resolve(oracleRoot,'services/valorant-results/src/coach-member-report.ts')).href);
 const oldProject=await import(pathToFileURL(resolve(oracleRoot,'services/valorant-results/src/coach-self-report.ts')).href);
 for(const scope of scopes){
  meter.phase='generation';
  const revision=await stamp(db,build,scope);
  const source=await allSource(db,build,scope);
  const inputDigest=digest(source);
  await batch(db,build,[db.prepare('INSERT INTO '+header+' VALUES (?,?,?,?,?,?,?,?,?)').bind(scope.key,generation,'staging',manifest,revision,archiveDigest,'raw-v1',source.length,inputDigest)]);
  for(let i=0;i<source.length;i+=16){
   const part=source.slice(i,i+16);
   await batch(db,build,part.map(row=>db.prepare('INSERT INTO '+table+'(scope_key,generation,'+cols+',input_digest) VALUES ('+Array(fields.length+3).fill('?').join(',')+')').bind(scope.key,generation,...fields.map(k=>row[k]),digest(row))));
  }
  assert.equal(await stamp(db,build,scope),revision);
  // Verify staging contents independently before making them readable.
  const stored=await select(db,build,'SELECT '+cols+',input_digest FROM '+table+' WHERE scope_key=? AND generation=? ORDER BY ended_at DESC,match_id DESC',[scope.key,generation]);
  assert.equal(stored.length,source.length);assert.equal(digest(stored.map(rowShape)),inputDigest);
  assert.ok(stored.every(row=>digest(rowShape(row))===row.input_digest));
  const publish=await batch(db,build,[db.prepare('UPDATE '+header+' SET state=? WHERE scope_key=? AND generation=? AND state=? AND source_revision=? AND input_digest=?').bind('ready',scope.key,generation,'staging',revision,inputDigest)]);
  assert.equal(publish[0].meta.changes,1);
  meter.phase='fixedScan';
  const plan=await select(db,parity,'EXPLAIN QUERY PLAN '+pageSql(true),[scope.key,generation,source[0].ended_at,source[0].match_id,14]);
  const candidates=[];
  for(const n of [8,10,12,14,16,18]){
   const c=counter(),res=await scan(db,c,scope,generation,250,n,{manifest,revision,archiveDigest});
   assert.equal(digest(res.rows),digest(source.slice(0,250)));
   const {rows,...metrics}=res;
   candidates.push({batch:n,...metrics,reads:c.reads,queries:c.queries,writes:c.writes,readTarget:c.reads<=330,readHard:c.reads<=419,plannedInvocations:1+res.pages+6+2,byteTarget:res.oversizePages===0});
   parity.reads+=c.reads;parity.queries+=c.queries;
  }
  meter.phase='variableScan';
  const window=source.slice(0,250);
  const sizes=window.map(row=>bytes(row));
  const wireSizes=window.map(row=>bytes({...row,input_digest:digest(row)}));
  const rawSizes=window.map(row=>fields.reduce((n,k)=>n+Buffer.byteLength(typeof row[k]==='string'?row[k]:JSON.stringify(row[k]),'utf8'),0));
  const shapedPlan=planOrderedPages(sizes,MAX_BYTES,18),wirePlan=planOrderedPages(wireSizes,MAX_BYTES,18);
  const c=counter(),variable=await scan(db,c,scope,generation,250,18,{manifest,revision,archiveDigest,pageSizes:wirePlan.sizes});
  assert.equal(digest(variable.rows),digest(window));
  assert.equal(variable.oversizePages,0);
  assert.equal(variable.pages,wirePlan.sizes.length);
  const {rows:variableRows,...variableMetrics}=variable;
  const variableResult={...variableMetrics,read:c.reads,queries:c.queries,write:c.writes,plan:wirePlan.sizes,wireMaxBytes:wirePlan.maxPageBytes,wireTotalBytes:wirePlan.totalRowBytes,shapedTotalBytes:shapedPlan.totalRowBytes,rawFieldBytes:rawSizes.reduce((a,b)=>a+b,0),shapedMinimumPages:shapedPlan.sizes.length,wireMinimumPages:wirePlan.sizes.length,shapedLowerBound:Math.ceil(shapedPlan.totalRowBytes/MAX_BYTES),wireLowerBound:Math.ceil(wirePlan.totalRowBytes/MAX_BYTES),rawFieldLowerBound:Math.ceil(rawSizes.reduce((a,b)=>a+b,0)/MAX_BYTES),plannedInvocations:1+variable.pages+6+2,plannedInvocationsNoRetry:1+variable.pages+6,readTarget:c.reads<=330,readHard:c.reads<=419,readScope:'projection scan including per-page revision/header; excludes auth/rollup/finish/retries'};
  meter.phase='oracle';
  const expected=(await readCoachIndexedRows(oldDb(db),[scope.owner])).results;
  assert.equal(digest(expected),digest(source.slice(0,250)));
  const coverage={people:[],enabled:true},accounts=[{riotId:'Dolly#SDGs',puuid:scope.owner}];
  const reference=await old.readCoachMemberReport(oldDb(db),'VDK',coverage,accounts,archive,true,true);
  const adapt=await oracleAdapter(variableRows,scope.owner);
  const current=await readCoachMemberReport(adapt.db,'VDK',coverage,accounts,archive,true,true);
  assert.equal(adapt.calls(),1);assert.equal(reference.archivedMatches,250);
  const fullDigest=digest(reference),projectedDigest=digest(oldProject.projectCoachSelfReport(reference));
  assert.equal(digest(current),fullDigest);assert.equal(digest(projectCoachSelfReport(current)),projectedDigest);
  tests.push({size:scope.size,sourceRows:source.length,inputDigest,fullDigest,projectedDigest,plan:plan.map(x=>x.detail),candidates,variable:variableResult});
 }
 // Candidate delta verification: schema exactness + immutable input full reread.
 // This is deliberately NOT a replacement for a full data attestation; it
 // cannot detect independent changes to pre-existing tables outside inputs.
 meter.phase='deltaCandidate';
 const finalSchema=await select(db,parity,SCHEMA_SQL),finalArchiveSchema=await select(archive,parity,SCHEMA_SQL);
 const namesAllowed=new Set([table,header]);
 assert.deepEqual(finalSchema.filter(x=>!namesAllowed.has(x.name)),originalSchema);
 assert.deepEqual(finalArchiveSchema,archiveSchema);
 const created=finalSchema.filter(x=>namesAllowed.has(x.name));
 assert.equal(created.length,2);assert.ok(created.every(x=>x.type==='table'));
 for(const scope of scopes){
  const source=await allSource(db,parity,scope),revision=await stamp(db,parity,scope);
  const h=await headerReady(db,parity,scope,generation,manifest,revision,archiveDigest);
  assert.equal(digest(source),h.input_digest);
  const stored=await select(db,parity,'SELECT '+cols+',input_digest FROM '+table+' WHERE scope_key=? AND generation=? ORDER BY ended_at DESC,match_id DESC',[scope.key,generation]);
  assert.equal(stored.length,scope.size);assert.equal(digest(stored.map(rowShape)),h.input_digest);
  assert.ok(stored.every(row=>digest(rowShape(row))===row.input_digest));
 }
 meter.phase='finalFullAttest';
 const after=await baseSnapshot(db,attest),afterArchive=await baseSnapshot(archive,attest);
 const names=new Set([table,header]);
 assert.equal(after.tables.length,original.tables.length+2);
 assert.deepEqual(after.tables.filter(t=>!names.has(t.name)),original.tables);
 assert.deepEqual(afterArchive,originalArchive);
 const meteredTotal=Object.values(meter.byPhase).reduce((n,x)=>n+x.reads,0),candidateCost=['generation','variableScan','oracle','deltaCandidate'].reduce((n,k)=>n+(meter.byPhase[k]?.reads??0),0);
 const result={meteredTotal,phaseMetadata:meter.byPhase,candidateCost,fullOriginalRows:original.tables.reduce((n,t)=>n+t.count,0)+originalArchive.tables.reduce((n,t)=>n+t.count,0),deltaCandidateFullIntegrity:false,scope:'ephemeral Miniflare D1; no deployed Worker CPU or remote write evidence',manifest,generation,archiveDigest,build,parity,attest,buildReadGate:build.reads<=20000,buildReservationGate:build.reserved<=5000,allMeasuredReadGate:build.reads+parity.reads+attest.reads<=20000,tests,oldTablesUnchanged:true,sourceWrites:remoteWrites,cloudMutations:0};
 const {writeFileSync}=await import('node:fs');
 writeFileSync(output,JSON.stringify(result,null,2)+'\n',{mode:0o600});
 console.log('COACH_INPUT_PROJECTION_LOCAL '+JSON.stringify(result));
 return result;
}
