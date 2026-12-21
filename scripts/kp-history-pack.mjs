// Only snapshot representation is mutable. No schema, live-state or ledger writes.
import {gzipSync} from 'node:zlib';
import {pathToFileURL} from 'node:url';
import {readSnapshot} from '../services/valorant-results/src/kp-snapshot.ts';
const db='bf23ab40-814f-4626-9e0b-36739ac41750';
const marker='{"_kpGzipV1":"';
const len=s=>Buffer.byteLength(s);
class Stop extends Error {}
const assert=(ok,what)=>{if(!ok)throw new Stop(what)};
export async function pack(raw,race){
 const size=len(raw);
 if(size<4096||size>500000||raw.startsWith(marker)||!raw.startsWith('{'))return null;
 const state=JSON.parse(raw);
 assert(!Object.hasOwn(state,'_kpGzipV1'),'reserved member');
 // stock-market.ts uses json_each on race settlements. Keep the exact SQL projection.
 const packed=JSON.stringify({_kpGzipV1:gzipSync(raw,{level:6}).toString('base64'),size,
  ...(race&&Object.hasOwn(state,'raceBets')?{raceBets:state.raceBets}:{})});
 if(len(packed)>size*0.85)return null;
 assert(await readSnapshot(packed)===raw,'round trip');
 return packed;
}
export async function processHistory(query,{apply=false,limit=32,after=0}={}){
 assert(Number.isSafeInteger(limit)&&limit>=1&&limit<=6000&&Number.isSafeInteger(after)&&after>=0,'range');
 const stats={scanned:0,eligible:0,written:0,originalBytes:0,packedBytes:0,after};
 const triggers=await query("SELECT sql FROM sqlite_schema WHERE type='trigger' AND tbl_name='kp_operations' LIMIT 101",[]);
 assert(triggers.length>0&&triggers.length<=100&&triggers.every(t=>/\bINSERT\s+ON\s+[`"\[]?kp_operations\b/i.test(t.sql)&&!/\bUPDATE\b[^;]*?\bON\s+kp_operations\b/i.test(t.sql)),'unknown operation triggers');
 const end=(await query('SELECT max(rowid) AS last FROM kp_operations',[]))[0].last??0;
 assert(Number.isSafeInteger(end)&&end>=0,'end');
 let batchSize=1;
 while(stats.after<end&&stats.scanned<limit){
  const rows=await query("SELECT rowid AS rid,state,substr(lower(id),1,12)='race-settle:' AS race FROM kp_operations WHERE rowid>? AND rowid<=? ORDER BY rowid LIMIT ?",[stats.after,end,Math.min(batchSize,limit-stats.scanned)]);
  assert(rows.length>0,'empty range');
  const updates=[];
  let cursor=stats.after;
  for(const {rid,state,race} of rows){
   assert(Number.isSafeInteger(rid)&&rid>cursor&&rid<=end&&typeof state==='string'&&(race===0||race===1),'invalid snapshot');
   cursor=rid;
   const packed=await pack(state,race);
   if(!packed)continue;
   updates.push({rid,state,packed});
   stats.eligible++;stats.originalBytes+=len(state);stats.packedBytes+=len(packed);
  }
  if(apply&&updates.length){
   // Compare every original string in the indexed update. RETURNING verifies
   // the representation D1 stored without a second mutable lookup.
   const cases=updates.map(()=> 'WHEN ? THEN ?').join(' ');
   const sql='UPDATE kp_operations SET state=CASE rowid '+cases+' END WHERE rowid IN ('+
    updates.map(()=>'?').join(',')+') AND state=CASE rowid '+cases+' END RETURNING rowid AS rid,state';
   const saved=await query(sql,[...updates.flatMap(x=>[x.rid,x.packed]),...updates.map(x=>x.rid),...updates.flatMap(x=>[x.rid,x.state])]);
   assert(saved.length===updates.length,'concurrent change');
   for(const u of updates){
    const stored=saved.find(x=>x.rid===u.rid)?.state;
    assert(stored===u.packed&&await readSnapshot(stored)===u.state,'stored mismatch');
    stats.written++;
   }
  }
  stats.after=cursor;stats.scanned+=rows.length;
  if(stats.scanned===1||Math.floor(stats.scanned/256)!==Math.floor((stats.scanned-rows.length)/256))console.log('KP_HISTORY_PROGRESS',JSON.stringify(stats));
  batchSize=8;
 }
 return {...stats,end};
}
export async function main(env){
 const account=env.CLOUDFLARE_ACCOUNT_ID,token=env.CLOUDFLARE_API_TOKEN;
 assert(env.GITHUB_REPOSITORY==='altepop/keso-gamble'&&env.GITHUB_REF==='refs/heads/main'&&
  ((env.GITHUB_EVENT_NAME==='workflow_dispatch'&&env.GITHUB_ACTOR==='altepop')||
   (env.GITHUB_EVENT_NAME==='schedule'&&env.KP_HISTORY_MODE==='recent')||
   (env.GITHUB_EVENT_NAME==='push'&&env.KP_HISTORY_MODE==='bootstrap'&&env.KP_BEFORE==='1a8db3993d917ac43cc411e655b828079a282a3b'))&&
  /^[a-f0-9]{32}$/i.test(account)&&token,'owner only');
 const mode=env.KP_HISTORY_MODE;
 assert(['preview','canary','pack','recent','bootstrap'].includes(mode),'mode');
 const root='https://api.cloudflare.com/client/v4/accounts/'+account+'/d1/database/'+db;
 let next=0,reads=0,writes=0,latestSize=null;
 async function api(body){
  await new Promise(r=>setTimeout(r,Math.max(0,next-Date.now())));
  next=Date.now()+350;
  const response=await fetch(root+(body?'/query':''),{method:body?'POST':'GET',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:body&&JSON.stringify(body),signal:AbortSignal.timeout(30000)});
  assert(response.ok,'HTTP '+response.status);
  const result=await response.json();
  assert(result.success===true,'D1 rejected');
  return result.result;
 }
 const query=async(sql,params)=>{
  const result=await api({sql,params});
  assert(result.length===1&&result[0].success===true&&Array.isArray(result[0].results),'unexpected D1 response');
  const meta=result[0].meta;
  if(Number.isSafeInteger(meta?.rows_read))reads+=meta.rows_read;
  if(Number.isSafeInteger(meta?.rows_written))writes+=meta.rows_written;
  if(Number.isSafeInteger(meta?.size_after))latestSize=meta.size_after;
  assert(reads<=50000&&writes<=20000,'maintenance budget');
  return result[0].results;
 };
 const before=await api();
 assert(before.uuid===db&&before.name==='valorant-results','identity');
 console.log('KP_HISTORY_START',mode,new Date().toISOString(),before.file_size);
 let after=0,first=null;
 if(mode==='recent'){
  // Narrow rowid tail only. No scan of already archived history.
  const tail=await query('SELECT min(rid) AS first FROM (SELECT rowid AS rid FROM kp_operations ORDER BY rowid DESC LIMIT 256)',[]);
  after=Math.max(0,(tail[0].first??1)-1);
 }
 const bulk=mode==='pack'||mode==='bootstrap';
 if(bulk){
  const trial=await processHistory(query,{limit:32});
  console.log('KP_HISTORY_PREVIEW',JSON.stringify(trial));
  const original=await query('SELECT rowid AS rid,state FROM kp_operations ORDER BY rowid LIMIT 10',[]);
  const canary=await processHistory(query,{apply:true,limit:10});
  console.log('KP_HISTORY_CANARY',JSON.stringify(canary));
  // Independent readback of all canary rows, including on a resumed run.
  const check=await query('SELECT rowid AS rid,state FROM kp_operations ORDER BY rowid LIMIT 10',[]);
  assert(check.length===canary.scanned&&check.length===original.length,'canary count');
  for(const [i,row] of check.entries())
   assert(row.rid===original[i].rid&&await readSnapshot(row.state)===await readSnapshot(original[i].state),'canary verification');
  first=canary;
  after=canary.after;
 }
 const stats=await processHistory(query,{apply:mode!=='preview',after,limit:bulk?5990:mode==='recent'?256:mode==='canary'?10:32});
 if(first)for(const key of ['scanned','eligible','written','originalBytes','packedBytes'])stats[key]+=first[key];
 console.log('KP_HISTORY_RESULT',JSON.stringify({mode,...stats,reportedReads:reads,reportedWrites:writes,latestSize,before:before.file_size,afterFileBytes:(await api()).file_size}));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 main(process.env).catch(e=>{console.error('KP_HISTORY_STOP',e instanceof Stop?e.message:'validation or request failure');process.exitCode=1});
}
