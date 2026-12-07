import {createHash} from 'node:crypto';
import {gzipSync,gunzipSync} from 'node:zlib';

const account=process.env.CF_ACCOUNT,token=process.env.CF_TOKEN;
if(!account||!token)throw Error('Cloudflare credentials unavailable');
const api='https://api.cloudflare.com/client/v4/accounts/'+account;
const archiveName='keso-coach-position-archive';
const headers={Authorization:'Bearer '+token,'Content-Type':'application/json'};
function classify(data) {
  const messages=(data.errors??[]).map(x=>String(x.message??''));
  return messages.some(m=>/Exceeded maximum DB size|database or disk is full|SQLITE_FULL/i.test(m))?'database_full':
    messages.some(m=>/permission|not (authorized|allowed)/i.test(m))?'permission_denied':
    messages.some(m=>/constraint/i.test(m))?'constraint':'cloudflare_error';
}
async function cf(path,body) {
  const response=await fetch(api+path,{method:body?'POST':'GET',headers,body:body&&JSON.stringify(body),signal:AbortSignal.timeout(20000)});
  const value=await response.json();
  if(!response.ok||!value.success)throw Error(classify(value)+' HTTP '+response.status);
  return value.result;
}
async function sql(db,statement,params=[]) {
  const [result]=await cf('/d1/database/'+db+'/query',{sql:statement,params});
  if(!result?.success)throw Error('SQL did not complete');
  return result;
}
const sha=value=>createHash('sha256').update(value).digest('hex');
const packRow=row=>{
  const raw=Buffer.from(row.positions_json,'utf8');
  return {id:row.match_id,body:gzipSync(raw).toString('base64'),digest:sha(raw),at:row.recorded_at,coordinates:row.has_coordinates,bytes:raw.length};
};
const fingerprint=rows=>sha(JSON.stringify(rows.map(x=>[x.id,x.digest,x.at,x.coordinates])));
const settings=await cf('/workers/scripts/valorant-results/settings');
const source=settings.bindings?.find(b=>b.type==='d1'&&b.name==='DB')?.id;
if(!source)throw Error('Production DB binding is unavailable');
const databases=await cf('/d1/database?per_page=100');
if(!Array.isArray(databases)||databases.length>=100)throw Error('Database inventory incomplete');
let archive=databases.find(d=>d.name===archiveName)?.uuid;
if(!archive){
  if(databases.length>=10)throw Error('Free-tier database-count budget unavailable');
  archive=(await cf('/d1/database',{name:archiveName})).uuid;
}
if(!archive||archive===source)throw Error('Separate archive binding not established');
const action=process.argv[2]??'verify';
if(!['archive','verify','release'].includes(action))throw Error('Invalid archive operation');
if(action==='archive') {
  await sql(archive,'CREATE TABLE IF NOT EXISTS archived_positions (id TEXT PRIMARY KEY, body TEXT NOT NULL, digest TEXT NOT NULL, at INTEGER NOT NULL, coordinates INTEGER NOT NULL, bytes INTEGER NOT NULL)');
  await sql(archive,'CREATE TABLE IF NOT EXISTS archive_manifest (digest TEXT PRIMARY KEY, rows INTEGER NOT NULL, bytes INTEGER NOT NULL, verified_at INTEGER NOT NULL)');
}
const sourceRows=[];
let cursor='';
for(let batch=0;batch<250;batch++){
  const {results}=await sql(source,'SELECT match_id,positions_json,recorded_at,has_coordinates FROM valorant_match_positions WHERE match_id>? ORDER BY match_id LIMIT 8',[cursor]);
  if(!results.length)break;
  if(batch===249)throw Error('Archive window exceeds bound');
  cursor=results.at(-1).match_id;
  const rows=results.map(packRow);
  sourceRows.push(...rows.map(({body,...row})=>row));
  if(action==='archive'){
    const tuples=rows.map(()=>'(?,?,?,?,?,?)').join(',');
    await sql(archive,'INSERT INTO archived_positions VALUES '+tuples+' ON CONFLICT(id) DO UPDATE SET body=excluded.body,digest=excluded.digest,at=excluded.at,coordinates=excluded.coordinates,bytes=excluded.bytes',rows.flatMap(r=>[r.id,r.body,r.digest,r.at,r.coordinates,r.bytes]));
  }
}
const bytes=sourceRows.reduce((sum,row)=>sum+row.bytes,0);
if(!sourceRows.length)throw Error('Source has no rows');
for(let i=0;i<sourceRows.length;i+=8){
  const list=sourceRows.slice(i,i+8);
  const {results}=await sql(archive,'SELECT id,body,digest,at,coordinates,bytes FROM archived_positions WHERE id IN ('+list.map(()=>'?').join(',')+') ORDER BY id',list.map(r=>r.id));
  if(results.length!==list.length)throw Error('Missing archive entries');
  for(const [n,row] of results.entries()){
    const expected=list[n], raw=gunzipSync(Buffer.from(row.body,'base64'));
    if(row.id!==expected.id||row.digest!==expected.digest||row.at!==expected.at||
      row.coordinates!==expected.coordinates||row.bytes!==expected.bytes||
      raw.length!==expected.bytes||sha(raw)!==expected.digest)throw Error('Archive round trip mismatch');
    if(action==='release')expected.json=raw.toString('utf8');
  }
}
const digest=fingerprint(sourceRows);
if(action==='archive'){
  await sql(archive,'INSERT OR IGNORE INTO archive_manifest VALUES (?,?,?,?)',[digest,sourceRows.length,bytes,Date.now()]);
  console.log('POSITION_ARCHIVE_VERIFIED',JSON.stringify({rows:sourceRows.length,bytes,digest}));
} else if(action==='release'){
  const {results:[manifest]}=await sql(archive,'SELECT rows,bytes FROM archive_manifest WHERE digest=?',[digest]);
  if(!manifest||manifest.rows!==sourceRows.length||manifest.bytes!==bytes)throw Error('Pre-existing verified manifest required');
  if (digest !== 'e1eb46c97ae9de05faa943c56de283c3ee548b43962f7685dc60d58a9c4df4e0') throw Error('Source changed since the verified snapshot');
  let removed=0;
  // Match the immutable key, revision, flags and exact source bytes.
  // Four rows keep the encoded query small while reclaiming pages progressively.
  for(let start=0;start<sourceRows.length;start+=4){
    const page=sourceRows.slice(start,start+4);
    const filters=page.map(()=>'(match_id=? AND recorded_at=? AND has_coordinates=? AND positions_json=?)').join(' OR ');
    const result=await sql(source,'DELETE FROM valorant_match_positions WHERE '+filters,
      page.flatMap(row=>[row.id,row.at,row.coordinates,row.json]));
    removed+=result.meta?.changes??0;
    if(start%100===0)console.log('POSITION_RELEASE_PROGRESS',JSON.stringify({removed}));
  }
  const remaining=await sql(source,'SELECT COUNT(*) AS rows FROM valorant_match_positions');
  console.log('POSITION_RELEASE_VERIFIED',JSON.stringify({removed,archiveBytes:bytes,remaining:remaining.results[0].rows,remainingDbBytes:(await cf('/d1/database/'+source)).file_size??null}));
} else console.log('POSITION_ARCHIVE_MATCH',JSON.stringify({rows:sourceRows.length,bytes,digest}));
