import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
const {CLOUDFLARE_API_TOKEN:token,CLOUDFLARE_ACCOUNT_ID:account}=process.env;
if(!token||!/^[a-f0-9]{32}$/i.test(account??''))throw Error('Missing audit credentials');
const root='https://api.cloudflare.com/client/v4/accounts/'+account+'/d1/database';
const headers={Authorization:'Bearer '+token,'Content-Type':'application/json'};
let rowsRead=0,queryCount=0,unknownReads=false;
async function cf(path,body){
 const res=await fetch(root+path,{method:body?'POST':'GET',headers,body:body&&JSON.stringify(body),signal:AbortSignal.timeout(20000)});
 if(!res.ok)throw Error('D1 API HTTP '+res.status);const data=await res.json();
 if(!data.success)throw Error('D1 API rejected audit');return data.result;
}
async function sql(db,statement,params=[]){
 if(!/^SELECT\b/i.test(statement))throw Error('Read-only audit');
 const [r]=await cf('/'+db+'/query',{sql:statement,params});
 if(!r?.success||!Array.isArray(r.results))throw Error('Read audit incomplete');
 queryCount++;
 if(Number.isSafeInteger(r.meta?.rows_read))rowsRead+=r.meta.rows_read;else unknownReads=true;
 return r.results;
}
const list=await cf('?per_page=100');
if(!Array.isArray(list)||list.length>=100)throw Error('Incomplete D1 listing');
const primary=list.find(x=>x.uuid==='bf23ab40-814f-4626-9e0b-36739ac41750');
const archives=list.filter(x=>x.name==='keso-coach-position-archive');
if(!primary||archives.length!==1||archives[0].uuid===primary.uuid)throw Error('Distinct archive not verified');
const archive=archives[0].uuid;
const seen=new Map();
let cursor='',bytes=0,encodedBytes=0,coordinateRows=0;
for(let page=0;page<130;page++){
 const rows=await sql(archive,'SELECT id,body,digest,at,coordinates,bytes FROM archived_positions WHERE id>? ORDER BY id LIMIT 8',[cursor]);
 if(!rows.length)break;
 if(page===129)throw Error('Archive exceeds audit bound');
 for(const row of rows){
  if(typeof row.id!=='string'||seen.has(row.id)||!Number.isSafeInteger(row.bytes)||row.bytes<=0||row.bytes>524288||row.body.length>710000)throw Error('Invalid archive row envelope');
  const raw=gunzipSync(Buffer.from(row.body,'base64'),{maxOutputLength:524288});
  if(raw.length!==row.bytes||createHash('sha256').update(raw).digest('hex')!==row.digest)throw Error('Archive digest mismatch');
  const parsed=JSON.parse(raw.toString('utf8'));
  if(parsed.schema!==1||parsed.capturedAt!==row.at||!Array.isArray(parsed.roster)||!Array.isArray(parsed.frames))throw Error('Archive schema mismatch');
  if((parsed.frames.some(f=>f?.victimLocation!=null||Number(f?.coordinateCount)>0)?1:0)!==row.coordinates)throw Error('Coordinate flag mismatch');
  bytes+=raw.length;encodedBytes+=row.body.length;coordinateRows+=row.coordinates;seen.set(row.id,row.digest);
 }
 cursor=rows.at(-1).id;
}
const manifests=await sql(archive,'SELECT rows,bytes,verified_at FROM archive_manifest ORDER BY verified_at DESC LIMIT 5');
const residual=await sql(primary.uuid,'SELECT match_id,positions_json,recorded_at,has_coordinates FROM valorant_match_positions ORDER BY match_id LIMIT 65');
if(residual.length>=65)throw Error('Residual source exceeds bounded window');
let onlySource=0,identical=0,conflicts=0,sourceBytes=0;
for(const row of residual){
 const raw=Buffer.from(row.positions_json,'utf8'),digest=createHash('sha256').update(raw).digest('hex');
 sourceBytes+=raw.length;
 if(!seen.has(row.match_id))onlySource++;else if(seen.get(row.match_id)===digest)identical++;else conflicts++;
}
const objects=await sql(primary.uuid,"SELECT name,type FROM sqlite_schema WHERE type IN ('table','index') AND name NOT LIKE 'sqlite_%' ORDER BY type,name LIMIT 501");
if(objects.length>=501)throw Error('Schema exceeds bounded audit');
const safe=name=>/^[a-zA-Z0-9_.-]{1,128}$/.test(name??'')?name:'(redacted)';
console.log('POSITION_ARCHIVE_AUDIT '+JSON.stringify({verifiedRows:seen.size,coordinateRows,rawBytes:bytes,encodedBytes,manifests,residualRows:residual.length,sourceBytes,onlySource,identical,conflicts,queryCount,rowsRead:unknownReads?null:rowsRead}));
console.log('PRIMARY_SCHEMA_INVENTORY '+JSON.stringify({tables:objects.filter(o=>o.type==='table').map(o=>safe(o.name)),indexes:objects.filter(o=>o.type==='index').length}));
console.log('No per-table page scan performed: preserve daily read budget; no writes, no match IDs or payloads logged.');
