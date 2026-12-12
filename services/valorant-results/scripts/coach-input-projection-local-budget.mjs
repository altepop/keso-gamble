// Pure/local diagnostic helpers; no production/remote operations.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {SCHEMA_SQL,hash} from './coach-seed-prefix.mjs';
// With fixed order and nonnegative row lengths, taking the longest feasible
// prefix minimizes the number of pages. JSON array framing is exact.
export function planOrderedPages(rowBytes,maxBytes=262144,maxRows=18){
 assert.ok(Array.isArray(rowBytes)&&rowBytes.length>0&&Number.isSafeInteger(maxBytes)&&maxBytes>=2&&Number.isSafeInteger(maxRows)&&maxRows>=1);
 const sizes=[];let n=0,b=2,maxPageBytes=0;
 for(const size of rowBytes){
  assert.ok(Number.isSafeInteger(size)&&size>=1&&size+2<=maxBytes,'Single row exceeds input bound');
  if(n===maxRows||b+size+(n?1:0)>maxBytes){sizes.push(n);maxPageBytes=Math.max(maxPageBytes,b);n=0;b=2;}
  b+=size+(n?1:0);n++;
 }
 if(n){sizes.push(n);maxPageBytes=Math.max(maxPageBytes,b);}
 return {sizes,maxPageBytes,totalRowBytes:rowBytes.reduce((a,b)=>a+b,0)};
}
// Independent meter wraps every D1 statement (including snapshot PRAGMA and
// oracle calls). Do not use first() which discards D1 query metadata.
export function measureD1(db,meter){
 const wrapped=new WeakMap();
 function count(r){
  assert.ok(r.success===true&&Number.isSafeInteger(r.meta?.rows_read)&&r.meta.rows_read>=0&&Number.isSafeInteger(r.meta?.rows_written)&&r.meta.rows_written>=0,'Missing D1 metadata');
  const c=meter.byPhase[meter.phase]??={reads:0,writes:0,queries:0};
  c.reads+=r.meta.rows_read;c.writes+=r.meta.rows_written;c.queries++;
  return r;
 }
 function wrap(q){
  const w={bind:(...params)=>wrap(q.bind(...params)),all:async()=>count(await q.all()),run:async()=>count(await q.run()),first:async(col)=>{const r=count(await q.all()),row=r.results[0]??null;return col&&row?row[col]:row;}};
  wrapped.set(w,q);return w;
 }
 return {prepare:sql=>wrap(db.prepare(sql)),batch:async qs=>(await db.batch(qs.map(q=>{assert.ok(wrapped.has(q));return wrapped.get(q);}))).map(count)};
}
// One full pass, without COUNT scans. Compare exact old snapshot format.
export async function scanSnapshotOnce(db){
 const select=async(sql,args=[])=>(await db.prepare(sql).bind(...args).all()).results;
 const schema=await select(SCHEMA_SQL),tables=[];
 const ident=x=>{assert.match(x,/^[a-zA-Z0-9_]+$/);return '"'+x+'"';};
 for(const t of schema.filter(x=>x.type==='table')){
  const name=ident(t.name),info=await select('PRAGMA table_info('+name+')'),columns=info.map(x=>x.name).sort(),key=info.filter(x=>x.pk>0).sort((a,b)=>a.pk-b.pk).map(x=>x.name);
  if(!key.length&&['bench_full_rosters','bench_full_rounds'].includes(t.name))key.push('match_id');
  assert.ok(key.length>0&&key.every(x=>columns.includes(x)));
  const pkh=createHash('sha256'),datah=createHash('sha256'),ks=key.map(ident).join(','),cs=columns.map(ident).join(',');
  const limit=/report_sections|round_detail_bodies/.test(t.name)?1:/archived_positions|evidence|rosters|round_events|full_rounds|owner_pages|rollup_bodies/.test(t.name)?8:32;
  let last=null,n=0;
  for(;;){
   const rows=await select('SELECT '+cs+' FROM '+name+(last?' WHERE ('+ks+') > ('+key.map(()=>'?').join(',')+')':'')+' ORDER BY '+ks+' LIMIT '+limit,last??[]);
   assert.ok(rows.length<=limit);
   for(const row of rows){
    const pk=key.map(c=>row[c]);assert.ok(pk.every(x=>x!==null)&&(!last||JSON.stringify(pk)!==JSON.stringify(last)));
    assert.equal(Object.keys(row).length,columns.length);assert.ok(columns.every(c=>Object.hasOwn(row,c)));
    pkh.update(JSON.stringify(pk)+'\n');datah.update(JSON.stringify(columns.map(c=>row[c]))+'\n');last=pk;n++;
   }
   assert.ok(n<=100000);if(rows.length<limit)break;
  }
  tables.push({name:t.name,count:n,pkHash:pkh.digest('hex'),contentHash:datah.digest('hex')});
 }
 return {schemaHash:hash(schema.map(x=>[x.type,x.name,x.tbl_name,x.sql])),tables};
}
