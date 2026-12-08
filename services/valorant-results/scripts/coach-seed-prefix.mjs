// #950: deterministic prefix comparison and budget/checkpoint primitives.
// No cloud write or resource operation is reachable from this module.
import {createHash} from 'node:crypto';
export const LIMIT=40000,MARGIN=5000;
export const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
export class SeedStop extends Error{constructor(code){super(code);this.name='SeedStop';this.code=code;}}
export function check(ok,code){if(!ok)throw new SeedStop(code);}
const ident=x=>{check(typeof x==='string'&&/^[a-zA-Z0-9_]+$/.test(x),'BAD_IDENTIFIER');return '"'+x+'"';};
const value=x=>{check(x===null||typeof x==='string'||(typeof x==='number'&&Number.isFinite(x)),'UNSUPPORTED_ROW_VALUE');return x;};
export const SCHEMA_SQL="SELECT type,name,tbl_name,sql FROM sqlite_master WHERE substr(name,1,7)<>'sqlite_' AND substr(name,1,4)<>'_cf_' ORDER BY type,name";
export async function localSelect(db,sql,params=[]){return (await db.prepare(sql).bind(...params).all()).results;}
export async function snapshot(select,localDb){
 const schema=await select(SCHEMA_SQL,[]);
 check(Array.isArray(schema)&&schema.every(x=>['table','index','trigger','view'].includes(x.type)&&typeof x.name==='string'),'UNEXPECTED_SCHEMA');
 const tables=[];
 for(const table of schema.filter(x=>x.type==='table')){
  const name=ident(table.name),info=await localSelect(localDb,'PRAGMA table_info('+name+')');
  check(info.length>0,'UNEXPECTED_TABLE');
  const columns=info.map(x=>x.name).sort();
  const key=info.filter(x=>x.pk>0).sort((a,b)=>a.pk-b.pk).map(x=>x.name);
  // The fixture uses CREATE TABLE AS SELECT followed by UNIQUE match_id.
  if(!key.length&&['bench_full_rosters','bench_full_rounds'].includes(table.name))key.push('match_id');
  check(key.length>0&&key.every(x=>columns.includes(x)),'UNKNOWN_PRIMARY_KEY');
  const count=Number((await select('SELECT COUNT(*) AS n FROM '+name,[]))[0]?.n);
  check(Number.isSafeInteger(count)&&count>=0&&count<=100000,'UNEXPECTED_ROW_COUNT');
  const pkh=createHash('sha256'),datah=createHash('sha256'),ks=key.map(ident).join(','),cs=columns.map(ident).join(',');
  const limit=/report_sections|round_detail_bodies/.test(table.name)?1:/archived_positions|evidence|rosters|round_events|full_rounds|owner_pages|rollup_bodies/.test(table.name)?8:32;
  let last=null,n=0;
  for(;;){
   const filter=last===null?'':' WHERE ('+ks+') > ('+key.map(()=>'?').join(',')+')';
   const rows=await select('SELECT '+cs+' FROM '+name+filter+' ORDER BY '+ks+' LIMIT '+limit,last??[]);
   check(Array.isArray(rows)&&rows.length<=limit,'BAD_PAGE');
   for(const row of rows){
    check(Object.keys(row).length===columns.length&&columns.every(c=>Object.hasOwn(row,c)),'ROW_COLUMNS_MISMATCH');
    const pk=key.map(c=>value(row[c]));
    check(pk.every(x=>x!==null)&&(last===null||JSON.stringify(pk)!==JSON.stringify(last)),'INVALID_PRIMARY_KEY');
    pkh.update(JSON.stringify(pk)+'\n');datah.update(JSON.stringify(columns.map(c=>value(row[c])))+'\n');
    last=pk;n++;
   }
   check(n<=count,'ROW_COUNT_CHANGED');
   if(rows.length<limit)break;
  }
  check(n===count,'ROW_COUNT_MISMATCH');
  tables.push({name:table.name,count:n,pkHash:pkh.digest('hex'),contentHash:datah.digest('hex')});
 }
 return {schemaHash:hash(schema.map(x=>[x.type,x.name,x.tbl_name,x.sql])),tables};
}
export function compareSnapshots(local,remote){
 const differences=local.tables.filter((x,i)=>JSON.stringify(x)!==JSON.stringify(remote.tables[i])).map(x=>x.name);
 const ok=local.schemaHash===remote.schemaHash&&local.tables.length===remote.tables.length&&differences.length===0;
 return {ok,localDigest:hash(local),remoteDigest:hash(remote),tables:local.tables.length,rows:local.tables.reduce((n,x)=>n+x.count,0),differences};
}
export function orderedJournal(journal){
 return [...journal.PRIMARY.map(batch=>({role:'PRIMARY',batch})),...journal.ARCHIVE.map(batch=>({role:'ARCHIVE',batch}))];
}
export function prefixCandidates(ordered,summaryCount){
 check(Number.isSafeInteger(summaryCount)&&summaryCount>=104&&summaryCount<=520,'INVALID_SUMMARY_COUNT');
 let n=0;const candidates=[];
 for(let i=0;i<ordered.length;i++){
  if(ordered[i].role==='ARCHIVE')n+=ordered[i].batch.filter(q=>/^\s*INSERT\s+INTO\s+archived_position_summaries\b/i.test(q.sql)).length;
  if(n===summaryCount&&ordered[i].role==='ARCHIVE')candidates.push(i+1);
 }
 check(n===520&&candidates.length===1,'PREFIX_NOT_UNIQUE');
 return candidates[0];
}
export function reconcileCheckpoint(checkpoint,found){
 check(Number.isSafeInteger(found)&&found>=0,'INVALID_PREFIX');
 if(!checkpoint)return {next:found,pending:null};
 check(Number.isSafeInteger(checkpoint.next)&&checkpoint.next>=0,'BAD_CHECKPOINT');
 if(checkpoint.pending===null){check(found===checkpoint.next,'CHECKPOINT_PREFIX_MISMATCH');return {next:found,pending:null};}
 check(checkpoint.pending===checkpoint.next&&(found===checkpoint.next||found===checkpoint.next+1),'AMBIGUOUS_PREFIX_MISMATCH');
 return {next:found,pending:null};
}
export function reserveCost(rows){
 check(Number.isSafeInteger(rows)&&rows>=0,'INVALID_COST');
 return Math.ceil(rows*1.2)+32;
}
export function accountBudget({day,initialDay,observed,baseline,confirmedActualNew,pendingReserved,seedPriorActualToday,chargedNew,cost,reads,paceProjection,intervalCharged=0,intervalLimit=LIMIT,readLimit=2300000}){
 check([observed,baseline,confirmedActualNew,pendingReserved,seedPriorActualToday,chargedNew,cost,reads,paceProjection,intervalCharged,intervalLimit].every(x=>Number.isSafeInteger(x)&&x>=0),'INVALID_BUDGET');
 check([2300000,3400000].includes(readLimit)&&intervalLimit<=LIMIT&&confirmedActualNew+pendingReserved<=chargedNew&&seedPriorActualToday<=baseline,'INVALID_BUDGET_STATE');
 const conservative=Math.max(observed,baseline+confirmedActualNew+pendingReserved);
 const seedActualToday=seedPriorActualToday+confirmedActualNew+pendingReserved;
 const productionAccrued=Math.max(0,conservative-seedActualToday);
 const forecastTotal=Math.max(52545,paceProjection);
 const productionRemainder=Math.max(0,forecastTotal-productionAccrued);
 const accountRoom=100000-conservative-MARGIN-productionRemainder;
 const available=Math.max(0,Math.min(LIMIT-chargedNew,intervalLimit-intervalCharged,accountRoom));
 return {ok:day===initialDay&&reads<=readLimit&&cost<=available&&accountRoom>=0&&chargedNew+cost<=LIMIT&&intervalCharged+cost<=intervalLimit,conservative,seedActualToday,productionAccrued,forecastTotal,productionRemainder,accountRoom,available,chargedNew,pendingReserved,confirmedActualNew};
}
export function canReserve(input){return accountBudget(input).ok;}
export async function applyLocal(db,batch){
 const r=await db.batch(batch.map(q=>db.prepare(q.sql).bind(...q.params)));
 check(Array.isArray(r)&&r.length===batch.length&&r.every(x=>x.success===true&&Number.isSafeInteger(x.meta?.rows_written)&&x.meta.rows_written>=0),'LOCAL_REPLAY_FAILED');
 return r.reduce((n,x)=>n+x.meta.rows_written,0);
}

