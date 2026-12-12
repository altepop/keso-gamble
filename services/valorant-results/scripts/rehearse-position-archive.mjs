import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createServer} from 'node:http';
import {Miniflare} from 'miniflare';
import {build} from 'esbuild';
import {readFileSync,readdirSync,writeFileSync} from 'node:fs';
import {attachArchivedPositions,attachArchivedProjections} from '../src/coach-position-archive-read.ts';
import {COACH_COMPETITIVE_MAP_POOL_V26_ACT6} from '../src/coach-competitive-map-pool.ts';
import {buildPositionRollup,positionOwnerKey,POSITION_ROLLUP_SCHEMA,POSITION_ROLLUP_VERSION,positionRollupSql} from '../src/coach-position-rollup.ts';
import {buildPositionSummary,POSITION_SUMMARY_SCHEMA,POSITION_SUMMARY_VERSION,positionSummaryWrite} from '../src/coach-position-summary.ts';
import {readCoachMemberReport,prepareOwnedCoachReportSections} from '../src/coach-member-report.ts';
import {COACH_REPORT_SCHEMA,REBUILD_COACH_CANDIDATES_SQL,REBUILD_COACH_FACTS_SQL} from '../src/coach-report-storage.ts';
import {COACH_MEMBER_ACCOUNTS} from '../src/coach-member-archive.ts';
import {activePositionArchive} from '../src/coach-position-archive-write.ts';
import {validateArchiveRow,migrationManifest} from './prepare-position-archive-migration.mjs';
import {ARCHIVE_EVIDENCE_SCHEMA,POSITION_INDEX_SCHEMA} from '../src/coach-position-projection.ts';

