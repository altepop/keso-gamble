// #950: audit the two already-created DBs; seed only with a separate gate.
import {readFileSync,writeFileSync,renameSync,appendFileSync,existsSync,statSync} from 'node:fs';
import {gqlQuery,dailyAnalyticsCoverage,sumDailyRows,sumDailyWrittenRows} from '../../../scripts/d1-daily-guard.mjs';
import {assertNewIds,validateOperator} from './coach-deployed-rehearsal.mjs';
import {LIMIT,MARGIN,hash,SeedStop,check,localSelect,snapshot,compareSnapshots,orderedJournal,prefixCandidates,reconcileCheckpoint,reserveCost,canReserve,applyLocal} from './coach-seed-prefix.mjs';
const MANIFEST='e1eb46c97ae9de05faa943c56de283c3ee548b43962f7685dc60d58a9c4df4e0';
const NAMES={PRIMARY:'keso-coach-rehearsal-primary-950',ARCHIVE:'keso-coach-rehearsal-archive-950'};
const WORKERS=['keso-coach-rehearsal-light-950','keso-coach-rehearsal-load-950'];
function save(path,state){const tmp=path+'.next';writeFileSync(tmp,JSON.stringify(state),{mode:0o600,flag:'wx'});renameSync(tmp,path);}
export async function runSeedStage({journal,createRuntime,workerName,manifest,remoteWrites,phase,call,finalRuntime,sourceEntry}){
 const op=validateOperator(),audit=phase==='audit',smoke=phase==='smoke';
 check(audit||smoke||phase==='seed','INVALID_PHASE');
 check(audit||smoke||process.env.COACH_SEED_WRITE_AUTH==='950-SEED-ONLY','SEED_WRITE_NOT_AUTHORIZED');
 check(!smoke||process.env.COACH_SMOKE_AUTH==='950-SMOKE-ONLY','SMOKE_NOT_AUTHORIZED');
 check(manifest===MANIFEST&&remoteWrites===0,'SOURCE_FIXTURE_MISMATCH');
 check(existsSync(op.state)&&!existsSync(op.output)&&(statSync(op.state).mode&0o077)===0,'STATE_OR_EVIDENCE_INVALID');
 const state=JSON.parse(readFileSync(op.state,'utf8'));
 check(state.account===op.account&&state.manifest===MANIFEST&&state.fixtureDigest===hash(journal)&&state.completed?.length===0&&['creating','seeding','seed-verified'].includes(state.status),'JOURNAL_OR_STATE_MISMATCH');
 assertNewIds(state.ids,state.protectedIds);
 const base='https://api.cloudflare.com/client/v4/accounts/'+op.account;
 const headers={Authorization:'Bearer '+op.token,'Content-Type':'application/json'};
 let stage='preflight',reads=0,attempted=0,confirmed=0,charged=0,runtime;
 function record(x){appendFileSync(op.output,JSON.stringify(x)+'\n',{mode:0o600});console.log('COACH_SEED '+JSON.stringify(x));}
 async function api(path,body,mutating=false,allow403=false){
  if(mutating){check(phase==='seed'&&!audit&&!smoke,'AUDIT_MUTATION_DENIED');attempted++;}
  const r=await fetch(base+path,{method:body?'POST':'GET',headers,body:body?JSON.stringify(body):undefined,redirect:'error',signal:AbortSignal.timeout(30000)});
  if(allow403&&r.status===403)return null;
  check(r.ok,'CLOUDFLARE_HTTP_'+r.status);
  const j=await r.json();check(j.success===true,'CLOUDFLARE_REJECTED');return j;
 }
 async function budget(){
  const day=new Date().toISOString().slice(0,10);
  const r=await fetch('https://api.cloudflare.com/client/v4/graphql',{method:'POST',headers,body:JSON.stringify({query:gqlQuery,variables:{accountTag:op.account,day}}),redirect:'error',signal:AbortSignal.timeout(25000)});
  check(r.ok,'BUDGET_HTTP_'+r.status);
  const j=await r.json(),a=j.data?.viewer?.accounts;
  check(!j.errors?.length&&a?.length===1&&dailyAnalyticsCoverage(a[0],day).complete,'BUDGET_COVERAGE_MISSING');
  return {day,reads:sumDailyRows(a[0],day),writes:sumDailyWrittenRows(a[0],day),estimated:true};
 }
 async function inventory(){
  const [d,w]=await Promise.all([api('/d1/database?per_page=100'),api('/workers/scripts')]);
  check(Array.isArray(d.result)&&Array.isArray(w.result)&&d.result.length<100&&w.result.length<100&&(d.result_info?.total_pages??1)===1&&(w.result_info?.total_pages??1)===1,'INCOMPLETE_INVENTORY');
  const byName=new Map(d.result.map(x=>[x.name,x.uuid])),allIds=new Set(d.result.map(x=>x.uuid));
  check(byName.size===d.result.length&&allIds.size===d.result.length,'DUPLICATE_INVENTORY');
  check(Object.entries(NAMES).every(([role,name])=>byName.get(name)===state.ids[role]),'DEDICATED_ID_MISMATCH');
  check(state.protectedIds.every(id=>allIds.has(id)),'PROTECTED_ID_MISSING');
  const smokeSettings=state.smoke?.status==='smoke-complete'?state.smoke.settings:{};
  const allowed=[...Object.keys(state.originalSettings),...Object.keys(smokeSettings)];
  check(Object.keys(smokeSettings).every(n=>WORKERS.includes(n))&&w.result.length===allowed.length&&w.result.every(x=>allowed.includes(x.id)),'WORKER_INVENTORY_CHANGED');
  for(const x of w.result){
   check(/^[a-zA-Z0-9_-]+$/.test(x.id),'BAD_WORKER_NAME');
   const s=(await api('/workers/scripts/'+x.id+'/settings')).result;
   check(Array.isArray(s.bindings),'WORKER_BINDINGS_UNAVAILABLE');
   if(Object.hasOwn(state.originalSettings,x.id)){
    check(hash(s)===state.originalSettings[x.id].hash,'EXISTING_WORKER_CHANGED');
    check(!s.bindings.some(b=>b.type==='d1'&&Object.values(state.ids).includes(b.id)),'PRODUCTION_BINDING_OVERLAP');
   }else{
    check(hash(s)===smokeSettings[x.id]&&s.bindings.length===4&&Object.entries(state.ids).every(([name,id])=>s.bindings.some(b=>b.type==='d1'&&b.name===name&&b.id===id)),'SMOKE_SETTINGS_CHANGED');
   }
  }
  for(const [name,id] of byName)if(!Object.values(NAMES).includes(name))check(!Object.values(state.ids).includes(id),'PRODUCTION_ID_OVERLAP');
  return {originalWorkers:Object.keys(state.originalSettings).length,smokeWorkers:Object.keys(smokeSettings).length,protectedIds:state.protectedIds.length,dedicated:2,distinct:true};
 }
 async function select(role,sql,params=[]){
  check(Object.hasOwn(NAMES,role)&&/^SELECT\b/i.test(sql)&&!state.protectedIds.includes(state.ids[role]),'SELECT_ONLY_TARGET_VIOLATION');
  const j=await api('/d1/database/'+state.ids[role]+'/query',{sql,params});
  check(Array.isArray(j.result)&&j.result.length===1&&j.result[0].success===true&&j.result[0].meta?.rows_written===0,'READ_ONLY_RESPONSE_INVALID');
  reads+=Number(j.result[0].meta.rows_read??0);check(reads<=300000,'AUDIT_READ_RESERVATION_EXHAUSTED');
  return j.result[0].results;
 }
 try{
  const sub=await api('/subscriptions?per_page=100',undefined,false,true);
  if(sub===null)check(op.confirmation==='dashboard-free','BILLING_READ_REQUIRED');
  else{
   check(Array.isArray(sub.result)&&sub.result.length<100&&(sub.result_info?.total_count??sub.result.length)===sub.result.length,'SUBSCRIPTION_INCOMPLETE');
   check(sub.result.every(x=>typeof x.rate_plan?.id==='string'),'UNKNOWN_SUBSCRIPTION');
   const workers=sub.result.filter(x=>/worker|durable|(?:^|[^a-z])d1(?:[^a-z]|$)/i.test(JSON.stringify(x.rate_plan??{})));
   check(workers.every(x=>/free/i.test(x.rate_plan.id+' '+(x.rate_plan.public_name??''))&&Number(x.price)===0),'PAID_OR_UNKNOWN_PLAN');
  }
  const initial=await budget(),ids=await inventory();
  record({type:'preflight',phase,initial,ids,sourceWrites:0,cap:LIMIT,margin:MARGIN});
  check(initial.reads<=1800000,'INSUFFICIENT_AUDIT_READ_HEADROOM');
  stage='candidate';
  const summaryCount=Number((await select('ARCHIVE','SELECT COUNT(*) AS n FROM archived_position_summaries'))[0]?.n);
  const ordered=orderedJournal(journal),found=prefixCandidates(ordered,summaryCount),cp=reconcileCheckpoint(state.seedCheckpoint,found);
  runtime=createRuntime();
  const db={PRIMARY:await runtime.getD1Database('PRIMARY',workerName),ARCHIVE:await runtime.getD1Database('ARCHIVE',workerName)};
  let prefixCost=0;
  for(let i=0;i<found;i++)prefixCost+=await applyLocal(db[ordered[i].role],ordered[i].batch);
  async function verify(label){
   const out={};
   for(const role of Object.keys(NAMES)){
    const local=await snapshot((sql,params)=>localSelect(db[role],sql,params),db[role]);
    const remote=await snapshot((sql,params)=>select(role,sql,params),db[role]);
    const result=compareSnapshots(local,remote);out[role]=result;
    record({type:'prefix-tables',label,role,result,local:local.tables,remote:remote.tables,schemaLocal:local.schemaHash,schemaRemote:remote.schemaHash});
    check(result.ok,'PREFIX_'+role+'_MISMATCH');
   }
   return out;
  }
  stage='prefix-verify';
  const verified=await verify('initial');
  const prefixDigest=hash(verified);
  record({type:'prefix-confirmed',found,total:ordered.length,summaryCount,prefixCost,prefixDigest,reads,checkpoint:cp,ids:await inventory()});
  // Compute costs of every remaining group and confirm the 250 subset on
  // this disposable local runtime before doing any additional cloud writes.
  stage='local-remainder';
  const costs=[];let remaining=0,reserved=0,through250=null,seenSummary=summaryCount;
  for(let i=found;i<ordered.length;i++){
   const q=ordered[i],rows=await applyLocal(db[q.role],q.batch);
   const cost=reserveCost(rows);costs.push({index:i,rows,cost});remaining+=rows;reserved+=cost;
   seenSummary+=q.batch.filter(x=>/^\s*INSERT\s+INTO\s+archived_position_summaries\b/i.test(x.sql)).length;
   if(through250===null&&seenSummary>=250){
    let equal=true,pages=0,cursor=null;
    for(const mode of ['auth','section-overview','section-rounds','section-round-detail','section-details','rollup']){
     try{const [a,b]=await Promise.all([call(runtime,250,mode),call(finalRuntime,250,mode)]);equal&&=hash(a.payload)===hash(b.payload)&&a.revision===b.revision;}
     catch{equal=false;}
    }
    do{
     try{const [a,b]=await Promise.all([call(runtime,250,'page',cursor),call(finalRuntime,250,'page',cursor)]);
      equal&&=hash(a.payload)===hash(b.payload)&&a.cursor===b.cursor;cursor=b.cursor;pages++;}
     catch{equal=false;break;}
    }while(cursor&&pages<=50);
    through250={groups:i+1-found,summaryCount:seenSummary,rows:remaining,reserved,allLightPayloadsEqual:equal&&pages===50&&!cursor,pages};
   }
  }
  check(seenSummary===520,'LOCAL_FULL_SUMMARY_MISMATCH');
  const finalLocal={};
  for(const role of Object.keys(NAMES))finalLocal[role]=await snapshot((sql,params)=>localSelect(db[role],sql,params),db[role]);
  record({type:'cost-plan',found,remainingGroups:costs.length,remainingRows:remaining,reservedRows:reserved,through250,fullRows:prefixCost+remaining,costs,latestBudget:await budget(),reads,mutations:attempted});
  if(audit){record({type:'audit-complete',prefixDigest,mutations:0,reads});return;}
  if(smoke){
   stage='non-judgment-smoke';check(!state.smoke,'SMOKE_STATE_ALREADY_EXISTS');
   const {runSmoke}=await import('./coach-seed-smoke.mjs');
   await runSmoke({state,op,sourceEntry,record,save,verifyBefore:inventory,budget});
   return;
  }
  // The separately authorized seed path replays from a fresh local prefix,
  // verifies every remote result at end of interval, and checkpoints before
  // and after each write. No ambiguous response is ever retried in this run.
  await runtime.dispose();runtime=createRuntime();
  for(const role of Object.keys(NAMES))db[role]=await runtime.getD1Database(role,workerName);
  for(let i=0;i<found;i++)await applyLocal(db[ordered[i].role],ordered[i].batch);
  stage='seed-budget';
  const start=await budget();check(start.day===initial.day,'UTC_DAY_CHANGED');
  // Charge at least all reservations already recorded for the current UTC day
  // (including a pending write); telemetry can lag.
  const prior=state.seedBudget?.day===start.day?state.seedBudget.charged:0;
  const baseline=state.seedBudget?.day===start.day?state.seedBudget.baseline:start.writes;
  check(Number.isSafeInteger(prior)&&prior>=0&&Number.isSafeInteger(baseline)&&baseline>=0,'BAD_DAILY_CHECKPOINT');
  charged=prior;
  state.status='seeding';state.seedCheckpoint=cp;state.seedBudget={day:start.day,baseline,charged};save(op.state,state);
  for(const c of costs){
   const q=ordered[c.index],b=await budget();
   if(!canReserve({day:b.day,initialDay:start.day,observed:b.writes,baseline,charged,cost:c.cost,reads:b.reads})){
    record({type:'budget-stop',next:c.index,budget:b,charged,nextCost:c.cost,limit:LIMIT,margin:MARGIN});break;
   }
   check(q.role==='ARCHIVE'&&q.batch.every(x=>/^\s*INSERT\s+INTO\s+archived_position_(summaries|owner_inputs)\b/i.test(x.sql)),'UNEXPECTED_REMAINDER_SQL');
   await inventory(); // recheck target immediately before each batch
   state.seedCheckpoint={next:c.index,pending:c.index};charged+=c.cost;state.seedBudget.charged=charged;save(op.state,state);
   record({type:'write-reserved',index:c.index,estimatedRows:c.rows,reservation:c.cost,charged,budget:b});
   stage='seed-write';
   const result=await api('/d1/database/'+state.ids.ARCHIVE+'/query',{batch:q.batch},true);
   check(Array.isArray(result.result)&&result.result.length===q.batch.length&&result.result.every(x=>x.success===true&&Number.isSafeInteger(x.meta?.rows_written)),'AMBIGUOUS_WRITE_RESULT');
   const actual=result.result.reduce((n,x)=>n+x.meta.rows_written,0);
   confirmed++;state.seedCheckpoint={next:c.index+1,pending:null};save(op.state,state);
   record({type:'write-confirmed',index:c.index,actual,reserved:c.cost,charged});
   check(actual<=c.cost,'ACTUAL_WRITE_EXCEEDED_RESERVATION');
   check(await applyLocal(db[q.role],q.batch)===c.rows,'LOCAL_COST_CHANGED');
   stage='seed-budget';
  }
  stage='post-interval-verify';
  const after=await verify('interval-end'),afterIds=await inventory(),next=state.seedCheckpoint.next;
  if(next===ordered.length){
   for(const role of Object.keys(NAMES))check(after[role].localDigest===hash(finalLocal[role]),'FINAL_FIXTURE_MISMATCH');
   const raw=await select('ARCHIVE','SELECT id,digest,at,coordinates FROM archived_positions ORDER BY id');
   check(raw.length===520&&hash(raw.map(x=>[x.id,x.digest,x.at,x.coordinates]))===MANIFEST,'REMOTE_MANIFEST_MISMATCH');
   state.status='seed-verified';state.seedFinalDigest=hash(after);save(op.state,state);
  }
  record({type:'interval-complete',next,total:ordered.length,status:state.status,confirmed,attempted,charged,reads,ids:afterIds,budget:await budget()});
 }catch(e){
  // Never expose exception bodies (may contain SQL or source data).
  record({type:'stop',stage,code:e instanceof SeedStop?e.code:e?.name??'Error',attempted,confirmed,charged,reads});
  throw new SeedStop('SEED_STAGE_STOP');
 }finally{if(runtime)await runtime.dispose();}
}
