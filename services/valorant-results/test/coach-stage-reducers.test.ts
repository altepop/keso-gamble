import test from 'node:test';
import assert from 'node:assert/strict';
import {coachPerformance,createCoachPerformanceCheckpoint,advanceCoachPerformance,finishCoachPerformance} from '../src/coach-performance.ts';
import {coachRoundContext,createCoachContextCheckpoint,advanceCoachContext,finishCoachContext} from '../src/coach-round-context.ts';
import {coachRoundSequence,createCoachSequenceCheckpoint,advanceCoachSequence,finishCoachSequence} from '../src/coach-round-sequence.ts';
import {summarizeCoachRounds,createCoachRoundsCheckpoint,advanceCoachRounds,finishCoachRounds} from '../src/coach-round-analysis.ts';
const accounts=[{name:'Dolly',tag:'SDGs',puuid:'synthetic-owner'}];
const fixture=(i:number)=>{
 const players=Array.from({length:10},(_,j)=>({puuid:j===0?'synthetic-owner':'p'+j,name:j===0?'Dolly':null,tag:j===0?'SDGs':null,team_id:j<5?'Blue':'Red',agent:j<3?'Sage':'Jett',k:j===0?1:0,d:j===5?1:0,a:0,score:200+j,casts:{ultimate:0},damageDealt:100+i,damageReceived:90+i,hs:1,bs:2,ls:0}));
 const rounds=Array.from({length:20},(_,r)=>({r,winner:r<13?'Blue':'Red',attack:r<12?'Blue':'Red',defense:r<12?'Red':'Blue',context:{v:1,e:{at:1700000000000,p:players.map(p=>({u:p.puuid,v:2000}))}}}));
 return {match_id:'m'+i,ended_at:1700000000000+i,recorded_at:1700000000100+i,events_recorded_at:1700000000200+i,map:i%2?'Ascent':'Lotus',act_name:'ACT',players_json:JSON.stringify(players),teams_json:JSON.stringify([{id:'Blue',rounds:13,won:true},{id:'Red',rounds:7,won:false}]),rounds_json:JSON.stringify(rounds),kills_json:JSON.stringify([{r:0,t:1000,killer:'synthetic-owner',victim:'p5',assistants:[],w:'Vandal'}])};
};
const rt=<T>(x:T):T=>JSON.parse(JSON.stringify(x));
test('all four staged scan reducers preserve exact outputs through different checkpoint boundaries',()=>{
 const rows=Array.from({length:45},(_,i)=>fixture(i)).reverse();
 rows.splice(5,0,{...rows[4]});rows[8]={...rows[8],kills_json:'[]'};rows[10]={...rows[10],players_json:'bad'};
 const verified=new Set(rows.filter(r=>r.kills_json!=='[]'&&r.players_json!=='bad').map(r=>r.match_id));
 const args=['Dolly','SDGs','synthetic-owner','VDK'] as const;
 const expected=[coachPerformance(rows,accounts),coachRoundContext(rows,accounts,verified),coachRoundSequence(rows,accounts),summarizeCoachRounds(rows,...args)];
 for(const n of [1,3,8]){
  let p=createCoachPerformanceCheckpoint(),c=createCoachContextCheckpoint(),s=createCoachSequenceCheckpoint(),r=createCoachRoundsCheckpoint();
  for(let i=0;i<rows.length;i+=n){
   const part=rows.slice(i,i+n);
   p=rt(advanceCoachPerformance(p,part,accounts));c=rt(advanceCoachContext(c,part,accounts,verified));s=rt(advanceCoachSequence(s,part,accounts));r=rt(advanceCoachRounds(r,part,...args));
  }
  const output=[finishCoachPerformance(p),finishCoachContext(c),finishCoachSequence(s),finishCoachRounds(r)];
  assert.deepEqual(output,expected);
  assert.equal(JSON.stringify(output),JSON.stringify(expected));
  assert.equal(p.processed,rows.length);assert.equal(c.processed,rows.length);assert.equal(s.processed,rows.length);assert.equal(r.processed,rows.length);
 }
});
test('staged scans reject unbounded input, wrong order and stale version without dropping matches',()=>{
 const row=fixture(1),s=createCoachPerformanceCheckpoint();
 assert.throws(()=>advanceCoachPerformance(s,Array(9).fill(row),accounts),/batch/);
 assert.throws(()=>advanceCoachPerformance(s,[{...row,players_json:' '.repeat(262145)}],accounts),/finer-grained/);
 advanceCoachPerformance(s,[row],accounts);
 assert.throws(()=>advanceCoachPerformance(s,[fixture(2)],accounts),/order mismatch/);
 assert.equal(s.processed,1);
 const c=createCoachContextCheckpoint();c.version=999;
 assert.throws(()=>advanceCoachContext(c,[row],accounts,new Set()),/Invalid report checkpoint/);
});
