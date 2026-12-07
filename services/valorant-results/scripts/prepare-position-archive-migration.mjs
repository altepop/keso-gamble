import {buildPositionRollup,POSITION_ROLLUP_SCHEMA,POSITION_ROLLUP_VERSION,positionRollupSql} from '../src/coach-position-rollup.ts';
import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
import {readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {projectPositionEvidence,ARCHIVE_VARIANT_SCHEMA,POSITION_INDEX_SCHEMA} from '../src/coach-position-projection.ts';
import {buildPositionSummary,POSITION_SUMMARY_SCHEMA,POSITION_SUMMARY_VERSION} from '../src/coach-position-summary.ts';
import {coachOwnPositionCoverage} from '../src/coach-own-position-coverage.ts';
import {coachPositionEventParity} from '../src/coach-position-event-parity.ts';
const SHA=/^[a-f0-9]{64}$/;
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
export const MARKER_SCHEMA="CREATE TABLE IF NOT EXISTS position_archive_summary_migration (version INTEGER PRIMARY KEY CHECK(version>=1),baseline_rows INTEGER NOT NULL CHECK(baseline_rows=520),manifest_digest TEXT NOT NULL)";
const PRIMARY='bf23ab40-814f-4626-9e0b-36739ac41750';
const sha=raw=>createHash('sha256').update(raw).digest('hex');
export function validateArchiveRow(row){
 if(typeof row.id!=='string'||!row.id||row.id.length>128||!SHA.test(row.digest)||!Number.isSafeInteger(row.at)||row.at<0||![0,1].includes(row.coordinates)||!Number.isSafeInteger(row.bytes)||row.bytes<=0||row.bytes>524288||typeof row.body!=='string'||row.body.length>710000)throw Error('Invalid archive envelope');
 const raw=gunzipSync(Buffer.from(row.body,'base64'),{maxOutputLength:524288});
 if(raw.length!==row.bytes||sha(raw)!==row.digest)throw Error('Archive integrity mismatch');
 const json=raw.toString('utf8'),s=JSON.parse(json);
 if(s.schema!==1||s.capturedAt!==row.at||!Array.isArray(s.roster)||s.roster.length!==10||!Array.isArray(s.frames))throw Error('Invalid archive schema');
 if((s.frames.some(f=>f?.victimLocation!=null||Number(f?.coordinateCount)>0)?1:0)!==row.coordinates)throw Error('Invalid coordinate flag');
 const projection=projectPositionEvidence(json);
 const roster=JSON.stringify(s.roster.map(p=>({puuid:p.id,team_id:p.team})));
 const kills=JSON.stringify(s.frames.map(f=>({r:f.round,t:f.time,killer:f.killer===null?null:s.roster[f.killer].id,victim:s.roster[f.victim].id})));
 const original={players_json:roster,kills_json:kills,map:null,positions_json:json};
 const compact={...original,positions_json:projection};
 if(JSON.stringify(coachPositionEventParity([original]))!==JSON.stringify(coachPositionEventParity([compact])))throw Error('Projection parity mismatch');
 for(const person of s.roster){
  if(JSON.stringify(coachOwnPositionCoverage([original],[{puuid:person.id}]))!==JSON.stringify(coachOwnPositionCoverage([compact],[{puuid:person.id}])))throw Error('Projection coverage mismatch');
 }
 return {id:row.id,digest:row.digest,at:row.at,coordinates:row.coordinates,projection,raw:json};
}
export function migrationManifest(rows){
 if(rows.length!==520||new Set(rows.map(r=>r.id)).size!==520)throw Error('Expected verified 520-row baseline');
 return sha(JSON.stringify(rows.map(r=>[r.id,r.digest,r.at,r.coordinates,sha(r.projection)])));
}
export async function preparePositionMigration(directory,env=process.env,request=fetch){
 const file=resolve(directory,'wrangler.jsonc'),config=JSON.parse(readFileSync(file,'utf8'));
 const primary=config.d1_databases?.find(d=>d.binding==='DB')?.database_id;
 const archive=config.d1_databases?.find(d=>d.binding==='COACH_POSITION_ARCHIVE')?.database_id;
 const account=env.CLOUDFLARE_ACCOUNT_ID,token=env.CLOUDFLARE_API_TOKEN;
 if(config.name!=='valorant-results'||primary!==PRIMARY||!UUID.test(archive??'')||archive===primary||!token||!/^[a-f0-9]{32}$/i.test(account??''))throw Error('Unsafe position migration configuration');
 const base='https://api.cloudflare.com/client/v4/accounts/'+account;
 const headers={Authorization:'Bearer '+token,'Content-Type':'application/json'};
 let reads=0,writes=0,unknown=false;
 async function cf(path,body){
  const r=await request(base+path,{method:body?'POST':'GET',headers,body:body&&JSON.stringify(body),signal:AbortSignal.timeout(25000)});
  if(!r.ok)throw Error('Cloudflare migration HTTP '+r.status);
  const data=await r.json();if(data.success!==true)throw Error('Cloudflare rejected migration');return data.result;
 }
 async function sql(db,statement,params=[]){
  const result=await cf('/d1/database/'+db+'/query',{sql:statement,params});
  if(!Array.isArray(result)||result.length!==1||result[0].success!==true||!Array.isArray(result[0].results))throw Error('Migration SQL failed');
  const r=result[0];
  if(Number.isSafeInteger(r.meta?.rows_read)&&Number.isSafeInteger(r.meta?.rows_written)){reads+=r.meta.rows_read;writes+=r.meta.rows_written;}else unknown=true;
  return r.results;
 }
 const live=await cf('/workers/scripts/valorant-results/settings');
 const bindings=live.bindings;
 if(!Array.isArray(bindings)||bindings.find(b=>b.name==='DB'&&b.type==='d1')?.id!==primary)throw Error('Primary binding mismatch');
 const existing=bindings.find(b=>b.name==='COACH_POSITION_ARCHIVE');
 if(existing&&(existing.type!=='d1'||existing.id!==archive))throw Error('Archive binding mismatch');
 const liveReady=bindings.some(b=>b.name==='COACH_POSITION_ARCHIVE_READY'&&b.type==='plain_text'&&b.text==='true');
 const capture=bindings.some(b=>b.name==='COACH_POSITION_CAPTURE_ENABLED'&&b.type==='plain_text'&&b.text==='true');
 const primaryInfo=await cf('/d1/database/'+primary),archiveInfo=await cf('/d1/database/'+archive);
 if(primaryInfo.uuid!==primary||archiveInfo.uuid!==archive||archiveInfo.name!=='keso-coach-position-archive')throw Error('Database metadata mismatch');
 const markerExists=await sql(archive,"SELECT name FROM sqlite_schema WHERE type='table' AND name='position_archive_summary_migration'");
 if(markerExists.length===1){
  const [marker]=await sql(archive,'SELECT version,baseline_rows,manifest_digest FROM position_archive_summary_migration WHERE version=?',[POSITION_SUMMARY_VERSION]);
  if(marker&&marker.baseline_rows===520&&SHA.test(marker.manifest_digest)){
   const schema=await sql(primary,"SELECT name FROM sqlite_schema WHERE type='table' AND name='coach_position_index'");
   const archSchema=await sql(archive,"SELECT name FROM sqlite_schema WHERE type='table' AND name IN ('archived_position_summaries','archived_position_variants','archived_position_owner_inputs','archived_position_owner_matches','archived_position_owner_maps')");
   if(schema.length!==1||archSchema.length!==5)throw Error('Migration marker without required schema');
   if(!liveReady&&capture)throw Error('Capture flag active before archive readiness');
   config.vars={...config.vars,COACH_POSITION_ARCHIVE_READY:'true',...(liveReady?{}:{COACH_POSITION_CAPTURE_ENABLED:'false'})};
   writeFileSync(file,JSON.stringify(config,null,2)+'\n',{mode:0o600});
   console.log('POSITION_MIGRATION_ALREADY_VERIFIED: readiness retained; no row rewrites.');
   return;
  }
 }
 if(liveReady||capture)throw Error('Refusing initial migration while capture or readiness is active');
 if(!Number.isSafeInteger(primaryInfo.file_size)||primaryInfo.file_size>=475000000||!Number.isSafeInteger(archiveInfo.file_size)||archiveInfo.file_size>=450000000)throw Error('Insufficient capacity for initial migration');
 const rows=[];let cursor='';
 for(let page=0;page<66;page++){
  const part=await sql(archive,'SELECT id,body,digest,at,coordinates,bytes FROM archived_positions WHERE id>? ORDER BY id LIMIT 8',[cursor]);
  if(!part.length)break;
  if(page===65)throw Error('Archive row window exceeds initial baseline');
  for(const row of part)rows.push(validateArchiveRow(row));
  cursor=part.at(-1).id;
 }
 const manifest=migrationManifest(rows);
 const profileAccounts=await sql(primary,"SELECT a.guild,a.subject_id,a.puuid FROM coach_profile_accounts a JOIN coach_profiles p ON p.guild=a.guild AND p.subject_id=a.subject_id");
 const groupMap=new Map();
 for(const account of profileAccounts){
  const key=JSON.stringify([account.guild,account.subject_id]);
  groupMap.set(key,[...(groupMap.get(key)??[]),account.puuid]);
 }
 const groups=[...groupMap.values()].filter(ids=>ids.length===2);
 const summaries=[];
 for(let i=0;i<rows.length;i+=8){
  const part=rows.slice(i,i+8),ids=part.map(r=>r.id);
  const source=await sql(primary,`SELECT r.match_id,r.players_json,r.map,r.ended_at,e.kills_json,e.recorded_at AS events_recorded_at
   FROM valorant_match_rosters r LEFT JOIN valorant_match_round_events e ON e.match_id=r.match_id
   WHERE r.match_id IN (${ids.map(()=>'?').join(',')})`,ids);
  const byId=new Map(source.map(row=>[row.match_id,row]));
  for(const row of part){
   const src=byId.get(row.id),source=src?{...src,groups}: {groups};
   const summary=buildPositionSummary(row.raw,src??null);
   summaries.push({...row,summary:JSON.stringify(summary),rollup:buildPositionRollup(summary,source)});
  }
 }
 const summaryBytes=summaries.reduce((sum,r)=>sum+Buffer.byteLength(r.summary)+Buffer.byteLength(r.rollup),0);
 if(summaryBytes>520*8192||archiveInfo.file_size+summaryBytes*2>=450000000)throw Error('Summary capacity exceeds conservative bound');
 // Verify every source and build each summary before writing to either DB.
 await sql(archive,POSITION_SUMMARY_SCHEMA);await sql(archive,ARCHIVE_VARIANT_SCHEMA);await sql(archive,MARKER_SCHEMA);
 for(const ddl of POSITION_ROLLUP_SCHEMA)await sql(archive,ddl);
 await sql(primary,POSITION_INDEX_SCHEMA);
 for(let i=0;i<summaries.length;i+=8){
  const part=summaries.slice(i,i+8);
  const tuples=part.map(()=>'(?,?,?,?)').join(',');
  await sql(archive,'INSERT INTO archived_position_summaries(id,version,digest,summary_json) VALUES '+tuples+
   ' ON CONFLICT(id,version) DO UPDATE SET digest=excluded.digest,summary_json=excluded.summary_json',
   part.flatMap(r=>[r.id,POSITION_SUMMARY_VERSION,r.digest,r.summary]));
  for(const r of part)await sql(archive,positionRollupSql,[POSITION_ROLLUP_VERSION,r.rollup,r.id,r.digest]);
  await sql(primary,'INSERT OR IGNORE INTO coach_position_index(match_id,recorded_at,has_coordinates,digest) VALUES '+tuples,part.flatMap(r=>[r.id,r.at,r.coordinates,r.digest]));
  const inList=part.map(()=>'?').join(','),ids=part.map(r=>r.id);
  const expected=new Map(part.map(r=>[r.id,r]));
  const stored=await sql(archive,'SELECT s.id,s.digest,s.summary_json FROM archived_position_summaries s JOIN archived_positions a ON a.id=s.id AND a.digest=s.digest WHERE s.version=? AND s.id IN ('+inList+')',[POSITION_SUMMARY_VERSION,...ids]);
  const indexed=await sql(primary,'SELECT match_id,recorded_at,has_coordinates,digest FROM coach_position_index WHERE match_id IN ('+inList+')',ids);
  const rollups=await sql(archive,'SELECT match_id,digest,payload FROM archived_position_owner_inputs WHERE version=? AND match_id IN ('+inList+')',[POSITION_ROLLUP_VERSION,...ids]);
  if(rollups.length!==part.length||rollups.some(r=>r.payload!==expected.get(r.match_id)?.rollup||r.digest!==expected.get(r.match_id)?.digest))throw Error('Owner rollup verification mismatch');
  if(stored.length!==part.length||indexed.length!==part.length)throw Error('Summary or index incomplete');
  for(const r of stored){const e=expected.get(r.id);if(!e||r.digest!==e.digest||r.summary_json!==e.summary)throw Error('Summary verification mismatch');}
  for(const r of indexed){const e=expected.get(r.match_id);if(!e||r.digest!==e.digest||r.recorded_at!==e.at||r.has_coordinates!==e.coordinates)throw Error('Index verification mismatch');}
 }
 const fresh=await cf('/workers/scripts/valorant-results/settings');
 if(fresh.bindings.some(b=>['COACH_POSITION_CAPTURE_ENABLED','COACH_POSITION_ARCHIVE_READY'].includes(b.name)&&b.type==='plain_text'&&b.text==='true'))throw Error('Capture/readiness changed during migration');
 await sql(archive,'INSERT OR IGNORE INTO position_archive_summary_migration(version,baseline_rows,manifest_digest) VALUES(?,520,?)',[POSITION_SUMMARY_VERSION,manifest]);
 const [marker]=await sql(archive,'SELECT baseline_rows,manifest_digest FROM position_archive_summary_migration WHERE version=?',[POSITION_SUMMARY_VERSION]);
 if(marker?.baseline_rows!==520||marker.manifest_digest!==manifest)throw Error('Migration marker mismatch');
 config.vars={...config.vars,COACH_POSITION_ARCHIVE_READY:'true',COACH_POSITION_CAPTURE_ENABLED:'false'};
 writeFileSync(file,JSON.stringify(config,null,2)+'\n',{mode:0o600});
 console.log('POSITION_MIGRATION_VERIFIED '+JSON.stringify({rows:520,summaryBytes,rowsRead:unknown?null:reads,rowsWritten:unknown?null:writes,captureEnabled:false}));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href)preparePositionMigration(process.cwd()).catch(error=>{console.error(error.message);process.exitCode=1;});
