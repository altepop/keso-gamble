// Isolated local prototype. Only exact per-match observations, never a finished report.
// Reuse the existing validated one-match reducers; merge in the original scan order.
import assert from 'node:assert/strict';
import {createCoachContributionCheckpoint,advanceCoachContribution,finishCoachContribution} from '../src/coach-round-contribution.ts';
import {createCoachContextCheckpoint,advanceCoachContext,finishCoachContext} from '../src/coach-round-context.ts';
import {createCoachSequenceCheckpoint,advanceCoachSequence,finishCoachSequence} from '../src/coach-round-sequence.ts';
import {createCoachPerformanceCheckpoint,advanceCoachPerformance,finishCoachPerformance} from '../src/coach-performance.ts';
import {createCoachRoundsCheckpoint,advanceCoachRounds,finishCoachRounds} from '../src/coach-round-analysis.ts';
import {buildCoachMatchTrend} from '../src/coach-match-trend.ts';
const clone=x=>JSON.parse(JSON.stringify(x));
const integer=x=>Number.isSafeInteger(x)&&x>=0;
const add=(a,b)=>{assert.ok(integer(a)&&integer(b)&&integer(a+b),'Non-exact count merge');return a+b;};
const keys=(x,expected)=>assert.deepEqual(Object.keys(x).sort(),expected.split(' ').sort(),'Unexpected reducer field');
// Explicitly designated counter-only subtrees. No floating-point observations
// enter this function. Static descriptors and null placeholders must agree.
function counts(a,b){
 if(typeof b==='number')return add(a??0,b);
 if(b===null||typeof b==='string'){assert.ok(a===undefined||a===b,'Static field mismatch');return b;}
 assert.ok(b&&typeof b==='object'&&!Array.isArray(b),'Unclassified merge field');
 const out=a??{};
 for(const [k,v] of Object.entries(b)){assert.ok(!['__proto__','constructor','prototype'].includes(k));out[k]=counts(Object.hasOwn(out,k)?out[k]:undefined,v);}
 return out;
}
function times(a,b){if(!b)return a;if(!a)return clone(b);return {oldest:Math.min(a.oldest,b.oldest),newest:Math.max(a.newest,b.newest)};}
function timed(a,b){for(const [k,v] of Object.entries(b)){if(k==='recordedAt')a[k]=times(a[k],v);else a[k]=counts(a[k],v);}return a;}
function mergeMap(a,b,merge=counts){const m=new Map(a);for(const [k,v] of b)m.set(k,m.has(k)?merge(m.get(k),v):clone(v));return [...m];}
function pushUnique(a,b){for(const x of b){assert.ok(!a.includes(x),'Duplicate projected match');a.push(x);}}
const append=(a,b,cap=Infinity)=>{for(const x of b){if(a.length>=cap)break;a.push(x);}};
export function mergePerformance(a,b){
 keys(b,'version processed lastEndedAt seen excluded peerGroups peerExcluded matches stamps');
 assert.equal(b.processed,1);assert.equal(b.version,a.version);
 assert.ok(a.lastEndedAt===null||b.lastEndedAt<=a.lastEndedAt,'Performance order mismatch');
 a.processed++;a.lastEndedAt=b.lastEndedAt;pushUnique(a.seen,b.seen);counts(a.excluded,b.excluded);counts(a.peerExcluded,b.peerExcluded);
 a.peerGroups=mergeMap(a.peerGroups,b.peerGroups);append(a.matches,b.matches);append(a.stamps,b.stamps);return a;
}
export function mergeContribution(a,b){
 keys(b,'version processed seen excluded stamps histogram matches rounds noDeath multiWins multiKnown assistQuality combatFollowup sides');
 assert.equal(b.processed,1);assert.equal(a.version,b.version);a.processed++;pushUnique(a.seen,b.seen);append(a.stamps,b.stamps);counts(a.excluded,b.excluded);
 assert.equal(b.histogram.length,a.histogram.length);a.histogram=a.histogram.map((v,i)=>add(v,b.histogram[i]));
 for(const k of ['matches','rounds','noDeath','multiWins','multiKnown'])a[k]=add(a[k],b[k]);
 for(const k of ['assistQuality','combatFollowup','sides'])counts(a[k],b[k]);return a;
}
export function mergeContext(a,b){
 keys(b,'version processed bands matchAbilities abilities spike quality weapons pistols pistolTime lowWithArmedPeers peerComparableRounds pistolCandidateRounds pistolMatches seen weaponCounts');
 assert.equal(b.processed,1);assert.equal(a.version,b.version);a.processed++;pushUnique(a.seen,b.seen);
 for(let i=0;i<a.bands.length;i++)counts(a.bands[i],b.bands[i]);
 for(const k of ['matchAbilities','abilities','spike'])for(const key of Object.keys(b[k]))timed(a[k][key],b[k][key]);
 const {metricCoverage,economy,abilities,...q}=b.quality;assert.equal(metricCoverage.length,0);counts(a.quality,q);timed(a.quality.economy,economy);timed(a.quality.abilities,abilities);
 const {counts:unused,...weapon}=b.weapons;assert.equal(unused.length,0);timed(a.weapons,weapon);counts(a.pistols,b.pistols);timed(a.pistolTime,b.pistolTime);
 for(const k of ['lowWithArmedPeers','peerComparableRounds','pistolCandidateRounds','pistolMatches'])a[k]=add(a[k],b[k]);
 a.weaponCounts=mergeMap(a.weaponCounts,b.weaponCounts,add);return a;
}
export function mergeSequence(a,b){
 keys(b,'version processed matches excludedMatches kast advantage advantageLossRefs postPlant ult snowball pistolFlip firstBlood tiers latest');
 assert.equal(b.processed,1);assert.equal(a.version,b.version);a.processed++;a.matches=add(a.matches,b.matches);a.excludedMatches=add(a.excludedMatches,b.excludedMatches);
 counts(a.kast,b.kast);counts(a.advantage,b.advantage);append(a.advantageLossRefs,b.advantageLossRefs);
 for(const [k,ref,cap] of [['postPlant','lossRefs',6],['ult','lossRefs',6],['snowball','refs',6],['pistolFlip','againstRefs',4],['firstBlood','lostRefs',6]]){
  const {[ref]:refs,...rest}=b[k];counts(a[k],rest);append(a[k][ref],refs,cap);
 }
 a.tiers=mergeMap(a.tiers,b.tiers);if(!a.latest&&b.latest)a.latest=b.latest;return a;
}
export function mergeRounds(a,b){
 keys(b,'version processed overall archivedMatches usableMatches invalidMatches roundDataMissing killDataMissing maps compositions individual individualMapAgent');
 assert.equal(b.processed,1);assert.equal(a.version,b.version);a.processed++;counts(a.overall,b.overall);
 for(const k of ['archivedMatches','usableMatches','invalidMatches','roundDataMissing','killDataMissing'])a[k]=add(a[k],b[k]);
 for(const k of ['maps','compositions','individual','individualMapAgent'])a[k]=mergeMap(a[k],b[k]);return a;
}
const eventMissing=(count,json)=>count==null?(()=>{try{const v=JSON.parse(json??'null');return !Array.isArray(v)||!v.length;}catch{return true;}})():count===0;
export function projectMatch(row,accounts,person='VDK'){
 assert.ok(accounts.length>=1&&accounts.length<=2);
 const masked=clone(row);
 try{masked.players_json=JSON.stringify(JSON.parse(masked.players_json).map(p=>accounts.some(a=>a.puuid===p.puuid)?p:{...p,name:null,tag:null}));}catch{masked.players_json='[]';}
 const [primary,...alternates]=accounts;
 let observation=null;
 const contribution=advanceCoachContribution(createCoachContributionCheckpoint(),masked,accounts,(_r,o)=>{observation=o;});
 const performance=advanceCoachPerformance(createCoachPerformanceCheckpoint(),[masked],accounts,[]);
 const context=advanceCoachContext(createCoachContextCheckpoint(),[masked],accounts,new Set(observation?[row.match_id]:[]));
 const sequence=observation?advanceCoachSequence(createCoachSequenceCheckpoint(),[masked],accounts):null;
 const rounds=observation?advanceCoachRounds(createCoachRoundsCheckpoint(),[masked],primary.name,primary.tag,primary.puuid??undefined,person,alternates.map(a=>({...a,puuid:a.puuid??undefined}))):null;
 const trend=observation?buildCoachMatchTrend([masked],accounts,1).map(({date,...x})=>x):[];
 // Keep only metadata needed for collision/coverage; no raw roster or events.
 return clone({version:1,match_id:row.match_id,ended_at:row.ended_at,roundMissing:eventMissing(row.round_count,row.rounds_json),killMissing:eventMissing(row.kill_count,row.kills_json),performance,contribution,context,observation,sequence,rounds,trend});
}
export function makeStub(x){return {match_id:x.match_id,ended_at:x.ended_at,recorded_at:0,map:null,act_name:null,players_json:'[]',teams_json:null,rounds_json:null,kills_json:null,events_recorded_at:null,round_count:x.roundMissing?0:1,kill_count:x.killMissing?0:1};}
export function sufficientAnalysis(projected,batchSize=14){
 assert.ok(Number.isSafeInteger(batchSize)&&batchSize>=1&&batchSize<=18);
 const byId=new Map(projected.map(x=>[x.match_id,x]));assert.equal(byId.size,projected.length);
 const metrics={maxCheckpointBytes:0,checkpointOversize:0,checkpoints:0};
 function lookup(row){const x=byId.get(row.match_id);assert.ok(x&&x.version===1&&x.ended_at===row.ended_at);return x;}
 function aggregate(rows,create,merge,key){
  let state=create();
  for(let i=0;i<rows.length;i+=batchSize){
   for(const r of rows.slice(i,i+batchSize)){const v=lookup(r)[key];assert.ok(v,'Missing projected observation');merge(state,clone(v));}
   const json=JSON.stringify(state),n=Buffer.byteLength(json,'utf8');metrics.maxCheckpointBytes=Math.max(metrics.maxCheckpointBytes,n);metrics.checkpoints++;if(n>262144)metrics.checkpointOversize++;state=JSON.parse(json);
  }return state;
 }
 const analysis={
  performance(rows){return finishCoachPerformance(aggregate(rows.slice().sort((a,b)=>b.ended_at-a.ended_at),createCoachPerformanceCheckpoint,mergePerformance,'performance'));},
  contribution(rows,_accounts,onVerified){const s=aggregate(rows,createCoachContributionCheckpoint,mergeContribution,'contribution');for(const r of rows){const o=lookup(r).observation;if(o)onVerified?.(r,clone(o));}return finishCoachContribution(s);},
  context(rows,_accounts,verified){for(const r of rows)assert.equal(verified.has(r.match_id),Boolean(lookup(r).observation));return finishCoachContext(aggregate(rows,createCoachContextCheckpoint,mergeContext,'context'));},
  sequence(rows){return finishCoachSequence(aggregate(rows,createCoachSequenceCheckpoint,mergeSequence,'sequence'));},
  rounds(rows){return finishCoachRounds(aggregate(rows,createCoachRoundsCheckpoint,mergeRounds,'rounds'));},
  trend(rows,_accounts,max=20){const out=[];for(const r of rows){for(const point of lookup(r).trend){if(out.length>=max)return out;const ms=r.ended_at;const date=Number.isFinite(ms)&&ms>0&&ms<=Date.now()+86400000?new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',month:'numeric',day:'numeric'}).format(ms):'日付不明';out.push({date,...point});}}return out;}
 };
 return {analysis,metrics};
}
