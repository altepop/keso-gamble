import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
import {positionSnapshotImproves} from '../services/valorant-results/src/coach-position-storage.ts';
const {CLOUDFLARE_API_TOKEN:token,CLOUDFLARE_ACCOUNT_ID:account}=process.env;
if(!token||!/^[a-f0-9]{32}$/i.test(account??''))throw Error('Missing credentials');
const root='https://api.cloudflare.com/client/v4/accounts/'+account+'/d1/database';
const headers={Authorization:'Bearer '+token,'Content-Type':'application/json'};
async function cf(path,body){
 const res=await fetch(root+path,{method:body?'POST':'GET',headers,body:body&&JSON.stringify(body),signal:AbortSignal.timeout(20000)});
 if(!res.ok)throw Error('D1 API HTTP '+res.status);const data=await res.json();if(!data.success)throw Error('Audit API rejected');return data.result;
}
let read=0,unknown=false;
async function sql(db,statement,params=[]){
 if(!/^SELECT\b/i.test(statement))throw Error('Read only');
 const [r]=await cf('/'+db+'/query',{sql:statement,params});if(!r?.success||!Array.isArray(r.results))throw Error('Incomplete audit');
 if(Number.isSafeInteger(r.meta?.rows_read))read+=r.meta.rows_read;else unknown=true;return r.results;
}
const list=await cf('?per_page=100');
if(!Array.isArray(list)||list.length>=100)throw Error('Incomplete inventory');
const source=list.find(x=>x.uuid==='bf23ab40-814f-4626-9e0b-36739ac41750');
const archives=list.filter(x=>x.name==='keso-coach-position-archive');
if(!source||archives.length!==1||archives[0].uuid===source.uuid)throw Error('Distinct archive not verified');
const rows=await sql(source.uuid,'SELECT match_id,positions_json,recorded_at,has_coordinates FROM valorant_match_positions ORDER BY match_id LIMIT 65');
if(rows.length>=65)throw Error('Source window exceeded');
const counts={sameBytes:0,sameEvidence:0,archiveImproves:0,sourceImproves:0,conflictingEvidence:0,missingArchive:0};
const evidence=v=>JSON.stringify({schema:v.schema,coordinateUnits:v.coordinateUnits,victimPositionSource:v.victimPositionSource,playerLocationsContract:v.playerLocationsContract,roster:v.roster,frames:v.frames});
for(const row of rows){
 const [old]=await sql(archives[0].uuid,'SELECT id,body,digest,at,coordinates,bytes FROM archived_positions WHERE id=?',[row.match_id]);
 if(!old){counts.missingArchive++;continue;}
 const raw=gunzipSync(Buffer.from(old.body,'base64'),{maxOutputLength:524288});
 if(raw.length!==old.bytes||createHash('sha256').update(raw).digest('hex')!==old.digest)throw Error('Archive integrity mismatch');
 const a=JSON.parse(raw.toString('utf8')),b=JSON.parse(row.positions_json);
 if(a.schema!==1||b.schema!==1||a.capturedAt!==old.at||b.capturedAt!==row.recorded_at)throw Error('Schema or revision mismatch');
 if(raw.toString('utf8')===row.positions_json)counts.sameBytes++;
 else if(evidence(a)===evidence(b))counts.sameEvidence++;
 else if(positionSnapshotImproves(b,a))counts.archiveImproves++;
 else if(positionSnapshotImproves(a,b))counts.sourceImproves++;
 else counts.conflictingEvidence++;
}
console.log('POSITION_RESIDUAL_COMPARE '+JSON.stringify({rows:rows.length,...counts,rowsRead:unknown?null:read}));
