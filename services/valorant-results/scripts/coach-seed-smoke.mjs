// Dedicated pre-seed smoke only. All D1 access is SELECT in the compiled
// benchmark Worker. No resource updates except creation of the two named
// isolated Workers and their own workers.dev endpoints. No seed writes.
import {randomBytes,createHash} from 'node:crypto';
import {build} from 'esbuild';
import {setTimeout as sleep} from 'node:timers/promises';
import {compileWorkerSource,readClient} from './coach-deployed-rehearsal.mjs';
import {check,hash,accountBudget} from './coach-seed-prefix.mjs';
const NAMES={light:'keso-coach-rehearsal-light-950',load:'keso-coach-rehearsal-load-950'};
const DB={PRIMARY:'keso-coach-rehearsal-primary-950',ARCHIVE:'keso-coach-rehearsal-archive-950'};
// Collect the exact indexed read-only CTE variants from the real report
// function. The generic guard still denies WITH/DML; only these exact,
// parameterized SELECT templates are admitted.
export async function smokeReadTemplates(){
 const {readCoachIndexedRows}=await import('../src/coach-report-storage.ts');
 const templates=[];
 for(const ids of [['fixture'],['fixture-a','fixture-b']]){
  await readCoachIndexedRows({prepare(sql){
   check(/^WITH c0 AS \(SELECT match_id,ended_at FROM /i.test(sql)&&/\)\s*SELECT r\.match_id,r\.ended_at,/i.test(sql)&&/ORDER BY c\.ended_at DESC,c\.match_id DESC$/i.test(sql)&&!/[;]/.test(sql)&&!/\b(INSERT|UPDATE|DELETE|REPLACE|DROP|ALTER|CREATE|ATTACH|DETACH|PRAGMA|VACUUM)\b/i.test(sql),'SMOKE_CTE_TEMPLATE_NOT_READ_ONLY');
   templates.push(sql);
   return {bind(){return {async all(){return {results:[]};}}}};
  }},ids);
 }
 check(templates.length===2&&new Set(templates).size===2,'SMOKE_CTE_TEMPLATE_COUNT');
 return templates;
}
export function smokeSqlAllowed(sql,templates){
 return typeof sql==='string'&&(!sql.includes(';')&&/^SELECT\b/i.test(sql.trim())||templates.includes(sql));
}
export async function compileSmokeSource(sourceEntry){
 const compiled=compileWorkerSource(sourceEntry),anchor='const wrap=(db,replace=false,auth=false)=>({prepare(sql){';
 check(compiled.split(anchor).length===2,'SMOKE_SOURCE_ANCHOR');
 const templates=await smokeReadTemplates();
 return compiled.replace(anchor,anchor+'\n  if(!('+smokeSqlAllowed.toString()+')(sql,'+JSON.stringify(templates)+'))throw Error("read-only benchmark SQL required");');
}
export async function runSmoke({state,op,sourceEntry,record,save,verifyBefore,budget}){
 check(process.env.COACH_SMOKE_AUTH==='950-SMOKE-ONLY','SMOKE_NOT_AUTHORIZED');
 check(state.status==='creating'||state.status==='seeding','SMOKE_STATE_INVALID');
 const b=await budget(),safety=accountBudget({day:b.day,initialDay:b.day,observed:b.writes,baseline:b.writes,confirmedActualNew:0,pendingReserved:0,seedPriorActualToday:b.seedWrites,chargedNew:0,cost:0,reads:b.reads,paceProjection:b.paceProjection});
 record({type:'smoke-budget',scope:'non-judgment',budget:b,safety});check(b.reads<=1800000&&safety.ok,'SMOKE_SHARED_HEADROOM');
 await verifyBefore();
 const base='https://api.cloudflare.com/client/v4/accounts/'+op.account;
 const headers={Authorization:'Bearer '+op.token};
 const telemetryHeaders={Authorization:'Bearer '+(process.env.CLOUDFLARE_OBSERVABILITY_TOKEN||op.token)};
 async function api(path,method='GET',body,form){
  const auth=path==='/workers/observability/telemetry/query'?telemetryHeaders:headers;
  const r=await fetch(base+path,{method,headers:form?auth:{...auth,'Content-Type':'application/json'},body:form??(body===undefined?undefined:JSON.stringify(body)),redirect:'error',signal:AbortSignal.timeout(30000)});
  record({type:'smoke-api',scope:'non-judgment',method,path:path.replace(/[a-f0-9-]{36}/gi,'[id]'),status:r.status});
  check(r.ok,'SMOKE_HTTP_'+r.status);
  const j=await r.json();check(j.success===true,'SMOKE_API_REJECTED');return j;
 }
 const guarded=await compileSmokeSource(sourceEntry);
 const module=(await build({stdin:{contents:guarded,resolveDir:process.cwd(),loader:'ts'},bundle:true,write:false,format:'esm',platform:'browser'})).outputFiles[0].text;
 const moduleHash=createHash('sha256').update(module).digest('hex');
 const sub=(await api('/workers/subdomain')).result?.subdomain;
 check(/^[a-z0-9-]+$/.test(sub??''),'SMOKE_SUBDOMAIN_INVALID');
 async function attest(roles){
  const [ds,ws]=await Promise.all([api('/d1/database?per_page=100'),api('/workers/scripts')]);
  check(ds.result.length<100&&ws.result.length<100&&(ds.result_info?.total_pages??1)===1&&(ws.result_info?.total_pages??1)===1,'SMOKE_INVENTORY_INCOMPLETE');
  const map=new Map(ds.result.map(x=>[x.name,x.uuid]));
  check(Object.entries(DB).every(([k,n])=>map.get(n)===state.ids[k])&&state.protectedIds.every(id=>ds.result.some(x=>x.uuid===id)),'SMOKE_D1_ID_CHANGED');
  check(Object.values(state.ids).every(id=>!state.protectedIds.includes(id))&&state.ids.PRIMARY!==state.ids.ARCHIVE,'SMOKE_D1_OVERLAP');
  const allowed=[...Object.keys(state.originalSettings),...roles.map(k=>NAMES[k])];
  check(ws.result.length===allowed.length&&ws.result.every(x=>allowed.includes(x.id)),'SMOKE_WORKER_NAME_COLLISION');
  const hashes={};
  for(const w of ws.result){
   check(/^[a-zA-Z0-9_-]+$/.test(w.id),'SMOKE_BAD_NAME');
   const s=(await api('/workers/scripts/'+w.id+'/settings')).result;
   check(Array.isArray(s.bindings),'SMOKE_BINDINGS_MISSING');
   if(Object.hasOwn(state.originalSettings,w.id)){
    check(hash(s)===state.originalSettings[w.id].hash&&!s.bindings.some(b=>b.type==='d1'&&Object.values(state.ids).includes(b.id)),'SMOKE_EXISTING_WORKER_CHANGED');
   }else{
    const role=Object.keys(NAMES).find(k=>NAMES[k]===w.id);
    check(s.bindings.length===4&&Object.entries(state.ids).every(([name,id])=>s.bindings.some(x=>x.name===name&&x.type==='d1'&&x.id===id))&&s.bindings.some(x=>x.name==='BENCH_GATE'&&x.type==='secret_text')&&s.bindings.some(x=>x.name==='BENCH_ROLE'&&x.type==='plain_text'&&x.text===role),'SMOKE_BINDING_MISMATCH');
    hashes[w.id]=hash(s);
   }
  }
  return hashes;
 }
 // A retry must resume the exact existing isolated Workers, not overwrite
 // an arbitrary name or discard the failed-run state. Verify CPU query
 // permission before any Worker PUT or invocation.
 const retry=Boolean(state.smoke);
 const roles=retry?['light','load']:[];
 const priorHashes=await attest(roles);
 if(retry){
  check(['created','telemetry-incomplete','background-failed'].includes(state.smoke.status)&&state.smoke.roles?.length===2&&Object.keys(state.smoke.settings??{}).length===2&&Object.values(NAMES).every(n=>priorHashes[n]===state.smoke.settings[n]),'SMOKE_RETRY_STATE_MISMATCH');
 }
 const now=Date.now();
 for(const name of Object.values(NAMES)){
  const probe=await api('/workers/observability/telemetry/query','POST',{queryId:'coach-950-permission-'+randomBytes(8).toString('hex'),dry:true,view:'invocations',limit:1,timeframe:{from:now-120000,to:now},parameters:{datasets:['cloudflare-workers'],filters:[{key:'$metadata.service',operation:'eq',type:'string',value:name}]}});
  check(probe.result?.run?.dry===true,'SMOKE_TELEMETRY_DRY_NOT_CONFIRMED');
 }
 record({type:'smoke-telemetry-preflight',scope:'non-judgment',authorized:true,workers:2});
 state.smoke={status:retry?'updating':'creating',moduleHash,roles,settings:priorHashes,updated:[]};
 save(op.state,state);
 for(const [role,name] of Object.entries(NAMES)){
  const beforeHashes=await attest(state.smoke.roles);
  check(Object.keys(state.smoke.settings).every(n=>beforeHashes[n]===state.smoke.settings[n]),'SMOKE_WORKER_CHANGED_BEFORE_PUT');
  const form=new FormData();
  const bindings=Object.entries(state.ids).map(([name,id])=>({type:'d1',name,id}));
  bindings.push({type:'secret_text',name:'BENCH_GATE',text:state.gate},{type:'plain_text',name:'BENCH_ROLE',text:role});
  const metadata={main_module:'worker.mjs',compatibility_date:'2026-10-24',bindings,observability:{enabled:true,logs:{enabled:true,invocation_logs:true,head_sampling_rate:1}}};
  form.set('metadata',new Blob([JSON.stringify(metadata)],{type:'application/json'}),'metadata.json');
  form.set('worker.mjs',new Blob([module],{type:'application/javascript+module'}),'worker.mjs');
  await api('/workers/scripts/'+name,'PUT',undefined,form);
  if(!retry){state.smoke.roles.push(role);save(op.state,state);await api('/workers/scripts/'+name+'/subdomain','POST',{enabled:true,previews_enabled:false});}
  state.smoke.settings=await attest(state.smoke.roles);state.smoke.updated.push(role);save(op.state,state);
 }
 state.smoke.status='created';save(op.state,state);
 record({type:'smoke-provision',scope:'non-judgment',workers:2,created:retry?0:2,updated:retry?2:0,dedicatedIdsDistinct:true,originalWorkersUnchanged:true,seedWrites:0,moduleHash});
 const runId='smoke-'+randomBytes(8).toString('hex'),attempts=[];
 const start=Date.now();
 async function invoke(role,size,mode,session,kind,{gate=true,method='GET',route=null}={}){
  const id=runId+'-'+(attempts.length+1),u=new URL('https://'+NAMES[role]+'.'+sub+'.workers.dev/');
  for(const [k,v] of Object.entries({count:String(size),mode,trial:id}))u.searchParams.set(k,v);
  const h={'X-Bench-Session':'Bearer '+session};
  if(gate)h.Authorization='Bearer '+state.gate;if(route)h['X-Bench-Access-Route']=route;
  const entry={type:'smoke-attempt',scope:'non-judgment',id,role,size,mode,kind,method};
  attempts.push(entry);
  const t=Date.now();
  try{
   const r=await fetch(u,{method,headers:h,cache:'no-store',redirect:'error',signal:AbortSignal.timeout(15000)});
   const body=await r.arrayBuffer();
   entry.status=r.status;entry.responseHash=createHash('sha256').update(Buffer.from(body)).digest('hex');
   entry.rowsRead=Number(r.headers.get('X-Bench-Rows')??0);
   return new Response(body.byteLength?body:null,{status:r.status,headers:r.headers});
  }catch(e){entry.error=e?.name??'Error';throw e;}
  finally{entry.wallMs=Date.now()-t;record(entry);}
 }
 const tok='a'.repeat(48),auth={Authorization:'Bearer '+tok};
 check((await invoke('light',250,'auth',tok,'security',{gate:false})).status===404,'SMOKE_NO_GATE');
 check([401,403].includes((await invoke('light',250,'auth','c'.repeat(48),'security')).status),'SMOKE_INVALID_TOKEN');
 check([401,403].includes((await invoke('light',250,'auth','b'.repeat(48),'security')).status),'SMOKE_CROSS_OWNER');
 check((await invoke('light',250,'auth',tok,'security',{method:'POST'})).status===405,'SMOKE_POST_ALLOWED');
 check((await invoke('light',250,'auth',tok,'auth')).ok,'SMOKE_AUTH_FAILED');
 const route='/api/kp/coach/report/section?section=rounds';
 let faults=0,denied=false,stale=false,attemptKind='prime',transportCalls=0;
 const client=readClient()('',async(path,opts)=>{
  transportCalls++;
  const u=new URL(path,'https://fixture.invalid'),access=u.pathname.endsWith('/read-access');
  const r=await invoke('light',250,access?'read-access':'section-rounds',denied&&access?'c'.repeat(48):tok,access?'reauthorize':attemptKind,{method:opts.method??'GET',route:access?u.searchParams.get('route'):null});
  // Deliberate transport injection AFTER a real HTTP invocation. It is not
  // a claim of a Cloudflare failure or an acceptance trial.
  if(!access&&faults>0){faults--;return Response.json({error:'synthetic smoke transport 503'},{status:503});}
  return r;
 },()=>tok,()=>{stale=true;},()=>({}));
 const original=await client(route,{headers:auth});
 attemptKind='retry';faults=1;const recovered=await client(route,{headers:auth});
 check(hash(original)===hash(recovered),'SMOKE_RETRY_MISMATCH');
 attemptKind='fallback';faults=2;stale=false;const fallback=await client(route,{headers:auth});
 check(stale&&hash(original)===hash(fallback),'SMOKE_FALLBACK_MISMATCH');
 faults=2;denied=true;let refused=false;try{await client(route,{headers:auth});}catch(e){refused=[401,403].includes(e.status);}
 check(refused,'SMOKE_REAUTH_DENIAL_FAILED');
 denied=false;faults=0;attemptKind='post';const before=transportCalls;let postDenied=false;
 try{await client(route,{method:'POST',headers:auth});}catch(e){postDenied=e.status===405;}
 check(postDenied&&transportCalls-before===1,'SMOKE_POST_RESENT');
 const load=await invoke('load',250,'report',tok,'background');
 record({type:'smoke-recovery',scope:'non-judgment',syntheticTransportFaults:true,retryMatch:true,fallbackMatch:true,reauthDenial:true,postNonRetry:true,backgroundStatus:load.status});
 // Read-only dry query; wait for ingestion and match every invocation ID.
 // Never print raw Cloudflare logs, URL or request headers.
 const seen=new Map();
 for(let k=0;k<6&&seen.size<attempts.length;k++){
  if(k)await sleep(10000);
  for(const [role,name] of Object.entries(NAMES)){
   const j=await api('/workers/observability/telemetry/query','POST',{queryId:runId+'-'+role+'-'+k,dry:true,view:'invocations',limit:100,timeframe:{from:start-1000,to:Date.now()+1000},parameters:{datasets:['cloudflare-workers'],filters:[{key:'$metadata.service',operation:'eq',type:'string',value:name}]}});
   for(const entries of Object.values(j.result?.invocations??{})){
    if(!Array.isArray(entries))continue;
    const id=JSON.stringify(entries).match(new RegExp(runId+'-\\d+'))?.[0];
    const a=attempts.find(x=>x.id===id&&x.role===role);
    const w=entries.map(x=>x.$workers).find(x=>Number.isFinite(x?.cpuTimeMs)&&typeof x?.outcome==='string');
    if(!a||!w||seen.has(id))continue;
    const phase=[],d1=[];
    for(const event of entries){
     const message=event.$metadata?.message??event.source?.message??event.source;
     if(typeof message!=='string')continue;
     for(const [prefix,target] of [['COACH_PHASE ',phase],['COACH_D1 ',d1]])if(message.startsWith(prefix)){
      try{const v=JSON.parse(message.slice(prefix.length));if(v.trial===id)target.push(prefix==='COACH_PHASE '?{phase:v.phase,timestamp:event.timestamp}:{auth:v.auth,rowsRead:v.rowsRead,rowsWritten:v.rowsWritten,sqlMs:v.sqlMs,timestamp:event.timestamp});}catch{}
     }
    }
    seen.set(id,{cpuMs:w.cpuTimeMs,outcome:w.outcome});
    record({type:'smoke-invocation',scope:'non-judgment',id,role,cpuMs:w.cpuTimeMs,outcome:w.outcome,phases:phase,d1});
   }
  }
 }
 const missing=attempts.filter(x=>!seen.has(x.id)).map(x=>x.id);
 state.smoke.settings=await attest(['light','load']);
 state.smoke.status=missing.length?'telemetry-incomplete':load.ok?'smoke-complete':'background-failed';save(op.state,state);
 record({type:'smoke-summary',scope:'non-judgment',attempts:attempts.length,telemetryMatched:seen.size,missing,seedWrites:0,finalBudget:await budget(),verdict:'not-acceptance'});
 check(missing.length===0,'SMOKE_INVOCATION_EVIDENCE_MISSING');
 check(load.ok,'SMOKE_BACKGROUND_REPORT_FAILED');
}
