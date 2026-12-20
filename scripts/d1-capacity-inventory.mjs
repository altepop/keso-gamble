import {appendFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

// Free-tier per-database limit, decimal bytes. Account aggregate is not a
// substitute for checking each DB. REST metadata polling does not query SQL.
export const LIMIT=500_000_000, WARN=450_000_000, CRITICAL=475_000_000;
const PLAY='bf23ab40-814f-4626-9e0b-36739ac41750';
const ARCHIVE='keso-coach-position-archive';
const UUID=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export const capacityState=bytes=>{
 if(!Number.isSafeInteger(bytes)||bytes<0)throw Error('Invalid D1 file size');
 return bytes>=LIMIT?'full':bytes>=CRITICAL?'critical':bytes>=WARN?'warning':'ok';
};
const schemaSQL="SELECT name,type FROM sqlite_schema WHERE type IN ('table','index') AND name NOT LIKE 'sqlite_%' ORDER BY type,name LIMIT 1001";
const sizesSQL="SELECT name,SUM(pgsize) AS bytes FROM dbstat GROUP BY name ORDER BY bytes DESC LIMIT 1001";
function safeName(name){if(typeof name!=='string'||!/^[-a-zA-Z0-9_.]{1,128}$/.test(name))return '(redacted name)';return name;}
function diagnostic(error){
 const status=/^D1 capacity API HTTP ([1-5]\d\d)$/.exec(error?.message);
 if(status)return 'HTTP '+status[1];
 if(error?.message==='Schema inventory truncated')return 'more than 1000 objects';
 if(error?.message==='Size inventory incomplete')return 'invalid or truncated size results';
 return error?.name==='TimeoutError'?'timeout':'query or response unavailable';
}
export async function auditCapacity(env=process.env,request=fetch,{inventory=false}={}){
 const account=env.CLOUDFLARE_ACCOUNT_ID,token=env.CLOUDFLARE_API_TOKEN;
 if(!/^[a-f0-9]{32}$/i.test(account??'')||!token)throw Error('D1 capacity credentials unavailable');
 const root='https://api.cloudflare.com/client/v4/accounts/'+account+'/d1/database';
 const headers={Authorization:'Bearer '+token,'Content-Type':'application/json'};
 async function cf(path,body){
  const response=await request(root+path,{method:body?'POST':'GET',headers,body:body&&JSON.stringify(body),signal:AbortSignal.timeout(20000)});
  if(!response.ok)throw Error('D1 capacity API HTTP '+response.status);
  const data=await response.json();
  if(data.success!==true)throw Error('D1 capacity API rejected request');
  return data;
 }
 const ids=new Set(), databases=[];
 for(let page=1;page<=10;page++){
  const data=await cf('?per_page=100&page='+page);
  if(!Array.isArray(data.result)||data.result.length>100)throw Error('Invalid database listing');
  for(const db of data.result){
   if(!UUID.test(db.uuid??'')||ids.has(db.uuid))throw Error('Invalid or duplicate database identity');
   ids.add(db.uuid); databases.push(db);
  }
  const pages=data.result_info?.total_pages;
  if(Number.isSafeInteger(pages)&&pages>=0&&page>=pages)break;
  if(data.result.length<100)break;
  if(page===10)throw Error('D1 listing exceeds bounded pagination');
 }
 if(!databases.some(db=>db.uuid===PLAY))throw Error('Production KP database missing from listing');
 const results=[];
 for(const db of databases){
  const detail=(await cf('/'+db.uuid)).result;
  if(!detail||detail.uuid!==db.uuid)throw Error('D1 metadata identity mismatch');
  const bytes=detail.file_size;
  const state=capacityState(bytes);
  const name=safeName(db.name);
  const row={name,bytes,remaining:Math.max(0,LIMIT-bytes),state};
  if(inventory&&(db.uuid===PLAY||db.name===ARCHIVE)){
   const query=async sql=>{
    const data=(await cf('/'+db.uuid+'/query',{sql,params:[]})).result;
    if(!Array.isArray(data)||data.length!==1||data[0].success!==true||!Array.isArray(data[0].results))throw Error('D1 inventory query unavailable');
    return {rows:data[0].results,rowsRead:data[0].meta?.rows_read??null};
   };
   // No COUNT(*), no payload reads, no production writes. dbstat is optional:
   // unsupported engines must never be reported as zero-sized tables.
   try{
    const schema=await query(schemaSQL);
    if(schema.rows.length>=1001)throw Error('Schema inventory truncated');
    row.objects=schema.rows.map(o=>({name:safeName(o.name),type:o.type==='table'?'table':o.type==='index'?'index':'unknown'}));
    row.schemaRowsRead=schema.rowsRead;
   }catch(error){row.inventoryUnavailable=true;row.schemaReason=diagnostic(error);}
   try{
    const sizes=await query(sizesSQL);
    if(sizes.rows.length>=1001||sizes.rows.some(x=>!Number.isSafeInteger(x.bytes)||x.bytes<0))throw Error('Size inventory incomplete');
    row.objectSizes=sizes.rows.map(o=>({name:safeName(o.name),bytes:o.bytes}));
    row.sizeRowsRead=sizes.rowsRead;
   }catch(error){row.objectSizesUnavailable=true;row.sizeReason=diagnostic(error);}
  }
  results.push(row);
 }
 return results;
}
export function reportCapacity(rows){
 const lines=['## D1 capacity (free-tier reference)','| Database | Bytes | Remaining | State |','|---|---:|---:|---|'];
 for(const row of rows){
  lines.push('| '+row.name+' | '+row.bytes+' | '+row.remaining+' | '+row.state+' |');
  if(row.inventoryUnavailable)lines.push('',row.name+': schema inventory unavailable. '+row.schemaReason);
  if(row.objects){
   lines.push('',row.name+' schema (tables and indexes): '+row.objects.map(o=>o.name+' ('+o.type+')').join(', '));
   lines.push('Schema rows read: '+(row.schemaRowsRead??'unknown'));
  }
  if(row.objectSizesUnavailable)lines.push('Per-object bytes unavailable; dbstat unsupported or incomplete. No estimated table sizes substituted. '+row.sizeReason);
  if(row.objectSizes){
   lines.push('Object sizes (table/index b-tree pages, not total file size):');
   for(const o of row.objectSizes)lines.push('- '+o.name+': '+o.bytes+' bytes');
   lines.push('Size-query rows read: '+(row.sizeRowsRead??'unknown'));
  }
 }
 return lines.join('\n');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 auditCapacity(process.env,fetch,{inventory:process.argv.includes('--inventory')}).then(rows=>{
  const report=reportCapacity(rows);console.log(report);
  if(process.env.GITHUB_STEP_SUMMARY)appendFileSync(process.env.GITHUB_STEP_SUMMARY,report+'\n');
  if(rows.some(r=>r.state!=='ok')){console.warn('::warning::D1 capacity threshold crossed; inspect the job summary');process.exitCode=2;}
 }).catch(()=>{console.error('D1_CAPACITY_UNAVAILABLE: metadata or permissions incomplete');process.exitCode=1;});
}