export const PACE_POLICY='USER-EXPLICIT-2026-12-08-SECOND-INTERVAL-PACE';
export function validatePaceApproval({approval,interval,day,target,capacity}){
 check(approval===PACE_POLICY&&interval===2&&day==='2026-12-08'&&target===407,'PACE_APPROVAL_REQUIRED');
 const stamp=Date.parse(capacity?.utc??'');
 check(capacity?.day===day&&Number.isFinite(stamp)&&stamp>=Date.parse(day+'T06:00:00Z')&&stamp<Date.parse(day+'T15:00:00Z')&&capacity.completeHistory===true&&capacity.estimated===true&&capacity.mutations===0,'PACE_15H_EVIDENCE_REQUIRED');
 check(Number.isFinite(capacity.historicalMean)&&capacity.historicalMean>=0&&Number.isFinite(capacity.todayRate)&&capacity.todayRate>=0,'PACE_HISTORY_UNAVAILABLE');
 const t=capacity.today;
 check(t&&[t.totalWrites,t.seedWrites,t.nonSeedWrites].every(x=>Number.isSafeInteger(x)&&x>=0)&&t.seedWrites+t.nonSeedWrites===t.totalWrites,'PACE_BREAKDOWN_INVALID');
 return {referencePace:Math.ceil(capacity.todayRate*24),historicalMean:Math.max(44256,Math.ceil(capacity.historicalMean))};
}
export function paceSecondIntervalBudget(input,{approval,interval,target,capacity,remainingRows,remainingReservation}){
 const proof=validatePaceApproval({approval,interval,day:input.day,target,capacity});
 check([remainingRows,remainingReservation].every(x=>Number.isSafeInteger(x)&&x>=0)&&remainingRows<=remainingReservation&&input.cost<=remainingReservation,'PACE_TARGET_COST_INVALID');
 const base=accountBudget(input);
 const forecastTotal=Math.max(input.paceProjection,proof.referencePace);
 const productionRemainder=Math.max(0,forecastTotal-base.productionAccrued);
 const averageRemainder=Math.max(0,proof.historicalMean-base.productionAccrued);
 const projectedTotal=base.conservative+productionRemainder+remainingRows;
 const averageTotal=base.conservative+averageRemainder+remainingRows;
 // The exact user scenario is evaluated on the local actual-row estimate.
 // Independently reserve the full remaining target using the inflated per-group
 // costs, so passing a scenario does not spend unreserved D1 capacity.
 const accountRoom=Math.min(100000-base.conservative-MARGIN-productionRemainder,100000-base.conservative-averageRemainder);
 const available=Math.max(0,Math.min(LIMIT-input.chargedNew,(input.intervalLimit??LIMIT)-(input.intervalCharged??0),accountRoom));
 const scenarioA=projectedTotal+MARGIN<=100000,scenarioB=averageTotal<=100000;
 return {...base,policy:PACE_POLICY,forecastTotal,productionRemainder,averageRemainder,projectedTotal,averageTotal,scenarioA,scenarioB,accountRoom,available,remainingRows,remainingReservation,ok:input.day===input.initialDay&&input.reads<=(input.readLimit??2300000)&&scenarioA&&scenarioB&&remainingReservation<=available&&accountRoom>=0};
}
