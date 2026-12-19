// Internal parity harness: serializable scan checkpoints, not a deployed
// multi-invocation job. Each global finish still needs CPU/size validation.
import {coachPerformance,createCoachPerformanceCheckpoint,advanceCoachPerformance,finishCoachPerformance} from './coach-performance.ts';
import {coachRoundContribution,createCoachContributionCheckpoint,advanceCoachContribution,finishCoachContribution} from './coach-round-contribution.ts';
import {coachRoundContext,createCoachContextCheckpoint,advanceCoachContext,finishCoachContext} from './coach-round-context.ts';
import {coachRoundSequence,createCoachSequenceCheckpoint,advanceCoachSequence,finishCoachSequence} from './coach-round-sequence.ts';
import {summarizeCoachRounds,createCoachRoundsCheckpoint,advanceCoachRounds,finishCoachRounds} from './coach-round-analysis.ts';
import {buildCoachMatchTrend} from './coach-match-trend.ts';
const roundtrip=<T>(state:T):T=>JSON.parse(JSON.stringify(state));
export function stagedCoachAnalysis(batchSize:number){
 if(!Number.isSafeInteger(batchSize)||batchSize<1||batchSize>8)throw Error('Invalid staged parity batch');
 function* batches<T>(rows:readonly T[]){for(let i=0;i<rows.length;i+=batchSize)yield rows.slice(i,i+batchSize);}
 const performance:typeof coachPerformance=(rows,accounts,cohort=[])=>{
  let s=createCoachPerformanceCheckpoint();
  for(const batch of batches(rows.slice().sort((a,b)=>b.ended_at-a.ended_at)))s=roundtrip(advanceCoachPerformance(s,batch,accounts,cohort));
  return finishCoachPerformance(s);
 };
 const contribution:typeof coachRoundContribution=(rows,accounts,onVerified)=>{
  let s=createCoachContributionCheckpoint();
  for(const row of rows)s=roundtrip(advanceCoachContribution(s,row,accounts,onVerified));
  return finishCoachContribution(s);
 };
 const context:typeof coachRoundContext=(rows,accounts,verified)=>{
  let s=createCoachContextCheckpoint();
  for(const batch of batches(rows))s=roundtrip(advanceCoachContext(s,batch,accounts,verified));
  return finishCoachContext(s);
 };
 const sequence:typeof coachRoundSequence=(rows,accounts)=>{
  let s=createCoachSequenceCheckpoint();
  for(const batch of batches(rows))s=roundtrip(advanceCoachSequence(s,batch,accounts));
  return finishCoachSequence(s);
 };
 const rounds:typeof summarizeCoachRounds=(rows,name,tag,puuid,label,alternates)=>{
  let s=createCoachRoundsCheckpoint();
  for(const batch of batches(rows))s=roundtrip(advanceCoachRounds(s,batch,name,tag,puuid,label,alternates));
  return finishCoachRounds(s);
 };
 const trend:typeof buildCoachMatchTrend=(rows,accounts,max=20)=>{
  let out:ReturnType<typeof buildCoachMatchTrend>=[];
  for(const batch of batches(rows)){if(out.length>=max)break;out=roundtrip([...out,...buildCoachMatchTrend(batch,accounts,max-out.length)]);}
  return out;
 };
 return {performance,contribution,context,sequence,rounds,trend};
}
