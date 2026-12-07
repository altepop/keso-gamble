import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {Miniflare} from 'miniflare';
import {attachArchivedPositions,attachArchivedProjections} from '../src/coach-position-archive-read.ts';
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
const runtime=new Miniflare({workers:[{config:{
 name:workerName,compatibilityDate:'2026-10-24',
 env:{PRIMARY:{type:'d1'},ARCHIVE:{type:'d1'}},
 manifest:{mainModule:'worker.mjs',modules:{'worker.mjs':{type:'esm',contents:'export default {fetch(){return new Response("offline");}}'}}}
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
 const measurements=[];
 for(const count of [10,50,100,250]){
  const samples=[];
  for(let repeat=0;repeat<3;repeat++){
   const targets=lookup(rows.slice(0,count)),stats={rows:0,queries:0};
   const time=performance.now(),cpu=process.cpuUsage();
   const result=await attachArchivedProjections(tracked(a,stats),targets);
   for(const r of targets)JSON.parse(r.positions_json);
   assert.equal(result.loaded,count);
   assert.equal(result.unavailable,false);
   samples.push({cpuMs:ms(process.cpuUsage(cpu)),wallMs:performance.now()-time,rowsRead:stats.rows,queries:stats.queries,bytes:result.bytes});
  }
  measurements.push({count,hostCpuMedianMs:median(samples.map(s=>s.cpuMs)),wallMedianMs:median(samples.map(s=>s.wallMs)),rowsRead:samples[0].rowsRead,queries:samples[0].queries,bytes:samples[0].bytes});
 }
 console.log('ARCHIVE_OWNER_AND_COST '+JSON.stringify({ownerCases,unmatchedOwnerQueries:denied.queries,
  measurements,durationMs:performance.now()-start,measurementScope:'Node host CPU and local D1 rows_read; excludes production Worker CPU'}));
}catch(error){
 console.error('ARCHIVE_REHEARSAL_FAILED stage='+stage+' type='+(error?.name??'Error'));
 process.exitCode=1;
}finally{await runtime.dispose();}
