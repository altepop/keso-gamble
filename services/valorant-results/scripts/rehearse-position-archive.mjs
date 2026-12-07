import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {Miniflare} from 'miniflare';
import {build} from 'esbuild';
import {readFileSync,readdirSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {attachArchivedPositions,attachArchivedProjections} from '../src/coach-position-archive-read.ts';
import {buildPositionSummary,POSITION_SUMMARY_SCHEMA,POSITION_SUMMARY_VERSION,positionSummaryWrite} from '../src/coach-position-summary.ts';
import {readCoachMemberReport} from '../src/coach-member-report.ts';
import {COACH_MEMBER_ACCOUNTS} from '../src/coach-member-archive.ts';
import {activePositionArchive} from '../src/coach-position-archive-write.ts';
import {validateArchiveRow,migrationManifest} from './prepare-position-archive-migration.mjs';
import {ARCHIVE_EVIDENCE_SCHEMA,POSITION_INDEX_SCHEMA} from '../src/coach-position-projection.ts';

const READ_PAGE='SELECT id,body,digest,at,coordinates,bytes FROM archived_positions WHERE id>? ORDER BY id LIMIT 8';
const EXPECTED_RECOVERY='e1eb46c97ae9de05faa943c56de283c3ee548b43962f7685dc60d58a9c4df4e0';
const BASELINE_MANIFEST='SELECT digest,rows,bytes FROM archive_manifest WHERE digest=?';
const env=process.env;
assert.match(env.CLOUDFLARE_ACCOUNT_ID??'',/^[a-f0-9]{32}$/i);
assert.ok(env.CLOUDFLARE_API_TOKEN);
let stage='cloud-read';
const start=performance.now();
let remoteRows=0,remoteWrites=0,remoteQueries=0;
const path='/d1/database';
const apiBase='https://api.cloudflare.com/client/v4/accounts/'+env.CLOUDFLARE_ACCOUNT_ID;
async function cloud(resource,body){
 const response=await fetch(apiBase+resource,{
  method:body?'POST':'GET',
  headers:{Authorization:'Bearer '+env.CLOUDFLARE_API_TOKEN,'Content-Type':'application/json'},
  body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(25000)
 });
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
const sourceEntry=`
import {attachPositionSummaries} from './src/coach-position-summary.ts';
import {coachOwnPositionCoverage} from './src/coach-own-position-coverage.ts';
import {coachMapPositionCoverage} from './src/coach-map-position-coverage.ts';
import {coachPositionEventParity} from './src/coach-position-event-parity.ts';
import {coachMapPositionEventParity} from './src/coach-map-position-event-parity.ts';
export default {async fetch(request,env){
 const url=new URL(request.url), count=Number(url.searchParams.get('count')), mode=url.searchParams.get('mode');
 if(![1,10,250,520].includes(count))return new Response('invalid',{status:400});
 const source=await env.PRIMARY.prepare('SELECT match_id,players_json,kills_json,events_recorded_at,map FROM bench_position_sources ORDER BY match_id LIMIT ?').bind(count).all();
 if(mode==='source')return Response.json({count:source.results.length,phase:mode,sourceRows:source.meta.rows_read});
 const rows=source.results;
 const attached=await attachPositionSummaries(env.ARCHIVE,rows);
 if(attached.unavailable||attached.loaded!==count)return new Response('summary incomplete',{status:500});
 let checked=0;
 if(mode==='full'){
  const accounts=[{puuid:rows[0].positionSummary.roster[0]}];
  for(let start=0;start<rows.length;start+=250){
   const subset=rows.slice(start,start+250);
   checked+=coachOwnPositionCoverage(subset,accounts).sampleMatches+coachMapPositionCoverage(subset,accounts).sampleMatches
    +coachPositionEventParity(subset).sampleMatches+coachMapPositionEventParity(subset).sampleMatches;
  }
 }
 return Response.json({count:rows.length,checked,sourceRows:source.meta.rows_read,archiveRows:attached.rowsRead,
  archiveQueries:attached.queries,summaryBytes:attached.bytes});
}};`;
const bundle=await build({stdin:{contents:sourceEntry,resolveDir:process.cwd(),loader:'ts'},bundle:true,write:false,format:'esm',platform:'browser'});
const runtime=new Miniflare({workers:[{config:{
 name:workerName,compatibilityDate:'2026-10-24',
 env:{PRIMARY:{type:'d1'},ARCHIVE:{type:'d1'}},
 manifest:{mainModule:'worker.mjs',modules:{'worker.mjs':{type:'esm',contents:bundle.outputFiles[0].text}}}
}}]});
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
 const a=await runtime.getD1Database('ARCHIVE',workerName),p=await runtime.getD1Database('PRIMARY',workerName);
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
 for(let i=0;i<rows.length;i+=8){
  const part=rows.slice(i,i+8);
  const stored=await p.prepare('SELECT r.match_id,r.players_json,e.kills_json,e.recorded_at AS events_recorded_at,r.map FROM valorant_match_rosters r JOIN valorant_match_round_events e ON e.match_id=r.match_id WHERE r.match_id IN ('+part.map(()=>'?').join(',')+')')
   .bind(...part.map(r=>r.id)).all();
  const sources=new Map(stored.results.map(r=>[r.match_id,r]));
  await a.batch(part.map(r=>{
   const summary=buildPositionSummary(reproduced.get(r.id),sources.get(r.id));
   summaryBytes+=Buffer.byteLength(JSON.stringify(summary));if(summary.parity==='consistent')compatible++;
   for(const o of summary.owners)assert.ok(o[1]<=o[0]&&o[3]<=o[2]);
   return positionSummaryWrite(a,r.id,r.digest,summary);
  }));
  // The timeline is independently persisted in this fixture but reconstructed
  // from the archived events. Minimum equivalent-size fixtures suffice for parity timing.
  await p.batch(stored.results.map(r=>p.prepare('INSERT INTO bench_position_sources VALUES (?,?,?,?,?)').bind(r.match_id,r.players_json,r.kills_json,r.events_recorded_at,r.map)));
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
 assert.equal(other.archivedMatches,0);assert.equal(denied.queries,1);
 console.log('ARCHIVE_OWNER_AND_COST '+JSON.stringify({ownerCases,unmatchedOwnerQueries:denied.queries,durationMs:performance.now()-start}));
 stage='workerd-cpu';
 const hz=Number(execFileSync('getconf',['CLK_TCK'],{encoding:'utf8'}).trim());
 const workerProcesses=readdirSync('/proc').filter(p=>/^\d+$/.test(p)).map(pid=>{
  try{
   const f=readFileSync('/proc/'+pid+'/stat','utf8');
   const tail=f.slice(f.lastIndexOf(')')+2).split(' ');
   return Number(tail[1])===process.pid&&f.includes('(workerd)')?pid:null;
  }catch{return null;}
 }).filter(Boolean);
 assert.ok(hz>0&&workerProcesses.length===1,'Expected one isolated Workerd process');
 function cpu(){
  const f=readFileSync('/proc/'+workerProcesses[0]+'/stat','utf8');
  const tail=f.slice(f.lastIndexOf(')')+2).split(' ');
  return (Number(tail[11])+Number(tail[12]))*1000/hz;
 }
 async function call(count,mode){
  const response=await runtime.dispatchFetch('http://cpu.local/?count='+count+'&mode='+mode);
  if(!response.ok)throw Error('Local Worker replay failed');
  const value=await response.json();
  assert.equal(value.count,count);if(mode==='full')assert.equal(value.checked,count*4);
  return value;
 }
 const measurements=[];
 for(const count of [1,10,250,520])for(const mode of ['source','summary','full']){
  for(let i=0;i<4;i++)await call(count,mode);
  const batches=[];let example;
  for(let repeat=0;repeat<3;repeat++){
   const stamp=cpu(),wall=performance.now();
   for(let i=0;i<12;i++)example=await call(count,mode);
   batches.push({cpuMs:(cpu()-stamp)/12,wallMs:(performance.now()-wall)/12});
  }
  measurements.push({count,mode,workerdCpuMedianMs:median(batches.map(x=>x.cpuMs)),workerdCpuMaxBatchMeanMs:Math.max(...batches.map(x=>x.cpuMs)),
   wallMedianMs:median(batches.map(x=>x.wallMs)),...example});
 }
 console.log('ARCHIVE_WORKER_CPU '+JSON.stringify({measurements,
  scope:'Linux process CPU from a standalone local Workerd including local D1; each sample is a 12-request mean, not Cloudflare billing or a per-request worst-case'}));
}catch(error){
 const safe=['Invalid position summary input','Invalid position summary frames','Invalid position summary coverage','Invalid position summary roster','Local Worker replay failed','Expected one isolated Workerd process'];
 console.error('ARCHIVE_REHEARSAL_FAILED stage='+stage+' type='+(error?.name??'Error')+
  (safe.includes(error?.message)?' failure='+error.message:'')+
  (typeof error?.message==='string'&&error.message.match(/\b(?:D1_(?:EXEC_)?ERROR|SQLITE_[A-Z_]+|incomplete input|too many SQL variables|no such table|constraint failed)\b/i)?.[0]||''));
 process.exitCode=1;
}finally{await runtime.dispose();}
