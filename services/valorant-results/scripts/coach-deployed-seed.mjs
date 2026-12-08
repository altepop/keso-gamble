// #950: audit the two already-created DBs; seed only with a separate gate.
import {readFileSync,writeFileSync,renameSync,appendFileSync,existsSync,statSync} from 'node:fs';
import {gqlQuery,dailyAnalyticsCoverage,sumDailyRows,sumDailyWrittenRows} from '../../../scripts/d1-daily-guard.mjs';
import {assertNewIds,validateOperator} from './coach-deployed-rehearsal.mjs';
import {LIMIT,MARGIN,hash,SeedStop,check,localSelect,snapshot,compareSnapshots,orderedJournal,prefixCandidates,reconcileCheckpoint,reserveCost,accountBudget,validatePaceApproval,paceSecondIntervalBudget,applyLocal} from './coach-seed-prefix.mjs';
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
  const groups=a[0].d1AnalyticsAdaptiveGroups.filter(x=>x.dimensions?.date===day);
  check(groups.every(x=>typeof x.dimensions.databaseId==='string'&&Number.isSafeInteger(Number(x.sum?.rowsWritten))&&Number(x.sum.rowsWritten)>=0),'D1_BREAKDOWN_MISSING');
  const seedWrites=groups.filter(x=>Object.values(state.ids).includes(x.dimensions.databaseId)).reduce((n,x)=>n+Number(x.sum.rowsWritten),0);
  const writes=sumDailyWrittenRows(a[0],day),reads=sumDailyRows(a[0],day),elapsed=(Date.now()-Date.parse(day+'T00:00:00Z'))/3600000;
  check(seedWrites<=writes&&elapsed>0&&elapsed<24&&new Set(groups.map(x=>x.dimensions.databaseId)).size===groups.length,'D1_BREAKDOWN_INVALID');
  if(day==='2026-12-08')check(groups.some(x=>x.dimensions.databaseId===state.ids.PRIMARY)&&groups.some(x=>x.dimensions.databaseId===state.ids.ARCHIVE)&&seedWrites>=40000,'KNOWN_SEED_BREAKDOWN_MISSING');
  return {day,reads,writes,seedWrites,nonSeedWrites:writes-seedWrites,paceProjection:Math.ceil((writes-seedWrites)*24/elapsed),estimated:true};
 }
 async function inventory(){
  const [d,w]=await Promise.all([api('/d1/database?per_page=100'),api('/workers/scripts')]);
  check(Array.isArray(d.result)&&Array.isArray(w.result)&&d.result.length<100&&w.result.length<100&&(d.result_info?.total_pages??1)===1&&(w.result_info?.total_pages??1)===1,'INCOMPLETE_INVENTORY');
  const byName=new Map(d.result.map(x=>[x.name,x.uuid])),allIds=new Set(d.result.map(x=>x.uuid));
  check(byName.size===d.result.length&&allIds.size===d.result.length,'DUPLICATE_INVENTORY');
  check(Object.entries(NAMES).every(([role,name])=>byName.get(name)===state.ids[role]),'DEDICATED_ID_MISMATCH');
  check(state.protectedIds.every(id=>allIds.has(id)),'PROTECTED_ID_MISSING');
  const smokeSettings=(state.smoke?.status==='smoke-complete'||(audit||smoke)&&['created','telemetry-incomplete','background-failed'].includes(state.smoke?.status))?state.smoke.settings:{};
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
  const costs=[];let remaining=0,reserved=0,through250=null,exact250=null,seenSummary=summaryCount;
  const fullDb={PRIMARY:await finalRuntime.getD1Database('PRIMARY',workerName),ARCHIVE:await finalRuntime.getD1Database('ARCHIVE',workerName)};
  async function parity250(){
   const modes={};
   for(const mode of ['auth','section-overview','section-rounds','section-round-detail','section-details','rollup']){
    try{const [a,b]=await Promise.all([call(runtime,250,mode),call(finalRuntime,250,mode)]);modes[mode]=hash(a.payload)===hash(b.payload)&&a.revision===b.revision;}
    catch{modes[mode]=false;}
   }
   let equal=true,pages=0,items=0,cursor=null,ended=false;
   const cursors=new Set();
   do{
    try{const [a,b]=await Promise.all([call(runtime,250,'page',cursor),call(finalRuntime,250,'page',cursor)]);
     equal&&=hash(a.payload)===hash(b.payload)&&a.cursor===b.cursor;
     check(Array.isArray(a.payload.items)&&Array.isArray(b.payload.items),'PAGE_ITEMS_INVALID');
     items+=a.payload.items.length;cursor=b.cursor;pages++;
     if(!cursor){ended=true;break;}
     if(cursors.has(cursor)){equal=false;break;}cursors.add(cursor);
    }catch{equal=false;break;}
   }while(pages<52);
   let reportEqual=false;
   try{
    const {readCoachMemberReport}=await import('../src/coach-member-report.ts');
    const {projectCoachSelfReport}=await import('../src/coach-self-report.ts');
    const report=async d=>{
     const indexed={prepare(sql){check(/^SELECT\b/i.test(sql.trim()),'REPORT_SQL_NOT_READ_ONLY');return d.PRIMARY.prepare(sql.replaceAll('valorant_match_rosters','bench_full_rosters').replaceAll('valorant_match_round_events','bench_full_rounds'));}};
     return projectCoachSelfReport(await readCoachMemberReport(indexed,'VDK',{people:[],enabled:true},[{riotId:'Dolly#SDGs',puuid:'cpu-owner-250'}],d.ARCHIVE,true,true));
    };
    const [a,b]=await Promise.all([report(db),report(fullDb)]);reportEqual=hash(a)===hash(b);
   }catch{}
   return {modes,pages,items,ended,pagesEqual:equal&&ended&&items===250,reportEqual,allLightPayloadsEqual:Object.values(modes).every(Boolean)&&equal&&ended&&items===250};
  }
  for(let i=found;i<ordered.length;i++){
   const q=ordered[i],count=q.batch.filter(x=>/^\s*INSERT\s+INTO\s+archived_position_summaries\b/i.test(x.sql)).length;
   let rows;
   // Split the crossing group in LOCAL disposable D1 only for an exact 250
   // cost scenario; the remote journal and checkpoints remain unchanged.
   if(seenSummary<250&&seenSummary+count>250){
    check(q.role==='ARCHIVE'&&q.batch.length===2*count&&q.batch.every((x,k)=>k%2===0?/^\s*INSERT\s+INTO\s+archived_position_summaries\b/i.test(x.sql):/^\s*INSERT\s+INTO\s+archived_position_owner_inputs\b/i.test(x.sql)),'UNEXPECTED_250_GROUP_SHAPE');
    const cut=2*(250-seenSummary),partial=await applyLocal(db[q.role],q.batch.slice(0,cut));
    exact250={completeGroups:i-found,partialStatements:cut,summaryCount:250,rows:remaining+partial,reserved:reserved+reserveCost(partial),...(await parity250()),remoteSplitAuthorized:false};
    rows=partial+await applyLocal(db[q.role],q.batch.slice(cut));
   }else rows=await applyLocal(db[q.role],q.batch);
   const cost=reserveCost(rows);costs.push({index:i,rows,cost});remaining+=rows;reserved+=cost;seenSummary+=count;
   if(through250===null&&seenSummary>=250){
    through250={groups:i+1-found,summaryCount:seenSummary,rows:remaining,reserved,...(await parity250())};
    if(seenSummary===250)exact250={...through250,remoteSplitAuthorized:false};
   }
  }
  check(seenSummary===520,'LOCAL_FULL_SUMMARY_MISMATCH');
  const finalLocal={};
  for(const role of Object.keys(NAMES)){
   finalLocal[role]=await snapshot((sql,params)=>localSelect(db[role],sql,params),db[role]);
   const reference=await snapshot((sql,params)=>localSelect(fullDb[role],sql,params),fullDb[role]);
   check(compareSnapshots(reference,finalLocal[role]).ok,'LOCAL_SPLIT_CHANGED_FULL_FIXTURE');
  }
  record({type:'cost-plan',found,remainingGroups:costs.length,remainingRows:remaining,reservedRows:reserved,exact250,through250,localSplitFullParity:true,fullRows:prefixCost+remaining,costs,latestBudget:await budget(),reads,mutations:attempted});
  if(audit){record({type:'audit-complete',prefixDigest,mutations:0,reads});return;}
  if(smoke){
   stage='non-judgment-smoke';check(!state.smoke||['created','telemetry-incomplete','background-failed'].includes(state.smoke.status),'SMOKE_STATE_ALREADY_EXISTS');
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
  check(state.smoke?.status==='smoke-complete','SMOKE_SUCCESS_REQUIRED');
  const start=await budget();check(start.day===initial.day,'UTC_DAY_CHANGED');
  // Charge at least all reservations already recorded for the current UTC day
  // (including a pending write); telemetry can lag.
  const sameDay=state.seedBudget?.day===start.day;
  // Carry the same-day baseline, confirmed actual and all charged reservations.
  // An ambiguous previous response is not a permission to retry; the prefix
  // must be reconciled and actual metadata resolved before any new write.
  check(!state.seedCheckpoint||state.seedCheckpoint.pending===null,'AMBIGUOUS_WRITE_REQUIRES_MANUAL_RECONCILIATION');
  const prior=sameDay?state.seedBudget.chargedNew:0;
  const baseline=sameDay?state.seedBudget.baseline:start.writes;
  const seedPriorActualToday=sameDay?state.seedBudget.seedPriorActualToday:start.seedWrites;
  let confirmedActualNew=sameDay?state.seedBudget.confirmedActualNew:0;
  check([prior,baseline,seedPriorActualToday,confirmedActualNew].every(x=>Number.isSafeInteger(x)&&x>=0),'BAD_DAILY_CHECKPOINT');
  charged=prior;
  const requestedLimit=Number(process.env.COACH_SEED_INTERVAL_LIMIT??5000);
  check(Number.isSafeInteger(requestedLimit)&&requestedLimit>0&&requestedLimit<=LIMIT,'INVALID_INTERVAL_LIMIT');
  const policy=process.env.COACH_SEED_FORECAST_POLICY??'maximum';
  check(['maximum','pace-second'].includes(policy),'UNKNOWN_SEED_POLICY');
  const pace=policy==='pace-second';
  let variant=null,plan=costs;
  if(pace){
   const approval=process.env.COACH_SEED_PACE_APPROVAL;
   const interval=Number(process.env.COACH_SEED_INTERVAL_NUMBER);
   const target=Number(process.env.COACH_SEED_TARGET_BOUNDARY);
   const capacity=JSON.parse(readFileSync(process.env.COACH_SEED_CAPACITY_EVIDENCE,'utf8'));
   validatePaceApproval({approval,interval,day:start.day,target,capacity});
   check(sameDay&&state.seedCheckpoint?.pending===null&&state.seedCheckpoint.next===found&&found>=395&&found<407,'PACE_PRIOR_INTERVAL_REQUIRED');
   plan=costs.filter(x=>x.index<target);
   check(plan.length===target-found&&plan.every((x,i)=>x.index===found+i),'PACE_TARGET_PLAN_MISMATCH');
   variant={approval,interval,target,capacity};
  }
  let intervalCharged=0,intervalLimit=requestedLimit;
  const budgetFor=(b,cost,next=found)=>{
   const input={day:b.day,initialDay:start.day,observed:b.writes,baseline,confirmedActualNew,pendingReserved:state.seedBudget?.pendingReserved??0,seedPriorActualToday,chargedNew:charged,cost,reads:b.reads,paceProjection:b.paceProjection,intervalCharged,intervalLimit};
   if(!pace)return accountBudget(input);
   const remaining=plan.filter(x=>x.index>=next);
   return paceSecondIntervalBudget(input,{...variant,remainingRows:remaining.reduce((n,x)=>n+x.rows,0),remainingReservation:remaining.reduce((n,x)=>n+x.cost,0)});
  };
  const atStart=budgetFor(start,0);
  intervalLimit=atStart.ok?Math.min(requestedLimit,atStart.available):0;
  if(pace){record({type:'pace-second-preflight',target:407,found,safety:atStart,intervalLimit});check(atStart.ok,'PACE_SECOND_TARGET_NOT_FUNDED');}
  state.status='seeding';state.seedCheckpoint=cp;state.seedBudget={day:start.day,baseline,seedPriorActualToday,chargedNew:charged,confirmedActualNew,pendingReserved:0};save(op.state,state);
  record({type:'interval-start',policy,budget:start,safety:budgetFor(start,0),intervalLimit});
  for(const c of plan){
   const q=ordered[c.index],b=await budget();
   const safety=budgetFor(b,c.cost,c.index);
   if(!safety.ok){
    record({type:'budget-stop',next:c.index,budget:b,safety,charged,intervalCharged,nextCost:c.cost,limit:LIMIT,margin:MARGIN});break;
   }
   check(q.role==='ARCHIVE'&&q.batch.every(x=>/^\s*INSERT\s+INTO\s+archived_position_(summaries|owner_inputs)\b/i.test(x.sql)),'UNEXPECTED_REMAINDER_SQL');
   await inventory(); // recheck target immediately before each batch
   const fresh=await budget(),freshSafety=budgetFor(fresh,c.cost,c.index);
   if(!freshSafety.ok){record({type:'budget-stop',next:c.index,budget:fresh,safety:freshSafety,charged,intervalCharged,nextCost:c.cost,limit:LIMIT,margin:MARGIN});break;}
   state.seedCheckpoint={next:c.index,pending:c.index};charged+=c.cost;intervalCharged+=c.cost;state.seedBudget.chargedNew=charged;state.seedBudget.pendingReserved=c.cost;save(op.state,state);
   record({type:'write-reserved',index:c.index,estimatedRows:c.rows,reservation:c.cost,charged,budget:fresh,safety:freshSafety});
   stage='seed-write';
   const result=await api('/d1/database/'+state.ids.ARCHIVE+'/query',{batch:q.batch},true);
   check(Array.isArray(result.result)&&result.result.length===q.batch.length&&result.result.every(x=>x.success===true&&Number.isSafeInteger(x.meta?.rows_written)),'AMBIGUOUS_WRITE_RESULT');
   const actual=result.result.reduce((n,x)=>n+x.meta.rows_written,0);
   check(actual>=0&&actual<=c.cost,'ACTUAL_WRITE_EXCEEDED_RESERVATION');
   confirmedActualNew+=actual;state.seedBudget.confirmedActualNew=confirmedActualNew;state.seedBudget.pendingReserved=0;
   confirmed++;state.seedCheckpoint={next:c.index+1,pending:null};save(op.state,state);
   record({type:'write-confirmed',index:c.index,actual,reserved:c.cost,charged});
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
  record({type:'interval-complete',policy,target:pace?407:ordered.length,next,total:ordered.length,status:state.status,confirmed,attempted,charged,confirmedActualNew,intervalCharged,reads,ids:afterIds,budget:await budget()});
 }catch(e){
  // Never expose exception bodies (may contain SQL or source data).
  record({type:'stop',stage,code:e instanceof SeedStop?e.code:e?.name??'Error',attempted,confirmed,charged,reads});
  throw new SeedStop('SEED_STAGE_STOP');
 }finally{if(runtime)await runtime.dispose();}
}