const READ_PAGE='SELECT id,body,digest,at,coordinates,bytes FROM archived_positions WHERE id>? ORDER BY id LIMIT 8';
const EXPECTED_RECOVERY='e1eb46c97ae9de05faa943c56de283c3ee548b43962f7685dc60d58a9c4df4e0';
const BASELINE_MANIFEST='SELECT digest,rows,bytes FROM archive_manifest WHERE digest=?';
const env=process.env;
const deployed=Boolean(env.COACH_DEPLOYED_REHEARSAL);
const fixtureJournal=deployed?{PRIMARY:[],ARCHIVE:[]}:null;
if(deployed){const {validateOperator}=await import('./coach-deployed-rehearsal.mjs');validateOperator(env);}
assert.match(env.CLOUDFLARE_ACCOUNT_ID??'',/^[a-f0-9]{32}$/i);
assert.ok(env.CLOUDFLARE_API_TOKEN);
let stage='cloud-read';
const start=performance.now();
let remoteRows=0,remoteWrites=0,remoteQueries=0;
const path='/d1/database';
const apiBase='https://api.cloudflare.com/client/v4/accounts/'+env.CLOUDFLARE_ACCOUNT_ID;
async function cloud(resource,body){
 let response;
 for(let attempt=0;attempt<3;attempt++){
  try{
   response=await fetch(apiBase+resource,{
    method:body?'POST':'GET',
    headers:{Authorization:'Bearer '+env.CLOUDFLARE_API_TOKEN,'Content-Type':'application/json'},
    body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(25000)
   });
   break;
  }catch(error){if(error?.name!=='TimeoutError'||attempt===2)throw error;}
 }
 if(!response.ok)throw Error('Cloudflare read HTTP '+response.status);
 const data=await response.json();
 if(!data.success)throw Error('Cloudflare read failed');
 return data.result;
}
function hash(value){return createHash('sha256').update(value).digest('hex');}
function tracked(db,stats){
 return {prepare(sql){
  if(!/^SELECT\b/.test(sql))throw Error('Only SELECT may be profiled');
  return {bind(...args){
   const query=db.prepare(sql).bind(...args);
   return {
    async all(){const r=await query.all();stats.rows+=r.meta.rows_read;stats.queries++;return r;},
    async first(){const r=await query.all();stats.rows+=r.meta.rows_read;stats.queries++;return r.results[0]??null;}
   };
  }};
 }};
}
function median(values){return values.sort((a,b)=>a-b)[Math.floor(values.length/2)];}
function ms(cpu){return (cpu.user+cpu.system)/1000;}
const workerName='coach-archive-rehearsal';
assert.ok(env.COACH_MAIN_SOURCE);
const main=JSON.stringify(env.COACH_MAIN_SOURCE+'/services/valorant-results/src/coach-member-report.ts');
const phaseSamples=new Map();
let nextProbe=0;
const checkpointServer=createServer((request,response)=>{
 const [,id,phase]=new URL(request.url,'http://localhost').pathname.split('/');
 const sample=phaseSamples.get(id);
 if(!sample||!['authD1Start','authD1End','authenticated','read','calculated','formatted','responded'].includes(phase)||Object.hasOwn(sample.marks,phase)){
  response.writeHead(400).end();return;
 }
 sample.marks[phase]=cpu(sample.pid);
 response.writeHead(204).end();
});
await new Promise((resolve,reject)=>checkpointServer.once('error',reject).listen(0,'127.0.0.1',resolve));
checkpointServer.unref();
const checkpoints='http://127.0.0.1:'+checkpointServer.address().port;
assert.ok(env.COACH_POSITION_LEGACY_SOURCE);
const legacy=JSON.stringify(env.COACH_POSITION_LEGACY_SOURCE+'/services/valorant-results/src/coach-position-rollup.ts');
const checkpointNames=['authD1Start','authD1End','authenticated','read','calculated','formatted','responded'];
const sourceEntry=`
import {readPositionRollup,readPositionRollupBody,readPositionPage,parsePositionCursor} from './src/coach-position-rollup.ts';
import {readPositionPage as legacyPage} from ${legacy};
import {readCoachMemberReport} from './src/coach-member-report.ts';
import {readCoachMemberReport as mainReport} from ${main};
import {coachReportSectionBody,readCoachIndexedRows,readCoachReportSnapshotSection} from './src/coach-report-storage.ts';
import {projectCoachSelfReport} from './src/coach-self-report.ts';
import {readCoachSession} from './src/coach-identity.ts';
const replay=new Map(),outputs=new Map();
export default {async fetch(request,env){
 const url=new URL(request.url),count=Number(url.searchParams.get('count')),mode=url.searchParams.get('mode');
 if(![250,520].includes(count))return new Response('invalid',{status:400});
 const id='cpu-owner-'+count;
 const stats={queries:0,rowsRead:0};
 const probe=request.headers.get('X-Bench-Probe');
 const mark=async phase=>{
  if(!probe)return;
  const res=await fetch(${JSON.stringify(checkpoints)}+'/'+probe+'/'+phase,{method:'POST'});
  if(!res.ok)throw Error('Invalid CPU checkpoint');
 };
 const wrap=(db,replace=false,auth=false)=>({prepare(sql){
  const adjusted=replace?sql.replaceAll('valorant_match_rosters','bench_full_rosters').replaceAll('valorant_match_round_events','bench_full_rounds'):
   sql;
  return {bind(...params){const stmt=db.prepare(adjusted).bind(...params);return {
   async all(){
    if(auth&&probe)await mark('authD1Start');
    const r=await stmt.all();
    if(auth&&probe)await mark('authD1End');
    stats.queries++;stats.rowsRead+=r.meta.rows_read;return r;
   },
   async first(){const r=await this.all();return r.results[0]??null;}
  };}};
 }});
 const replaceMode=mode==='report-main';
 const indexed=wrap(env.PRIMARY,true);
 if(mode==='rollup'||mode==='legacy-rollup'||mode==='page'||mode==='page-pair'||mode==='legacy-page'||mode==='auth'||mode==='legacy-round-detail'||mode.startsWith('section-')){
  const token=/^Bearer ([a-f0-9]{48})$/.exec(request.headers.get('Authorization')??'')?.[1];
  if(!token)return new Response('identity failed',{status:401});
  const identityDb=wrap(env.PRIMARY),mapping={guildId:'fixture-guild-'+count,accounts:[{riotId:'Dolly#SDGs',discordUserId:'000000000000000001'}]};
  const joined=mode==='section-rounds'?'rounds':mode==='section-round-detail'?'round-detail':null;
  const session=await readCoachSession(wrap(env.PRIMARY,false,true),mapping,token,Date.now(),joined?{person:'VDK',kind:joined}:undefined);
  if(session.kind!=='verified'||session.identity.status!=='linked'||session.optionalMode)return new Response('identity failed',{status:403});
  const ids=session.identity.accounts.map(x=>x.puuid);
  if(probe)await mark('authenticated');
  const section=mode.startsWith('section-')?mode.slice(8):mode==='legacy-round-detail'?'round-detail':null;
  let body=null,snapshot=null;
  if(mode==='rollup')body=await readPositionRollupBody(wrap(env.ARCHIVE),ids);
  else if(mode==='legacy-rollup'){
   const {rowsRead,queries,...data}=await readPositionRollup(wrap(env.ARCHIVE),ids);
   return Response.json(data);
  }else if(mode==='page'||mode==='page-pair'){
   const r=await readPositionPage(wrap(env.ARCHIVE),ids,parsePositionCursor(url.searchParams.get('cursor')),mode==='page-pair'?undefined:5);
   body=r.body;
  }else if(mode==='legacy-page'){
   const r=await legacyPage(wrap(env.ARCHIVE),ids,parsePositionCursor(url.searchParams.get('cursor')));
   return Response.json({items:r.items,nextCursor:r.nextCursor});
  }else if(mode==='auth')body='{"ok":true}';
  else if(mode==='section-round-detail')body=session.savedRoundDetail?.body??null;
  else if(section)snapshot=joined?session.savedRounds:await readCoachReportSnapshotSection(identityDb,ids,section);
  if(probe)await mark('read');
  if(probe)await mark('calculated');
  if(snapshot)body=coachReportSectionBody(section,snapshot);
  if(body===null)return new Response('snapshot missing',{status:404});
  if(probe)await mark('formatted');
  const result=new Response(body,{headers:{'Content-Type':'application/json',
   'X-Bench-Rows':String(stats.rowsRead),'X-Bench-Queries':String(stats.queries)}});
  if(probe)await mark('responded');
  return result;
 }
 if(mode==='candidate'){
  const r=await readCoachIndexedRows(indexed,[id]);return Response.json({count:r.results.length,...stats});
 }
 const accounts=[{riotId:'Dolly#SDGs',puuid:id}],coverage={people:[],enabled:true};
 if(mode==='prime'){
  replay.set(count,await readCoachIndexedRows(indexed,[id]));
  outputs.set(count,await readCoachMemberReport(indexed,'VDK',coverage,accounts,undefined,false,true));
  return Response.json({count});
 }
 if(mode==='analysis'){
  const replayDb={prepare(){return {bind(){return {all:async()=>structuredClone(replay.get(count))};}}}};
  const r=await readCoachMemberReport(replayDb,'VDK',coverage,accounts,undefined,false,true);
  return Response.json({count:r.archivedMatches,...stats});
 }
 if(mode==='json'){
  const text=JSON.stringify(projectCoachSelfReport(outputs.get(count)));
  return Response.json({count:250,...stats,bytes:text.length});
 }
 if(mode.startsWith('report')){
  const full=replaceMode?await mainReport(indexed,'VDK',coverage,accounts)
   :await readCoachMemberReport(indexed,'VDK',coverage,accounts,
    mode==='report-base'?undefined:wrap(env.ARCHIVE),mode!=='report-base',true);
  return Response.json({count:full.archivedMatches,...stats,bytes:JSON.stringify(projectCoachSelfReport(full)).length});
 }
 return new Response('invalid',{status:400});
}};`;
const bundle=await build({stdin:{contents:sourceEntry,resolveDir:process.cwd(),loader:'ts'},bundle:true,write:false,format:'esm',platform:'browser'});
function createRuntime(){
 return new Miniflare({workers:[{config:{
  name:workerName,compatibilityDate:'2026-10-24',
  env:{PRIMARY:{type:'d1'},ARCHIVE:{type:'d1'}},
  manifest:{mainModule:'worker.mjs',modules:{'worker.mjs':{type:'esm',contents:bundle.outputFiles[0].text}}}
 }}]});
}
function workerdPids(){
 return readdirSync('/proc').filter(pid=>/^\d+$/.test(pid)).filter(pid=>{
  try{
   const info=readFileSync('/proc/'+pid+'/stat','utf8');
   return Number(info.slice(info.lastIndexOf(')')+2).split(' ')[1])===process.pid&&info.includes('(workerd)');
  }catch{return false;}
 });
}
function cpu(pid){
 const tasks='/proc/'+pid+'/task';
 return readdirSync(tasks).reduce((sum,id)=>{
  try{return sum+Number(readFileSync(tasks+'/'+id+'/schedstat','utf8').split(' ')[0]);}
  catch{return sum;}
 },0)/1e6;
}
// Replay only local fixture writes into both databases. Remote SQL stays
// restricted to the existing allowlisted reads; both Workerd copies are ephemeral.
function mirrorFixture(original,copy,journal=null){
 function compare(left,right){
  assert.equal(left.success,right.success);
  assert.equal(left.meta?.changes,right.meta?.changes);
  return left;
 }
 function prepared(left,right,sql,params=[]){
  return {left,right,sql,params,bind:(...next)=>prepared(left.bind(...next),right.bind(...next),sql,next),
   all:()=>left.all(),first:(...args)=>left.first(...args),
   async run(){const result=compare(...await Promise.all([left.run(),right.run()]));if(journal)journal.push([{sql,params}]);return result;}};
 }
 return {
  prepare:sql=>prepared(original.prepare(sql),copy.prepare(sql),sql),
  async exec(sql){const result=compare(...await Promise.all([original.exec(sql),copy.exec(sql)]));if(journal)journal.push([{sql,params:[]}]);return result;},
  async batch(statements){
   const [left,right]=await Promise.all([original.batch(statements.map(q=>q.left)),copy.batch(statements.map(q=>q.right))]);
   assert.equal(left.length,right.length);
   const results=left.map((r,i)=>compare(r,right[i]));if(journal)journal.push(statements.map(q=>({sql:q.sql,params:q.params})));return results;
  }
 };
}
const runtime=createRuntime();
let lightRuntime;

