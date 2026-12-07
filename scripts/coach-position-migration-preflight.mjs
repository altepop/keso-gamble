import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
import {projectPositionEvidence} from '../services/valorant-results/src/coach-position-projection.ts';
import {coachOwnPositionCoverage} from '../services/valorant-results/src/coach-own-position-coverage.ts';
import {coachPositionEventParity} from '../services/valorant-results/src/coach-position-event-parity.ts';
const {CLOUDFLARE_API_TOKEN:token,CLOUDFLARE_ACCOUNT_ID:account}=process.env;
if(!token||!/^[a-f0-9]{32}$/i.test(account??''))throw Error('Missing audit credentials');
const root='https://api.cloudflare.com/client/v4/accounts/'+account;
const headers={Authorization:'Bearer '+token,'Content-Type':'application/json'};
let rowsRead=0,unknown=false;
async function cf(path,body){
 let r;
 for(let attempt=0;attempt<2;attempt++){
  try{r=await fetch(root+path,{method:body?'POST':'GET',headers,body:body&&JSON.stringify(body),signal:AbortSignal.timeout(30000)});break;}
  catch(error){if(attempt===1)throw Error('Read-only Cloudflare request timed out or failed');}
 }
 if(!r)throw Error('Cloudflare response missing');
 if(!r.ok)throw Error('Cloudflare HTTP '+r.status);
 const data=await r.json();if(!data.success)throw Error('Cloudflare rejected audit');return data.result;
}
async function sql(db,query,params=[]){
 if(!/^SELECT\b/i.test(query))throw Error('Read-only plan');
 const [r]=await cf('/d1/database/'+db+'/query',{sql:query,params});
 if(!r?.success||!Array.isArray(r.results))throw Error('SQL audit unavailable');
 if(Number.isSafeInteger(r.meta?.rows_read))rowsRead+=r.meta.rows_read;else unknown=true;
 return r.results;
}
let seikan=null;
try{
 const s=await cf('/workers/scripts/keso-seikan-test/settings');
 seikan={clientIdConfigured:s.bindings.some(b=>b.name==='SEIKAN_DISCORD_CLIENT_ID'&&b.type==='plain_text'&&typeof b.text==='string'&&b.text.length>0),
 clientSecretConfigured:s.bindings.some(b=>b.name==='SEIKAN_DISCORD_CLIENT_SECRET'&&b.type==='secret_text'),
 cookieSecretConfigured:s.bindings.some(b=>b.name==='SEIKAN_COOKIE_SECRET'&&b.type==='secret_text')};
}catch{console.log('SEIKAN_BINDING_STATUS_UNAVAILABLE');}
console.log('SEIKAN_BINDING_STATUS '+JSON.stringify(seikan));
const list=await cf('/d1/database?per_page=100');
if(!Array.isArray(list)||list.length>=100)throw Error('Incomplete DB inventory');
const source=list.find(x=>x.uuid==='bf23ab40-814f-4626-9e0b-36739ac41750');
const archives=list.filter(x=>x.name==='keso-coach-position-archive');
if(!source||archives.length!==1||archives[0].uuid===source.uuid)throw Error('Distinct archive not verified');
const archive=archives[0].uuid;
const seen=new Set();
let cursor='',rawBytes=0,projectionBytes=0,maxProjection=0,parityChecks=0,coverageChecks=0;
for(let page=0;page<130;page++){
 const rows=await sql(archive,'SELECT id,body,digest,at,coordinates,bytes FROM archived_positions WHERE id>? ORDER BY id LIMIT 8',[cursor]);
 if(!rows.length)break;if(page===129)throw Error('Audit exceeds bound');
 for(const row of rows){
  if(seen.has(row.id)||!Number.isSafeInteger(row.bytes)||row.bytes<=0||row.bytes>524288||typeof row.body!=='string'||row.body.length>710000)throw Error('Invalid row envelope');
  const raw=gunzipSync(Buffer.from(row.body,'base64'),{maxOutputLength:524288});
  if(raw.length!==row.bytes||createHash('sha256').update(raw).digest('hex')!==row.digest)throw Error('Digest mismatch');
  const json=raw.toString('utf8'),s=JSON.parse(json);
  if(s.capturedAt!==row.at)throw Error('Revision mismatch');
  const projection=projectPositionEvidence(json),length=Buffer.byteLength(projection);
  // Compare the same current metrics for every roster member and every kill.
  // Synthetic roster/kill view is built from this same snapshot; this checks
  // projection equivalence, not independent provider truth.
  const roster=JSON.stringify(s.roster.map(p=>({puuid:p.id,team_id:p.team})));
  const kills=JSON.stringify(s.frames.map(f=>({r:f.round,t:f.time,killer:f.killer===null?null:s.roster[f.killer].id,victim:s.roster[f.victim].id})));
  const original={players_json:roster,kills_json:kills,map:null,positions_json:json};
  const compact={...original,positions_json:projection};
  const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  if(!equal(coachPositionEventParity([original]),coachPositionEventParity([compact])))throw Error('Parity projection mismatch');
  parityChecks++;
  for(const person of s.roster){
   if(!equal(coachOwnPositionCoverage([original],[{puuid:person.id}]),coachOwnPositionCoverage([compact],[{puuid:person.id}])))throw Error('Coverage projection mismatch');
   coverageChecks++;
  }
  seen.add(row.id);rawBytes+=raw.length;projectionBytes+=length;maxProjection=Math.max(maxProjection,length);
 }
 cursor=rows.at(-1).id;
}
if(seen.size!==520)throw Error('Archived row count changed from verified baseline');
const worker=await cf('/workers/scripts/valorant-results/settings');
const primaryBinding=worker.bindings?.find(b=>b.type==='d1'&&b.name==='DB');
if(primaryBinding?.id!==source.uuid)throw Error('Primary Worker binding mismatch');
const flags=Object.fromEntries(['COACH_POSITION_CAPTURE_ENABLED','COACH_POSITION_ARCHIVE_READY'].map(name=>[name,worker.bindings.some(b=>b.name===name&&b.type==='plain_text'&&b.text==='true')]));
console.log('POSITION_MIGRATION_PLAN '+JSON.stringify({rows:seen.size,rawBytes,projectionBytes,maxProjection,parityChecks,coverageChecks,rowsRead:unknown?null:rowsRead,flags,seikan}));
console.log('Read-only plan; no database modifications or secret values printed.');
