// #950 isolated-only deployment/measurement. No automatic entry point.
// Invoked by the explicit approved operator path in rehearse-position-archive.mjs.
// Never use runGuard(): it can write the production optional-mode setting.
import {createHash,randomBytes} from 'node:crypto';
import {readFileSync,writeFileSync,appendFileSync,existsSync,statSync} from 'node:fs';
import {resolve,relative} from 'node:path';
import {build} from 'esbuild';
import {gqlQuery,dailyAnalyticsCoverage,sumDailyRows,sumDailyWrittenRows} from '../../../scripts/d1-daily-guard.mjs';
const DB_NAMES={PRIMARY:'keso-coach-rehearsal-primary-950',ARCHIVE:'keso-coach-rehearsal-archive-950'};
const WORKERS={light:'keso-coach-rehearsal-light-950',load:'keso-coach-rehearsal-load-950'};
const FIXTURE='e1eb46c97ae9de05faa943c56de283c3ee548b43962f7685dc60d58a9c4df4e0';
const uuid=/^[a-f0-9-]{36}$/i;
const digest=x=>createHash('sha256').update(typeof x==='string'?x:JSON.stringify(x)).digest('hex');
function safeAssert(ok,label){if(!ok)throw Error(label);}
function replaceExact(s,a,b){safeAssert(s.split(a).length===2,'Worker source anchor changed');return s.replace(a,b);}
export function validateOperator(env=process.env){
 safeAssert(env.COACH_DEPLOYED_REHEARSAL==='950-EXPLICITLY-APPROVED','No explicit operator authorization');
 safeAssert(['dashboard-free','billing-read'].includes(env.COACH_FREE_CONFIRMATION),'Free-plan confirmation absent');
 safeAssert(/^[a-f0-9]{32}$/i.test(env.CLOUDFLARE_ACCOUNT_ID??'')&&env.CLOUDFLARE_API_TOKEN,'Existing Cloudflare credentials unavailable');
 const state=resolve(env.COACH_DEPLOYED_STATE??'');
 const output=resolve(env.COACH_DEPLOYED_OUTPUT??'');
 for(const path of [state,output]){
  const rel=relative(resolve('..','..'),path);
  safeAssert(rel.startsWith('..')&&path!==resolve('..','..'),'State and evidence must be outside repository');
 }
 safeAssert(state!==output,'State and evidence must differ');
 return {state,output,account:env.CLOUDFLARE_ACCOUNT_ID,token:env.CLOUDFLARE_API_TOKEN,confirmation:env.COACH_FREE_CONFIRMATION};
}
export function assertNewIds(ids,protectedIds){
 safeAssert(Object.keys(ids).length===2&&Object.keys(DB_NAMES).every(k=>uuid.test(ids[k]??'')),'Invalid dedicated IDs');
 safeAssert(ids.PRIMARY!==ids.ARCHIVE&&!Object.values(ids).some(x=>protectedIds.includes(x)),'D1 ID collision with existing database or binding');
}
export function compileWorkerSource(source){
 let s=replaceExact(source,"export default {async fetch(request,env){","export default {async fetch(request,env){\n if(request.headers.get('Authorization')!=='Bearer '+env.BENCH_GATE)return new Response(null,{status:404});\n if(request.method!=='GET')return new Response(null,{status:405});");
 s=replaceExact(s,"const url=new URL(request.url),count=Number(url.searchParams.get('count')),mode=url.searchParams.get('mode');","const url=new URL(request.url),count=Number(url.searchParams.get('count')),mode=url.searchParams.get('mode')??'';\n if(env.BENCH_ROLE==='load'?mode!=='report':!['auth','section-overview','section-rounds','section-round-detail','section-details','rollup','page','read-access'].includes(mode))return new Response(null,{status:404});");
 const start=s.indexOf(" const probe=request.headers.get('X-Bench-Probe');"),end=s.indexOf(' const wrap=',start);
 safeAssert(start>=0&&end>start,'Checkpoint source anchor changed');
 s=s.slice(0,start)+ " const probe=url.searchParams.get('trial');\n const mark=async phase=>{if(probe)console.log('COACH_PHASE '+JSON.stringify({trial:probe,phase}));};\n"+s.slice(end);
 s=replaceExact(s,"const r=await stmt.all();","const r=await stmt.all();\n    if(probe)console.log('COACH_D1 '+JSON.stringify({trial:probe,auth,rowsRead:r.meta.rows_read,rowsWritten:r.meta.rows_written,sqlMs:r.meta.timings?.sql_duration_ms??r.meta.duration??null}));\n    if(r.meta.rows_written!==0)throw Error('read-only benchmark violation');");
 s=replaceExact(s,"mode==='auth'||mode==='legacy-round-detail'","mode==='auth'||mode==='read-access'||mode==='legacy-round-detail'");
 s=replaceExact(s,"request.headers.get('Authorization')??''","request.headers.get('X-Bench-Session')??''");
 s=replaceExact(s,"const replay=new Map(),outputs=new Map();","const replay=new Map(),outputs=new Map(),receipts=new Map();");
 s=replaceExact(s,"const ids=session.identity.accounts.map(x=>x.puuid);","const ids=session.identity.accounts.map(x=>x.puuid);\n  if(!ids.length)return new Response(null,{status:403});\n  if(mode==='read-access'&&!['/api/kp/coach/report/section','/api/kp/coach/positions','/api/kp/coach/positions/matches'].includes(request.headers.get('X-Bench-Access-Route')??''))return new Response(null,{status:404});\n  let scope='';\n  if(!['auth','section-overview'].includes(mode)){const key=JSON.stringify([session.owner.guild,session.owner.user,session.identity.subjectId,[...ids].sort()]);let receipt=receipts.get(key);if(!receipt){receipt=crypto.subtle.digest('SHA-256',new TextEncoder().encode(key)).then(raw=>Array.from(new Uint8Array(raw),x=>x.toString(16).padStart(2,'0')).join(''));receipts.set(key,receipt);if(receipts.size>64)receipts.delete(receipts.keys().next().value);}scope=await receipt;}\n  if(mode==='read-access'){if(probe)await mark('authenticated');return Response.json({authorized:true,scope},{headers:{'Cache-Control':'no-store'}});}");
 s=replaceExact(s,"parsePositionCursor(url.searchParams.get('cursor')),mode==='page-pair'?undefined:5","parsePositionCursor(request.headers.get('X-Bench-Cursor')),mode==='page-pair'?undefined:5");
 s=replaceExact(s,"'X-Bench-Rows':String(stats.rowsRead),'X-Bench-Queries':String(stats.queries)","'Cache-Control':'no-store','X-Coach-Read-Scope':scope,'X-Bench-Rows':String(stats.rowsRead),'X-Bench-Queries':String(stats.queries)");
 return s;
}
export function readClient(){
 // Execute the actual browser request/recovery implementation, not a second
 // implementation with different retry/fallback rules. Supply only a fixture
 // transport and minimal UI stubs. Existing full browser CI is separate.
 const html=readFileSync('../../coach.html','utf8'),start=html.indexOf('const privateReadBodies=new Map();'),end=html.indexOf('const authenticatedCoachRequest=',start);
 safeAssert(start>=0&&end>start,'Browser recovery source anchor changed');
 return new Function('ROOT','fetch','token','setStatus','$', 'let authGeneration=1,activeMember=null;\n'+html.slice(start,end)+'\nreturn request;');
}
function safeLog(path,record){appendFileSync(path,JSON.stringify(record)+'\n',{mode:0o600});}
function safeWrite(path,record){writeFileSync(path,JSON.stringify(record),{mode:0o600});}
function payloadFor(mode,result){
 if(mode.startsWith('section-'))return {section:mode.slice(8),revision:result.revision,data:result.payload};
 return result.payload;
}
function routeFor(mode,cursor){
 if(mode==='section-overview'||mode==='auth')return '/api/kp/coach/me?bench='+mode;
 if(mode.startsWith('section-'))return '/api/kp/coach/report/section?section='+mode.slice(8);
 if(mode==='rollup')return '/api/kp/coach/positions';
 return '/api/kp/coach/positions/matches?before='+encodeURIComponent(cursor??'');
}
export async function runDeployed({sourceEntry,journal,localCall,manifest,rep,remoteWrites}){
 const op=validateOperator();
 safeAssert(manifest===FIXTURE&&remoteWrites===0,'Unverified fixture or source writes');
 safeAssert([1,2,3].includes(rep),'One repetition per invocation');
 safeAssert(!existsSync(op.output),'Evidence path already exists');
 const headers={Authorization:'Bearer '+op.token};
 const base='https://api.cloudflare.com/client/v4/accounts/'+op.account;
 let created=0;
 async function api(path,{method='GET',body,form,allow403=false}={}){
  const r=await fetch(base+path,{method,headers:form?headers:{...headers,'Content-Type':'application/json'},body:form??(body===undefined?undefined:JSON.stringify(body)),redirect:'error',signal:AbortSignal.timeout(30000)});
  if(allow403&&r.status===403)return null;
  safeAssert(r.ok,'Cloudflare '+method+' '+r.status+' at '+path.split('?')[0].replace(/[a-f0-9-]{36}/gi,'[id]'));
  const j=await r.json();safeAssert(j.success===true,'Cloudflare API rejected request');
  return j;
 }
 async function inventory(){
  const [d,w,sub]=await Promise.all([api('/d1/database?per_page=100'),api('/workers/scripts'),api('/workers/subdomain')]);
  safeAssert(Array.isArray(d.result)&&Array.isArray(w.result)&&d.result.length<100&&w.result.length<100&&(d.result_info?.total_pages??1)===1&&(w.result_info?.total_pages??1)===1,'Incomplete account inventory');
  const names=new Map(d.result.map(x=>[x.name,x.uuid]));
  safeAssert(names.size===d.result.length&&d.result.every(x=>uuid.test(x.uuid)),'Invalid database inventory');
  const settings={}; const protectedIds=new Set(d.result.map(x=>x.uuid));
  for(const x of w.result){
   safeAssert(/^[a-zA-Z0-9_-]+$/.test(x.id),'Unexpected Worker identifier');
   const s=(await api('/workers/scripts/'+x.id+'/settings')).result;
   safeAssert(Array.isArray(s?.bindings),'Incomplete Worker bindings');
   for(const b of s.bindings.filter(b=>b.type==='d1')){safeAssert(uuid.test(b.id??''),'Invalid D1 binding');protectedIds.add(b.id);}
   settings[x.id]={hash:digest(s),d1:s.bindings.filter(b=>b.type==='d1').map(b=>({name:b.name,id:b.id})),bindingNames:s.bindings.map(b=>b.name),testRole:s.bindings.find(b=>b.name==='BENCH_ROLE'&&b.type==='plain_text')?.text??null,hasSecretGate:s.bindings.some(b=>b.name==='BENCH_GATE'&&b.type==='secret_text')};
  }
  safeAssert(/^[a-z0-9-]+$/.test(sub.result?.subdomain??''),'Existing workers.dev unavailable');
  return {names,settings,protectedIds:[...protectedIds],subdomain:sub.result.subdomain};
 }
 async function budget(){
  const day=new Date().toISOString().slice(0,10);
  const r=await fetch('https://api.cloudflare.com/client/v4/graphql',{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify({query:gqlQuery,variables:{accountTag:op.account,day}}),redirect:'error',signal:AbortSignal.timeout(25000)});
  safeAssert(r.ok,'D1 usage permission unavailable');
  const j=await r.json(),accounts=j.data?.viewer?.accounts;
  safeAssert(!j.errors?.length&&accounts?.length===1&&dailyAnalyticsCoverage(accounts[0],day).complete,'Incomplete shared D1 usage');
  return {day,rows:sumDailyRows(accounts[0],day),writes:sumDailyWrittenRows(accounts[0],day),estimated:true};
 }
 async function freePlan(){
  const j=await api('/subscriptions?per_page=100',{allow403:true});
  if(j===null){safeAssert(op.confirmation==='dashboard-free','Billing Read required');return 'operator-dashboard-free';}
  safeAssert(Array.isArray(j.result)&&j.result.length<100&&(j.result_info?.total_count??j.result.length)===j.result.length,'Incomplete subscription list');
  const workerPlans=j.result.filter(x=>/worker|durable|(?:^|[^a-z])d1(?:[^a-z]|$)/i.test(JSON.stringify(x.rate_plan??{})));
  safeAssert(workerPlans.every(x=>/free/i.test(String(x.rate_plan?.id??'')+' '+String(x.rate_plan?.public_name??''))&&Number(x.price)===0),'Paid or unknown Workers subscription');
  // The official Workers pricing defines Free as the default absent a paid
  // Workers subscription. Unknown/missing plan identifiers are not proof.
  safeAssert(j.result.every(x=>typeof x.rate_plan?.id==='string'&&x.rate_plan.id.length>0),'Unknown subscription identifier');
  return op.confirmation==='dashboard-free'?'operator-dashboard-free+subscription':'complete-subscription-list-no-paid-workers';
 }
 function attest(inv,state){
  assertNewIds(state.ids,state.protectedIds);
  for(const [key,name] of Object.entries(DB_NAMES))safeAssert(inv.names.get(name)===state.ids[key],'Dedicated D1 identity mismatch');
  for(const [name,old] of Object.entries(state.originalSettings))safeAssert(inv.settings[name]?.hash===old.hash,'Existing Worker settings changed; stop');
  for(const [role,name] of Object.entries(WORKERS)){
   const s=inv.settings[name];safeAssert(s&&s.d1.length===2&&s.d1.every(b=>state.ids[b.name]===b.id)&&s.bindingNames.every(b=>['PRIMARY','ARCHIVE','BENCH_GATE','BENCH_ROLE'].includes(b)),'Unexpected rehearsal bindings');
   safeAssert(s.bindingNames.length===4&&s.hasSecretGate&&s.testRole===role,'Missing or unexpected test isolation');
  }
  for(const [name,id] of inv.names)if(!Object.values(DB_NAMES).includes(name))safeAssert(!Object.values(state.ids).includes(id),'Post-create production ID overlap');
  for(const [name,s] of Object.entries(inv.settings))if(!Object.values(WORKERS).includes(name))safeAssert(!s.d1.some(b=>Object.values(state.ids).includes(b.id)),'Post-create existing binding overlap');
 }
 const plan=await freePlan(),initial=await budget(),before=await inventory();
 safeAssert(initial.rows<=2300000&&initial.writes<=40000,'Insufficient conservative one-repetition headroom');
 safeLog(op.output,{type:'preflight',plan,initial,manifest,rep,mutations:0});
 let state;
 if(existsSync(op.state)){
  safeAssert((statSync(op.state).mode&0o077)===0,'State file permissions not private');
  state=JSON.parse(readFileSync(op.state,'utf8'));
  safeAssert(state.account===op.account&&state.manifest===manifest&&state.status==='ready'&&/^[a-f0-9]{64}$/.test(state.gate??'')&&state.completed.length===rep-1&&state.completed.every((v,i)=>v===i+1)&&state.lastVerdict==='candidate-pass','Invalid resume state or previous repetition did not pass');
  safeAssert(state.fixtureDigest===digest(journal),'Fixture differs from prior repetition');
  attest(before,state);
 }else{
  safeAssert(rep===1,'Repetition one must provision fixture first');
  safeAssert(before.names.size<=8&&Object.values(DB_NAMES).every(n=>!before.names.has(n))&&Object.values(WORKERS).every(n=>!before.settings[n]),'Name collision or insufficient D1 slots');
  const bundle=await build({stdin:{contents:compileWorkerSource(sourceEntry),resolveDir:process.cwd(),loader:'ts'},bundle:true,write:false,format:'esm',platform:'browser'});
  const module=bundle.outputFiles[0].text;
  state={status:'creating',account:op.account,manifest,fixtureDigest:digest(journal),ids:{},protectedIds:before.protectedIds,originalSettings:before.settings,gate:randomBytes(32).toString('hex'),completed:[]};
  safeWrite(op.state,state);
  for(const [key,name] of Object.entries(DB_NAMES)){
   const fresh=await inventory();safeAssert(!fresh.names.has(name)&&Object.values(WORKERS).every(n=>!fresh.settings[n]),'Name collision before create');
   const d=(await api('/d1/database',{method:'POST',body:{name}})).result;created++;
   safeAssert(uuid.test(d.uuid??'')&&!fresh.protectedIds.includes(d.uuid)&&!state.protectedIds.includes(d.uuid),'Returned ID overlaps protected database');
   state.ids[key]=d.uuid;safeWrite(op.state,state);
  }
  assertNewIds(state.ids,state.protectedIds);
  const seeded=await inventory();
  for(const [key,name] of Object.entries(DB_NAMES))safeAssert(seeded.names.get(name)===state.ids[key],'Post-create ID check failed');
  for(const [name,old] of Object.entries(state.originalSettings))safeAssert(seeded.settings[name]?.hash===old.hash,'Existing Worker settings changed');
  let rowsWritten=0;
  for(const key of ['PRIMARY','ARCHIVE']){
   for(const group of journal[key]){
    const batch=group.map(q=>({sql:q.sql,params:q.params}));
    safeAssert(batch.every(q=>q.params.every(v=>v===null||typeof v==='string'||typeof v==='number')),'Unsupported fixture parameter type');
    safeAssert(batch.every(q=>!/^\s*(ATTACH|DETACH|PRAGMA)\b/i.test(q.sql)),'Unexpected fixture SQL');
    safeAssert(!state.protectedIds.includes(state.ids[key]),'Seed target is protected');
    // Preserve local transaction groups. No automatic retry of mutations.
    const j=await api('/d1/database/'+state.ids[key]+'/query',{method:'POST',body:{batch}});
    safeAssert(Array.isArray(j.result)&&j.result.every(x=>x.success===true),'Fixture seed batch rejected');
    rowsWritten+=j.result.reduce((n,x)=>n+Number(x.meta?.rows_written??0),0);
    safeAssert(rowsWritten<=40000,'Fixture write reservation exhausted');
   }
  }
  const seedCheck=await api('/d1/database/'+state.ids.ARCHIVE+'/query',{method:'POST',body:{sql:'SELECT COUNT(*) AS n FROM archived_positions',params:[]}});
  safeAssert(Number(seedCheck.result?.[0]?.results?.[0]?.n)===520,'Remote fixture count mismatch');
  const verified=[];let last='';
  for(let page=0;page<66;page++){
   const result=await api('/d1/database/'+state.ids.ARCHIVE+'/query',{method:'POST',body:{sql:'SELECT id,digest,at,coordinates FROM archived_positions WHERE id>? ORDER BY id LIMIT 8',params:[last]}});
   const rows=result.result?.[0]?.results;safeAssert(Array.isArray(rows)&&result.result[0].meta?.rows_written===0,'Remote fixture verification failed');
   if(!rows.length)break;verified.push(...rows.map(x=>[x.id,x.digest,x.at,x.coordinates]));last=rows.at(-1).id;
  }
  safeAssert(verified.length===520&&digest(verified)===FIXTURE,'Remote fixture digest mismatch');
  for(const [role,name] of Object.entries(WORKERS)){
   const fresh=await inventory();safeAssert(!fresh.settings[name],'Worker name collision');
   const form=new FormData();
   const bindings=Object.entries(state.ids).map(([name,id])=>({type:'d1',name,id}));
   bindings.push({type:'secret_text',name:'BENCH_GATE',text:state.gate},{type:'plain_text',name:'BENCH_ROLE',text:role});
   const metadata={main_module:'worker.mjs',compatibility_date:'2026-10-24',bindings,observability:{enabled:true,head_sampling_rate:1}};
   form.set('metadata',new Blob([JSON.stringify(metadata)],{type:'application/json'}),'metadata.json');
   form.set('worker.mjs',new Blob([module],{type:'application/javascript+module'}),'worker.mjs');
   await api('/workers/scripts/'+name,{method:'PUT',form});created++;
   await api('/workers/scripts/'+name+'/subdomain',{method:'POST',body:{enabled:true,previews_enabled:false}});
  }
  attest(await inventory(),state);state.status='ready';safeWrite(op.state,state);
  safeLog(op.output,{type:'provision',created,rowsWritten,protectedIdCount:state.protectedIds.length,newIdsDistinct:true,sourceWrites:0,fixtureRows:520});
 }
 const startBudget=await budget();
 safeAssert(startBudget.day===initial.day&&startBudget.rows<=2300000&&startBudget.writes<=70000,'Quota changed during preparation');
 const host=role=>'https://'+WORKERS[role]+'.'+before.subdomain+'.workers.dev';
 const runId=randomBytes(8).toString('hex');
 let attemptCount=0,logical=0,failures=0,backgroundFailures=0;
 const allAttempts=[];
 async function invoke(role,size,mode,cursor,session,kind,method='GET',omitGate=false,accessRoute=null){
  const id=runId+'-'+(++attemptCount),u=new URL(host(role));
  u.searchParams.set('count',String(size));u.searchParams.set('mode',mode);u.searchParams.set('trial',id);
  const started=Date.now(),entry={type:'attempt',rep,id,role,size,mode,kind,method,started};
  try{
   const h={'X-Bench-Session':'Bearer '+session};if(!omitGate)h.Authorization='Bearer '+state.gate;if(cursor)h['X-Bench-Cursor']=cursor;if(accessRoute)h['X-Bench-Access-Route']=accessRoute;
   const response=await fetch(u,{method,headers:h,cache:'no-store',redirect:'error',signal:AbortSignal.timeout(15000)});
   entry.status=response.status;entry.rowsRead=Number(response.headers.get('X-Bench-Rows')??0);entry.queries=Number(response.headers.get('X-Bench-Queries')??0);
   const body=await response.arrayBuffer();
   return new Response(body.byteLength?body:null,{status:response.status,headers:response.headers});
  }catch(e){entry.error=e?.name??'Error';throw e;}
  finally{entry.ended=Date.now();entry.wallMs=entry.ended-started;allAttempts.push(entry);safeLog(op.output,entry);}
 }
 for(const size of [250,520]){
  const t=(size===250?'a':'b').repeat(48),wrong='c'.repeat(48);
  const noGate=await invoke('light',size,'auth',null,t,'security','GET',true);
  safeAssert(noGate.status===404,'Unprotected rehearsal endpoint');
  const invalid=await invoke('light',size,'auth',null,wrong,'security');
  safeAssert([401,403].includes(invalid.status),'Invalid session accepted');
  const cross=await invoke('light',size,'auth',null,(size===250?'b':'a').repeat(48),'security');
  safeAssert([401,403].includes(cross.status),'Other fixture owner accepted');
  const post=await invoke('light',size,'auth',null,t,'security','POST');
  safeAssert(post.status===405,'Write method accepted');
 }
 const modes=['auth','section-overview','section-rounds','section-round-detail','section-details','rollup','page'];
 const clients=new Map(),cursors=new Map();
 function client(size,suite){
  const key=suite+':'+size;if(clients.has(key))return clients.get(key);
  const context={size,mode:null,cursor:null,attempt:0,stale:false};
  const token=()=> (size===250?'a':'b').repeat(48);
  const transport=async(path,opts)=>{
   const u=new URL(path,'https://fixture.invalid'),auth=u.pathname.endsWith('/read-access');
   const kind=auth?'reauthorize':++context.attempt===1?'initial':'retry';
   return invoke('light',size,auth?'read-access':context.mode,auth?null:context.cursor,token(),kind,opts.method??'GET',false,auth?u.searchParams.get('route'):null);
  };
  context.request=readClient()('',transport,token,()=>{context.stale=true;},()=>({}));
  clients.set(key,context);return context;
 }
 const sizes=rep%2?[250,520]:[520,250];
 for(let round=0;round<60;round++){
  if(round%10===0){const b=await budget();safeAssert(b.day===initial.day&&b.rows<=3400000&&b.writes<=70000,'Mid-repetition quota gate');safeLog(op.output,{type:'budget',rep,round,...b});}
  const order=(round+rep)%2?modes:[...modes].reverse(),suites=(round+rep)%2?['light-only','separated']:['separated','light-only'];
  for(const size of (round%2?[...sizes].reverse():sizes))for(const suite of suites)for(const mode of order)for(const part of (mode==='page'?[1,2]:[null])){
   const key=suite+':'+size,cursor=cursors.get(key)??null,expected=await localCall(size,mode,cursor);
   const c=client(size,suite);Object.assign(c,{mode,cursor,attempt:0,stale:false});
   const from=attemptCount;
   const light=async()=>{try{return {ok:true,body:await c.request(routeFor(mode,cursor),{headers:{Authorization:'Bearer '+(size===250?'a':'b').repeat(48)}})}}catch(e){return {ok:false,status:e.status??null,error:e.name??'Error'}}};
   const load=async()=>{try{const r=await invoke('load',size,'report',null,(size===250?'a':'b').repeat(48),'background');await r.arrayBuffer();return r.ok;}catch{return false;}};
   let result,background=null;
   if(suite==='separated'){
    if((round+rep)%2)[background,result]=await Promise.all([load(),light()]);else [result,background]=await Promise.all([light(),load()]);
    if(!background)backgroundFailures++;
   }else result=await light();
   const expectedBody=payloadFor(mode,expected),matches=result.ok&&digest(result.body)===digest(expectedBody);
   if(!matches)failures++;
   logical++;
   if(mode==='page'){if(part===2&&(round+1)%(size/10)===0)cursors.delete(key);else cursors.set(key,expected.cursor);}
   safeLog(op.output,{type:'trial',rep,round:round+1,size,suite,mode,part,attempts:c.attempt,reauthorized:allAttempts.slice(from).some(a=>a.kind==='reauthorize'),fallback:c.stale,finalSuccess:Boolean(matches),responseMatch:Boolean(matches),error:result.error??null,status:result.status??null,backgroundSuccess:background,attemptIds:allAttempts.slice(from).map(a=>a.id)});
  }
 }
 safeAssert(logical===1920,'Incomplete repetition');
 // Actual invocation CPU/outcome must be joined against every attempt. Do
 // not call wall-clock or D1 SQL time CPU. No raw logs written to evidence.
 const telemetryStart=Math.min(...allAttempts.map(a=>a.started))-1000;
 const expectedIds=new Set(allAttempts.map(a=>a.id)),seen=new Set();
 for(const [role,name] of Object.entries(WORKERS)){
  const rows=allAttempts.filter(a=>a.role===role);
  for(let i=0;i<rows.length;i+=100){
   const batch=rows.slice(i,i+100),from=Math.min(...batch.map(x=>x.started))-1000,to=Math.max(...batch.map(x=>x.ended))+1000;
   let data;
   try{
    const j=await api('/workers/observability/telemetry/query',{method:'POST',body:{queryId:'coach-950-'+runId+'-'+role+'-'+i,dry:true,view:'invocations',limit:2000,timeframe:{from:Math.max(telemetryStart,from),to},parameters:{datasets:['cloudflare-workers'],filters:[{key:'$metadata.service',operation:'eq',type:'string',value:name}]}}});
    data=j.result?.invocations;
   }catch(e){safeLog(op.output,{type:'telemetry-unavailable',role,reason:'API error'});continue;}
   for(const events of Object.values(data??{})){
    if(!Array.isArray(events))continue;
    const worker=events.map(e=>e.$workers).find(w=>Number.isFinite(w?.cpuTimeMs)&&typeof w?.outcome==='string');
    const text=JSON.stringify(events);
    const id=text.match(new RegExp(runId+'-\\d+'))?.[0];
    if(!worker||!expectedIds.has(id)||seen.has(id))continue;
    seen.add(id);
    const phases=[],d1=[];
    for(const e of events){
     const message=e.$metadata?.message??e.source?.message;
     if(typeof message!=='string')continue;
     for(const [prefix,target] of [['COACH_PHASE ',phases],['COACH_D1 ',d1]])if(message.startsWith(prefix)){
      try{const v=JSON.parse(message.slice(prefix.length));if(v.trial===id)target.push(prefix==='COACH_PHASE '?{phase:v.phase}:{auth:v.auth,rowsRead:v.rowsRead,rowsWritten:v.rowsWritten,sqlMs:v.sqlMs});}catch{}
     }
    }
    safeLog(op.output,{type:'invocation',id,cpuMs:worker.cpuTimeMs,outcome:worker.outcome,phases,d1});
   }
  }
 }
 const missing=allAttempts.filter(a=>!seen.has(a.id)).map(a=>a.id);
 attest(await inventory(),state);
 safeLog(op.output,{type:'summary',rep,logical,failures,backgroundFailures,attemptCount,telemetryMissing:missing,sourceWrites:0,verdict:failures===0&&backgroundFailures===0&&missing.length===0?'candidate-pass':'not-proven'});
 state.completed.push(rep);state.lastVerdict=failures===0&&backgroundFailures===0&&missing.length===0?'candidate-pass':'not-proven';safeWrite(op.state,state);
 safeAssert(failures===0&&backgroundFailures===0&&missing.length===0,'Repetition has failure or missing invocation evidence');
}