try{
 const inventory=await cloud(path+'?per_page=100');
 const archives=inventory.filter(d=>d.name==='keso-coach-position-archive');
 assert.equal(archives.length,1);
 const {uuid,file_size:archiveBytes}=archives[0];
 assert.match(uuid,/^[a-f0-9-]{36}$/i);
 const live=await cloud('/workers/scripts/valorant-results/settings');
 const primary=live.bindings.find(b=>b.name==='DB'&&b.type==='d1');
 assert.ok(primary?.id&&primary.id!==uuid);
 const liveArchive=live.bindings.find(b=>b.name==='COACH_POSITION_ARCHIVE');
 assert.ok(!liveArchive||liveArchive.type==='d1'&&liveArchive.id===uuid);
 const flagNames=['COACH_POSITION_CAPTURE_ENABLED','COACH_POSITION_ARCHIVE_READY'];
 const flags=Object.fromEntries(flagNames.map(name=>[name,live.bindings.some(b=>b.name===name&&(b.type!=='plain_text'||b.text==='true'))]));
 assert.ok(!Object.values(flags).some(Boolean));
 let passing=0;
 for(const capture of [false,true])for(const ready of [false,true])for(const binding of [false,true]){
  assert.equal(Boolean(activePositionArchive({COACH_POSITION_CAPTURE_ENABLED:String(capture),
   COACH_POSITION_ARCHIVE_READY:String(ready),COACH_POSITION_ARCHIVE:binding?{}:undefined})),capture&&ready&&binding);
  passing++;
 }
 const primaryInfo=await cloud(path+'/'+primary.id);
 async function selectArchive(sql,params){
  if(![READ_PAGE,BASELINE_MANIFEST].includes(sql))throw Error('Unexpected remote SQL');
  const results=await cloud(path+'/'+uuid+'/query',{sql,params});
  if(results.length!==1||!results[0].success||!Array.isArray(results[0].results))throw Error('Archive SELECT failed');
  const r=results[0];
  assert.ok(Number.isSafeInteger(r.meta.rows_read));
  assert.equal(r.meta.rows_written,0);
  remoteRows+=r.meta.rows_read;remoteWrites+=r.meta.rows_written;remoteQueries++;
  return r.results;
 }
 const [manifest]=await selectArchive(BASELINE_MANIFEST,[EXPECTED_RECOVERY]);
 assert.equal(manifest?.digest,EXPECTED_RECOVERY);
 assert.equal(manifest?.rows,520);
 const firstArchive=await runtime.getD1Database('ARCHIVE',workerName),firstPrimary=await runtime.getD1Database('PRIMARY',workerName);
 const [coLocatedPid,...unexpected]=workerdPids();
 assert.ok(coLocatedPid&&unexpected.length===0,'Expected exactly one initial Workerd process');
 lightRuntime=createRuntime();
 const lightArchive=await lightRuntime.getD1Database('ARCHIVE',workerName),lightPrimary=await lightRuntime.getD1Database('PRIMARY',workerName);
 const additional=workerdPids().filter(pid=>pid!==coLocatedPid);
 assert.equal(additional.length,1,'Expected exactly one separate lightweight Workerd process');
 const [lightPid]=additional;
 const a=mirrorFixture(firstArchive,lightArchive,fixtureJournal?.ARCHIVE),p=mirrorFixture(firstPrimary,lightPrimary,fixtureJournal?.PRIMARY);
 await a.exec('CREATE TABLE archived_positions (id TEXT PRIMARY KEY, body TEXT NOT NULL, digest TEXT NOT NULL, at INTEGER NOT NULL, coordinates INTEGER NOT NULL, bytes INTEGER NOT NULL)');
 const rows=[];let cursor='',rawBytes=0,packedBytes=0;
 for(let page=0;page<66;page++){
  const part=await selectArchive(READ_PAGE,[cursor]);
  if(!part.length)break;
  cursor=part.at(-1).id;
  await a.batch(part.map(r=>a.prepare('INSERT INTO archived_positions VALUES (?,?,?,?,?,?)').bind(r.id,r.body,r.digest,r.at,r.coordinates,r.bytes)));
  for(const r of part){rows.push(r);rawBytes+=r.bytes;packedBytes+=Buffer.byteLength(r.body);}
 }
 assert.equal(rows.length,manifest.rows);assert.equal(rawBytes,manifest.bytes);
 assert.ok(hash(JSON.stringify(rows.map(r=>[r.id,r.digest,r.at,r.coordinates])))===EXPECTED_RECOVERY);
 console.log('ARCHIVE_READ_ONLY '+JSON.stringify({rows:rows.length,rawBytes,packedBytes,remoteQueries,remoteRows,remoteWrites,
  primaryBytes:primaryInfo.file_size,archiveBytes,bindingPresent:Boolean(liveArchive),flagCombinations:passing,capture:false,ready:false}));
 stage='projection-and-index';
 const projectStart=process.cpuUsage();
 const projected=rows.map(validateArchiveRow);
 const validationCpuMs=ms(process.cpuUsage(projectStart));
 const digest=migrationManifest(projected);
 await a.exec(ARCHIVE_EVIDENCE_SCHEMA);await p.exec(POSITION_INDEX_SCHEMA);
 let localWrites=0,projectionBytes=0;
 for(let i=0;i<projected.length;i+=8){
  const part=projected.slice(i,i+8);
  for(const r of part)projectionBytes+=Buffer.byteLength(r.projection);
  const ar=await a.batch(part.map(r=>a.prepare('INSERT INTO archived_position_evidence VALUES (?,?,?)').bind(r.id,r.digest,r.projection)));
  const pr=await p.batch(part.map(r=>p.prepare('INSERT INTO coach_position_index VALUES (?,?,?,?)').bind(r.id,r.at,r.coordinates,r.digest)));
  for(const r of [...ar,...pr])localWrites+=r.meta.rows_written;
  const ids=part.map(r=>r.id);
  const check=await p.prepare('SELECT match_id,recorded_at,has_coordinates,digest FROM coach_position_index WHERE match_id IN ('+ids.map(()=>'?').join(',')+') ORDER BY match_id').bind(...ids).all();
  assert.equal(check.results.length,part.length);
  for(let j=0;j<part.length;j++)assert.ok(check.results[j].match_id===part[j].id&&check.results[j].digest===part[j].digest&&check.results[j].recorded_at===part[j].at&&check.results[j].has_coordinates===part[j].coordinates);
 }
 assert.equal((await p.prepare('SELECT COUNT(*) n FROM coach_position_index').first()).n,520);
 assert.ok(projectionBytes<=32*1024*1024);
 console.log('ARCHIVE_LOCAL_DRY_RUN '+JSON.stringify({projectionRows:520,indexRows:520,localWrites,projectionBytes,validationCpuMs,manifest:digest}));
 stage='full-reader-parity';
 const reproduced=new Map();
 const lookup=(source)=>source.map(r=>({match_id:r.id,positions_json:null}));
 const total={archive:{rows:0,queries:0},projection:{rows:0,queries:0}};
 for(let i=0;i<rows.length;i+=16){
  const raw=lookup(rows.slice(i,i+16)),compact=lookup(rows.slice(i,i+16));
  const result=await attachArchivedPositions(tracked(a,total.archive),raw);
  const projection=await attachArchivedProjections(tracked(a,total.projection),compact);
  assert.ok(!result.unavailable&&!projection.unavailable&&result.loaded===raw.length&&projection.loaded===compact.length);
  for(let j=0;j<raw.length;j++){
   assert.ok(hash(raw[j].positions_json)===rows[i+j].digest&&compact[j].positions_json===projected[i+j].projection);
   reproduced.set(raw[j].match_id,raw[j].positions_json);
  }
 }
 assert.equal(reproduced.size,520);
 console.log('ARCHIVE_RUNTIME_RESTORED '+JSON.stringify({rows:reproduced.size,...total}));
 stage='owner-report-and-cost';
 await p.exec('CREATE TABLE valorant_match_rosters(match_id TEXT PRIMARY KEY,ended_at INTEGER,recorded_at INTEGER,map TEXT,act_name TEXT,players_json TEXT,teams_json TEXT)');
 await p.exec('CREATE TABLE valorant_match_round_events(match_id TEXT PRIMARY KEY,rounds_json TEXT,kills_json TEXT,recorded_at INTEGER)');
 // Isolation fixture: build local accounts from the most frequent roster IDs,
 // without assigning or emitting anybody's real account details.
 const rosters=rows.map(r=>({id:r.id,snapshot:JSON.parse(reproduced.get(r.id))}));
 const counts=new Map();
 for(const {snapshot} of rosters)for(const item of snapshot.roster)counts.set(item.id,(counts.get(item.id)??0)+1);
 const selected=[...counts].sort((a,b)=>b[1]-a[1]).slice(0,6);
 for(let i=0;i<rosters.length;i+=8){
  const part=rosters.slice(i,i+8);
  await p.batch(part.flatMap(({id,snapshot},j)=>{
   const roster=JSON.stringify(snapshot.roster.map(x=>({puuid:x.id,team_id:x.team})));
   const kills=JSON.stringify(snapshot.frames.map(x=>({r:x.round,t:x.time,killer:x.killer===null?null:snapshot.roster[x.killer].id,victim:snapshot.roster[x.victim].id})));
   return [p.prepare('INSERT INTO valorant_match_rosters VALUES (?,?,?,?,?,?,?)').bind(id,1700000000000+i+j,0,'Ascent',null,roster,'[]'),
    p.prepare('INSERT INTO valorant_match_round_events VALUES (?,?,?,?)').bind(id,null,kills,0)];
  }));
 }
 stage='summary-generation';
 await a.prepare(POSITION_SUMMARY_SCHEMA).run();
 await p.exec('CREATE TABLE bench_position_sources(match_id TEXT PRIMARY KEY,players_json TEXT,kills_json TEXT,events_recorded_at INTEGER,map TEXT)');
 let summaries=0,summaryBytes=0,compatible=0;
 for(const ddl of POSITION_ROLLUP_SCHEMA)await a.prepare(ddl).run();
 await p.prepare('CREATE TABLE bench_full_rosters AS SELECT * FROM valorant_match_rosters WHERE 0').run();
 await p.prepare('CREATE TABLE bench_full_rounds AS SELECT * FROM valorant_match_round_events WHERE 0').run();
 await p.prepare('CREATE UNIQUE INDEX bench_roster_by_id ON bench_full_rosters(match_id)').run();
 await p.prepare('CREATE UNIQUE INDEX bench_rounds_by_id ON bench_full_rounds(match_id)').run();
 for(let i=0;i<rows.length;i+=8){
  const part=rows.slice(i,i+8);
  const stored=await p.prepare('SELECT r.match_id,r.players_json,e.kills_json,e.recorded_at AS events_recorded_at,r.map FROM valorant_match_rosters r JOIN valorant_match_round_events e ON e.match_id=r.match_id WHERE r.match_id IN ('+part.map(()=>'?').join(',')+')')
   .bind(...part.map(r=>r.id)).all();
  const sources=new Map(stored.results.map(r=>[r.match_id,r]));
  await a.batch(part.flatMap((r,j)=>{
   const source={...sources.get(r.id),ended_at:1700000000000+i+j};
   const summary=buildPositionSummary(reproduced.get(r.id),source);
   summaryBytes+=Buffer.byteLength(JSON.stringify(summary));if(summary.parity==='consistent')compatible++;
   for(const o of summary.owners)assert.ok(o[1]<=o[0]&&o[3]<=o[2]);
   const synthetic={...summary,roster:[...summary.roster]};
   synthetic.roster[0]='cpu-owner-520';
   if(i+j<250)synthetic.roster[1]='cpu-owner-250';
   const entries=JSON.parse(buildPositionRollup(summary,source));
   const cases=[...COACH_COMPETITIVE_MAP_POOL_V26_ACT6,'archived-map',null];
   const cpuEntries=JSON.parse(buildPositionRollup(synthetic,{...source,map:cases[(i+j)%cases.length]}))
    .filter(entry=>entry[0]===positionOwnerKey(['cpu-owner-520'])||entry[0]===positionOwnerKey(['cpu-owner-250']));
   return [positionSummaryWrite(a,r.id,r.digest,summary),
    a.prepare(positionRollupSql).bind(POSITION_ROLLUP_VERSION,JSON.stringify([...entries,...cpuEntries]),r.id,r.digest)];
  }));
  await p.batch(part.flatMap((r,j)=>{
   const source=sources.get(r.id), snapshot=JSON.parse(reproduced.get(r.id));
   const ids=snapshot.roster.map(x=>x.id);
   const synthetic=[...ids];synthetic[0]='cpu-owner-520';if(i+j<250)synthetic[1]='cpu-owner-250';
   const players=snapshot.roster.map((x,n)=>({puuid:synthetic[n],team_id:x.team,agent:'Sage',k:5,d:5,a:2,score:1600}));
   const events=JSON.parse(source.kills_json).map(k=>({...k,victim:synthetic[ids.indexOf(k.victim)],killer:k.killer===null?null:synthetic[ids.indexOf(k.killer)]}));
   const time=1700000000000+i+j;
   const count=Math.max(13,...events.map(k=>k.r+1));
   const teams=JSON.stringify([{id:'Blue',won:true,rounds:Math.min(13,count)},{id:'Red',won:false,rounds:Math.max(0,count-13)}]);
   const rounds=JSON.stringify(Array.from({length:count},(_,n)=>({r:n,winner:n<13?'Blue':'Red'})));
   return [p.prepare('INSERT INTO bench_full_rosters VALUES (?,?,?,?,?,?,?)').bind(r.id,time,time,source.map,null,JSON.stringify(players),teams),
    p.prepare('INSERT INTO bench_full_rounds VALUES (?,?,?,?)').bind(r.id,rounds,JSON.stringify(events),time)];
  }));
  summaries+=part.length;
 }
 assert.equal((await a.prepare('SELECT COUNT(*) AS n FROM archived_position_summaries WHERE version=?').bind(POSITION_SUMMARY_VERSION).first()).n,520);
 console.log('ARCHIVE_SUMMARY_REHEARSAL '+JSON.stringify({summaries,summaryBytes,compatible}));
 const reportAcct=COACH_MEMBER_ACCOUNTS.find(x=>x.person==='VDK');
 let ownerCases=0;
 for(const [puuid,n] of selected){
  const stats={rows:0,queries:0};
  const result=await readCoachMemberReport(tracked(p,stats),'VDK',{people:[],enabled:true},[{riotId:reportAcct.riotId,puuid}],tracked(a,stats),true);
  assert.equal(result.archivedMatches,Math.min(250,n));
  assert.ok(!result.coverage.positionEvidenceUnavailable);
  ownerCases++;
 }
 const denied={rows:0,queries:0};
 const other=await readCoachMemberReport(tracked(p,denied),'VDK',{people:[],enabled:true},[{riotId:reportAcct.riotId,puuid:'unmatched-rehearsal-owner'}],tracked(a,denied),true);
 assert.equal(other.archivedMatches,0);assert.equal(other.positionCoverage.sampleMatches,0);assert.equal(denied.queries,2);
 console.log('ARCHIVE_OWNER_AND_COST '+JSON.stringify({ownerCases,unmatchedOwnerQueries:denied.queries,durationMs:performance.now()-start}));
 stage='indexed-fixture';
 await p.prepare('CREATE TABLE valorant_match_positions(match_id TEXT PRIMARY KEY,positions_json TEXT)').run();
 for(const ddl of COACH_REPORT_SCHEMA)await p.prepare(ddl.replaceAll('valorant_match_rosters','bench_full_rosters').replaceAll('valorant_match_round_events','bench_full_rounds')).run();
 await p.prepare(REBUILD_COACH_CANDIDATES_SQL.replace('valorant_match_rosters','bench_full_rosters')).run();
 await p.prepare(REBUILD_COACH_FACTS_SQL.replace('valorant_match_round_events','bench_full_rounds')).run();
 for(const ddl of [
  'CREATE TABLE kp_sessions(hash TEXT PRIMARY KEY,guild TEXT,user TEXT,expires INTEGER)',
  'CREATE TABLE kp_settings(key TEXT PRIMARY KEY,value TEXT)',
  'CREATE TABLE coach_profiles(guild TEXT,subject_id TEXT,person_key TEXT,display_name TEXT,visibility TEXT,policy_version INTEGER,shared_fields_json TEXT,owner_user TEXT,PRIMARY KEY(guild,owner_user))',
  'CREATE TABLE coach_profile_accounts(guild TEXT,subject_id TEXT,puuid TEXT,account_key TEXT,PRIMARY KEY(guild,subject_id,puuid))',
  'CREATE TABLE kp_accounts(guild TEXT,user TEXT,puuid TEXT,riot TEXT,PRIMARY KEY(guild,user),UNIQUE(guild,puuid))'
 ])await p.prepare(ddl).run();
 for(const count of [250,520]){
  const guild='fixture-guild-'+count,user='000000000000000001',id='cpu-owner-'+count;
  await p.batch([
   p.prepare('INSERT INTO kp_sessions VALUES (?,?,?,-1)').bind(hash((count===250?'a':'b').repeat(48)),guild,user),
   p.prepare("INSERT INTO coach_profiles VALUES (?,?,'vdk','Fixture','private',1,'[]',?)").bind(guild,id,user),
   p.prepare("INSERT INTO coach_profile_accounts VALUES (?,?,?,'Dolly#SDGs')").bind(guild,id,id),
   p.prepare("INSERT INTO kp_accounts VALUES (?,?,?,'Dolly#SDGs')").bind(guild,user,id)
  ]);
  const db={prepare(sql){return p.prepare(sql.replaceAll('valorant_match_rosters','bench_full_rosters').replaceAll('valorant_match_round_events','bench_full_rounds'));}};
  assert.equal(await prepareOwnedCoachReportSections(db,'VDK',[{riotId:'Dolly#SDGs',puuid:id}],{people:[],enabled:true}),true);
  if(!deployed&&env.COACH_FIXED_ORACLE_ROOT){
   stage='fixed-oracle-staged-parity';
   const {pathToFileURL}=await import('node:url');
   const {resolve}=await import('node:path');
   const root=env.COACH_FIXED_ORACLE_ROOT;
   const old=await import(pathToFileURL(resolve(root,'services/valorant-results/src/coach-member-report.ts')).href);
   const oldProject=await import(pathToFileURL(resolve(root,'services/valorant-results/src/coach-self-report.ts')).href);
   const {projectCoachSelfReport}=await import('../src/coach-self-report.ts');
   const accounts=[{riotId:'Dolly#SDGs',puuid:id}],coverage={people:[],enabled:true};
   const reference=await old.readCoachMemberReport(db,'VDK',coverage,accounts,a,true,true);
   const current=await readCoachMemberReport(db,'VDK',coverage,accounts,a,true,true);
   assert.equal(reference.archivedMatches,250);assert.equal(reference.positionCoverage.sampleMatches,count);
   // Do not print private data on mismatch.
   const fullDigest=hash(JSON.stringify(reference)),projectedDigest=hash(JSON.stringify(oldProject.projectCoachSelfReport(reference)));
   assert.equal(hash(JSON.stringify(current)),fullDigest,'Current full-report digest mismatch');
   assert.equal(hash(JSON.stringify(projectCoachSelfReport(current))),projectedDigest,'Current projected-report digest mismatch');
   const tested=[];
   for(const n of [1,3,8]){
    const candidate=await readCoachMemberReport(db,'VDK',coverage,accounts,a,true,true,n);
    assert.equal(hash(JSON.stringify(candidate)),fullDigest,'Staged full-report digest mismatch');
    assert.equal(hash(JSON.stringify(projectCoachSelfReport(candidate))),projectedDigest,'Staged projected-report digest mismatch');
    tested.push(n);
   }
   console.log('COACH_FIXED_ORACLE_PARITY '+JSON.stringify({size:count,window:250,batches:tested,fullDigest,projectedDigest,sourceWrites:remoteWrites,cloudMutations:0}));
   stage='indexed-fixture';
  }
 }
 stage='workerd-cpu';
 const repetitions=Number(env.COACH_BENCH_REPETITION??1);
 assert.ok([1,2,3].includes(repetitions));
 const modes=['auth','section-overview','section-rounds','section-round-detail','section-details','rollup','page'];
 const trials=[];
 const cursors=new Map();
 async function call(target,size,mode,cursor=null,probe=null){
  assert.ok(target!==lightRuntime||modes.includes(mode),'Recalculation is prohibited in the dedicated read process');
  const url=new URL('http://cpu.local/');
  url.searchParams.set('count',String(size));url.searchParams.set('mode',mode);
  if(cursor)url.searchParams.set('cursor',cursor);
  const headers={Authorization:'Bearer '+(size===250?'a':'b').repeat(48)};
  if(probe)headers['X-Bench-Probe']=probe;
  const response=await target.dispatchFetch(url.toString(),{headers});
  if(!response.ok){console.log('ARCHIVE_BENCH_RESPONSE '+JSON.stringify({mode,size,status:response.status}));throw Error('Local Worker replay failed');}
  const body=await response.json();
  if(mode==='page'||mode==='page-pair')return {payload:body,cursor:body.nextCursor,queries:Number(response.headers.get('X-Bench-Queries')),
   rowsRead:Number(response.headers.get('X-Bench-Rows'))};
  if(mode==='legacy-page'||mode==='legacy-rollup'||mode==='legacy-round-detail')return body;
  if(mode==='rollup')assert.equal(body.positionCoverage.sampleMatches,size);
  if(mode==='auth'||mode==='rollup')return {payload:body,queries:Number(response.headers.get('X-Bench-Queries')),
   rowsRead:Number(response.headers.get('X-Bench-Rows'))};
  if(mode.startsWith('report'))assert.equal(body.count,250);
  if(!mode.startsWith('section-'))return body;
  assert.equal(body.section,mode.slice(8));
  assert.ok(typeof body.revision==='string'&&body.data&&typeof body.data==='object');
  if(mode==='section-overview')assert.ok(!('roundContribution' in body.data)&&!('matchFeedback' in body.data)&&!Array.isArray(body.data.performance?.timeline));
  if(mode==='section-rounds')assert.ok(body.data.roundContribution&&!('fullDiagnosis' in body.data)&&!('matchFeedback' in body.data));
  if(mode==='section-round-detail')assert.ok(body.data.fullDiagnosis&&!('roundContribution' in body.data));
  return {queries:Number(response.headers.get('X-Bench-Queries')),rowsRead:Number(response.headers.get('X-Bench-Rows')),
   payload:body.data,revision:body.revision};
 }
 const sizes=repetitions%2?[250,520]:[520,250];
 // The two processes have byte-identical response data, the same SQL
 // schema and inputs, and matching rows_read and query counts before timing.
 for(const size of sizes){
  for(const mode of modes){
   const left=await call(runtime,size,mode),right=await call(lightRuntime,size,mode);
   assert.ok(JSON.stringify(left)===JSON.stringify(right),'Fixture responses differ between processes');
   for(let warm=1;warm<6;warm++){await call(runtime,size,mode);await call(lightRuntime,size,mode);}
  }
  for(let warm=0;warm<6;warm++)await call(runtime,size,'report');
 }
 stage='page-equivalence';
 let matchingPages=0,matchingNewPayloads=0;
 for(const size of sizes){
  const rollup=await call(runtime,size,'rollup');
  assert.deepEqual(rollup.payload,await call(runtime,size,'legacy-rollup'));
  const detail=await call(runtime,size,'section-round-detail');
  const legacyDetail=await call(runtime,size,'legacy-round-detail');
  assert.deepEqual({section:'round-detail',revision:detail.revision,data:detail.payload},legacyDetail);
  assert.equal(detail.queries,1);
  assert.equal(rollup.queries,2);
  matchingNewPayloads+=2;
  let cursor=null,seen=0;
  do{
   const page=await call(runtime,size,'page-pair',cursor);
   assert.deepEqual(page.payload,await call(runtime,size,'legacy-page',cursor));
   const first=await call(runtime,size,'page',cursor);
   const second=first.cursor?await call(runtime,size,'page',first.cursor):null;
   assert.deepEqual({items:[...first.payload.items,...(second?.payload.items??[])],nextCursor:second?.cursor??null},page.payload);
   seen+=page.payload.items.length;
   cursor=page.cursor;
   matchingPages++;
  }while(cursor);
  assert.equal(seen,size);
 }
 if(env.COACH_SEED_PHASE){
  stage='isolated-seed-'+env.COACH_SEED_PHASE;
  assert.ok(deployed&&repetitions===1);
  const {runSeedStage}=await import('./coach-deployed-seed.mjs');
  await runSeedStage({journal:fixtureJournal,createRuntime,workerName,manifest:EXPECTED_RECOVERY,remoteWrites,phase:env.COACH_SEED_PHASE,call,finalRuntime:lightRuntime,sourceEntry});
 }else if(deployed){
  stage='explicit-isolated-deployment';
  const {runDeployed}=await import('./coach-deployed-rehearsal.mjs');
  await runDeployed({sourceEntry,journal:fixtureJournal,localCall:(size,mode,cursor)=>call(lightRuntime,size,mode,cursor),manifest:EXPECTED_RECOVERY,rep:repetitions,remoteWrites,finalRuntime:lightRuntime,workerName});
 }else{
 stage='page-cpu-trials';
 const suites=['light-only','separated'];
 async function measure(target,pid,size,mode,cursor,profile=false){
  const probe=profile?String(++nextProbe):null;
  const marks={};
  if(probe)phaseSamples.set(probe,{pid,marks});
  const before=cpu(pid),started=performance.now();
  try{
   const result=await call(target,size,mode,cursor,probe);
   const finished=performance.now(),end=cpu(pid),cpuMs=end-before;
   assert.ok(cpuMs>=0);
   if(!probe)return {result,started,finished,cpuMs};
   const boundaries=[before,...checkpointNames.map(name=>marks[name]),end];
   assert.ok(boundaries.every((value,i)=>Number.isFinite(value)&&(!i||value>=boundaries[i-1])));
   const authD1=marks.authD1End-marks.authD1Start,readWindow=marks.read-marks.authenticated;
   const readD1=['section-overview','section-details','page','rollup'].includes(mode)?readWindow:0;
   const stored=['auth','section-round-detail','page','rollup'].includes(mode);
   return {result,started,finished,cpuMs,phaseCpuMs:{
    authentication:marks.authD1Start-before+marks.authenticated-marks.authD1End,
    d1Query:authD1+readD1,authD1,readD1,
    calculation:0,jsonFormatting:stored?0:marks.formatted-marks.calculated,
    response:marks.responded-marks.formatted,checkpointAndTransport:readWindow-readD1+marks.calculated-marks.read+
     (stored?marks.formatted-marks.calculated:0)+end-marks.responded}};
  }finally{if(probe)phaseSamples.delete(probe);}
 }
 for(let round=0;round<60;round++){
  const order=(round+repetitions)%2?modes:[...modes].reverse();
  const suiteOffset=(round+repetitions-1)%suites.length;
  const suiteOrder=(round%2?suites.slice().reverse():suites).slice();
  suiteOrder.push(...suiteOrder.splice(0,suiteOffset));
  for(const size of (round%2?[...sizes].reverse():sizes))for(const suite of suiteOrder){
   for(const mode of order)for(const part of (mode==='page'?[1,2]:[null])){
    const key=suite+':'+size, cursor=cursors.get(key)??null;
    let light,report=null,overlap=0;
    const reportFirst=(round+repetitions)%2===1;
    if(suite==='separated'){
     const requestLight=()=>measure(lightRuntime,lightPid,size,mode,cursor,true);
     const requestReport=()=>measure(runtime,coLocatedPid,size,'report',null);
     if(reportFirst)[report,light]=await Promise.all([requestReport(),requestLight()]);
     else [light,report]=await Promise.all([requestLight(),requestReport()]);
     overlap=Math.max(0,Math.min(light.finished,report.finished)-Math.max(light.started,report.started));
     assert.ok(overlap>0,'Separated load requests did not overlap');
    }else{
     light=await measure(lightRuntime,lightPid,size,mode,cursor,true);
    }
    const {result,cpuMs,phaseCpuMs}=light;
    if(mode==='page'){
     if(part===2&&(round+1)%(size/10)===0)cursors.delete(key);
     else cursors.set(key,result.cursor);
    }
    trials.push({suite,size,mode,part,round:round+1,reportFirst:suite==='light-only'?null:reportFirst,
     cpuMs,phaseCpuMs,rowsRead:result.rowsRead,queries:result.queries,reportCpuMs:report?.cpuMs??null,overlapMs:overlap});
   }
  }
 }
 const measurements=[];
 for(const size of [250,520])for(const suite of suites)for(const mode of modes)for(const part of (mode==='page'?[1,2]:[null])){
  const samples=trials.filter(x=>x.size===size&&x.suite===suite&&x.mode===mode&&x.part===part),sorted=samples.map(s=>s.cpuMs).sort((a,b)=>a-b);
  assert.equal(samples.length,60);assert.ok(sorted.at(-1)>0,'Workerd CPU accounting is available');
  const exceeds=samples.filter(x=>x.cpuMs>=10);
  const domains=['authentication','authD1','readD1','calculation','jsonFormatting','response','checkpointAndTransport'];
  const spikes=Object.fromEntries(domains.map(stage=>[stage,0]));
  for(const sample of exceeds){
   const maximum=domains.reduce((largest,stage)=>sample.phaseCpuMs[stage]>sample.phaseCpuMs[largest]?stage:largest);
   spikes[maximum]++;
  }
  const worst=exceeds.reduce((peak,x)=>!peak||x.cpuMs>peak.cpuMs?x:peak,null);
  measurements.push({size,suite,mode,part,samples:samples.length,cpuP95Ms:sorted[56],cpuMaxMs:sorted.at(-1),
   exceeds:exceeds.length,dominantStages:spikes,worst:worst?{round:worst.round,cpuMs:worst.cpuMs,phaseCpuMs:worst.phaseCpuMs}:null,
   rowsReadMin:Math.min(...samples.map(s=>s.rowsRead)),rowsReadMax:Math.max(...samples.map(s=>s.rowsRead)),
   queriesMax:Math.max(...samples.map(s=>s.queries))});
 }
 const meta={repetition:repetitions,fixtureManifest:EXPECTED_RECOVERY,fixtureCopies:2,processesDistinct:coLocatedPid!==lightPid,
  remoteWrites,matchingPages,matchingNewPayloads,
  stageScope:'All threshold trials sample their own Workerd process schedstat through HTTP checkpoints. Local D1 and checkpoint overhead are included. The auth D1 phase includes the data JOIN for rounds and round evidence and cannot be split inside one SQL statement.',
  scope:'Warm KP route with production Bearer format, SHA-256 session lookup, ownership and optional limits. No Ed25519 because Discord interaction signatures are not used for browser GET requests. Separated report and private requests overlap. No production deployment or outlier removal.'};
 writeFileSync(env.COACH_BENCH_OUTPUT??'coach-separation-trials.json',JSON.stringify({...meta,trials,measurements},null,2)+'\n');
 console.log('ARCHIVE_SEPARATION_WORKER '+JSON.stringify({...meta,measurements,trialCount:trials.length,
  overlapping:trials.filter(x=>x.overlapMs>0).length,
  exceedanceCount:trials.filter(x=>x.cpuMs>=10).length,
  exceedanceExamples:trials.filter(x=>x.cpuMs>=10).sort((a,b)=>b.cpuMs-a.cpuMs).slice(0,12)}));
 }
}catch(error){
 const safe=['Invalid position summary input','Invalid position summary frames','Invalid position summary coverage','Invalid position summary roster','Local Worker replay failed','Expected one isolated Workerd process'];
 console.error('ARCHIVE_REHEARSAL_FAILED stage='+stage+' type='+(error?.name??'Error')+
  (safe.includes(error?.message)?' failure='+error.message:'')+
  (error?.name==='AssertionError'?' assertion='+String(error.stack).split('\n').find(line=>line.includes('rehearse-position-archive.mjs:'))?.trim().split('/scripts/').at(-1):'')+
  (typeof error?.message==='string'&&error.message.match(/\b(?:D1_(?:EXEC_)?ERROR|SQLITE_[A-Z_]+|incomplete input|too many SQL variables|no such table|constraint failed)\b/i)?.[0]||''));
 process.exitCode=1;
}finally{checkpointServer.close();await Promise.all([runtime.dispose(),...(lightRuntime?[lightRuntime.dispose()]:[])]);}
