import test from 'node:test';
import assert from 'node:assert/strict';
import {auditCapacity,capacityState,reportCapacity} from './d1-capacity-inventory.mjs';
const env={CLOUDFLARE_ACCOUNT_ID:'a'.repeat(32),CLOUDFLARE_API_TOKEN:'secret'};
const play='bf23ab40-814f-4626-9e0b-36739ac41750';
const archive='aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
function mock({size=466972672,unsupported=false,missing=false,duplicate=false}={}){
 const calls=[];
 const request=async(url,options)=>{
  calls.push({url,options});
  let result;
  if(url.includes('?'))result=[...(!missing?[{uuid:play,name:'keso-play'}]:[]),{uuid:archive,name:'keso-coach-position-archive'},...(duplicate?[{uuid:archive,name:'dup'}]:[])];
  else if(url.endsWith('/query')){
   const sql=JSON.parse(options.body).sql;
   assert.match(sql,/^(SELECT |PRAGMA table_info)/);assert.doesNotMatch(sql,/\b(?:UPDATE|INSERT|DELETE|DROP|ALTER|COUNT)\b/i);
   if(sql.startsWith('PRAGMA'))return {ok:false,status:403};
   if(sql.includes('dbstat')&&unsupported)return {ok:false,status:400};
   result=[{success:true,results:sql.includes('dbstat')?[{name:'sample',bytes:4096}]:[{name:'sample',type:'table'}],meta:{rows_read:1}}];
  }else {const uuid=url.split('/').at(-1);result={uuid,file_size:uuid===play?size:10};}
  return {ok:true,json:async()=>({success:true,result})};
 };
 return {calls,request};
}
test('exact free-tier thresholds and invalid telemetry',()=>{
 for(const [n,s] of [[0,'ok'],[449999999,'ok'],[450000000,'warning'],[475000000,'critical'],[500000000,'full']])assert.equal(capacityState(n),s);
 for(const n of [null,NaN,-1,'0'])assert.throws(()=>capacityState(n));
});
test('hourly audit is metadata-only and reports remaining bytes',async()=>{
 const m=mock();const rows=await auditCapacity(env,m.request);
 assert.equal(rows[0].remaining,33027328);assert.equal(rows[0].state,'warning');
 assert.equal(m.calls.length,3);assert.ok(m.calls.every(c=>c.options.method==='GET'));
 assert.doesNotMatch(reportCapacity(rows),/secret|bf23ab40/);
});
test('manual inventory runs bounded read-only SQL and reports unavailable sizes honestly',async()=>{
 const m=mock({unsupported:true});const rows=await auditCapacity(env,m.request,{inventory:true});
 assert.equal(rows[0].objectSizesUnavailable,true);assert.equal(rows[0].objects[0].name,'sample');
 assert.match(reportCapacity(rows),/Per-object bytes unavailable/);
 assert.equal(m.calls.filter(c=>c.options.method==='POST').length,5);assert.equal(rows[0].profile.errors,1);
});
test('supported dbstat reports bytes and rows read without payloads',async()=>{
 const m=mock();const rows=await auditCapacity(env,m.request,{inventory:true});
 assert.deepEqual(rows[0].objectSizes,[{name:'sample',bytes:4096}]);assert.equal(rows[0].sizeRowsRead,1);
});
test('missing production DB, duplicate IDs, bad size and absent credentials fail closed',async()=>{
 for(const options of [{missing:true},{duplicate:true},{size:null}])await assert.rejects(auditCapacity(env,mock(options).request));
 await assert.rejects(auditCapacity({},async()=>{throw Error('network not allowed');}),/credentials/);
});
test('large schemas and independent size probes keep bounded diagnostics',async()=>{
 for(const count of [201,1001,0]){
  const m=mock();
  const [row]=await auditCapacity(env,async(url,options)=>{
   if(options.body?.includes('sqlite_schema')){
    assert.match(options.body,/LIMIT 1001/);
    if(!count)return {ok:false,status:403};
    return {ok:true,json:async()=>({success:true,result:[{success:true,results:Array.from({length:count},(_,n)=>({type:'table',name:'t'+n}))}]})};
   }
   return m.request(url,options);
  },{inventory:true});
  if(count===201)assert.equal(row.objects.length,201);
  else assert.equal(row.schemaReason,count?'more than 1000 objects':'HTTP 403');
  assert.equal(row.objectSizes[0].bytes,4096);
 }
});
import {DatabaseSync} from 'node:sqlite';
import {sampleSQL,sampleTables} from './d1-capacity-inventory.mjs';
test('bounded endpoints deduplicate overlap and exclude all data values',async()=>{
 const db=new DatabaseSync(':memory:');
 db.exec('CREATE TABLE demo (value TEXT,other BLOB)');
 const run=()=>db.prepare(sampleSQL('demo',['value','other'])).get();
 assert.equal(run().sampled,0);
 const insert=db.prepare('INSERT INTO demo VALUES (?,NULL)');
 insert.run('秘密');
 assert.deepEqual({...run()},{sampled:1,payload:6,largest:6,span:1});
 for(let i=0;i<120;i++)insert.run('secret');
 assert.deepEqual({...run()},{sampled:64,payload:384,largest:6,span:121});
 const profile=await sampleTables([{name:'demo',type:'table'}],async sql=>({rows:db.prepare(sql).all(),rowsRead:5}));
 assert.equal(profile.samples[0].sampled,64);
 assert.equal(profile.reads,10);
 assert.doesNotMatch(JSON.stringify(profile),/secret|秘密/);
 let calls=0; db.function('probe',value=>{calls++;return value.length});
 db.prepare(sampleSQL('demo',['value']).replaceAll('length(', 'probe(')).get();
 assert.equal(calls,64);
 db.close();
});
test('reject injection and shadowed rowids; bound API failures',async()=>{
 assert.throws(()=>sampleSQL('x";',['column']));
 assert.throws(()=>sampleSQL('x',['_rowid_']));
 assert.throws(()=>sampleSQL('x',['a";']));
 const profile=await sampleTables(Array.from({length:100},(_,i)=>({type:'table',name:'t'+i})),async()=>{throw Error('secret')});
 assert.ok(profile.errors<=12&&profile.errors>=10);
 assert.doesNotMatch(JSON.stringify(profile),/secret/);
});
