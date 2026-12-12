import test from 'node:test';
import assert from 'node:assert/strict';
import {projectMatch,makeStub,sufficientAnalysis} from '../scripts/coach-sufficient-statistics-local.mjs';
import {coachPerformance} from '../src/coach-performance.ts';
import {coachRoundContribution} from '../src/coach-round-contribution.ts';
import {coachRoundContext} from '../src/coach-round-context.ts';
import {coachRoundSequence} from '../src/coach-round-sequence.ts';
import {summarizeCoachRounds} from '../src/coach-round-analysis.ts';
import {buildCoachMatchTrend} from '../src/coach-match-trend.ts';
const accounts=[{name:'Dolly',tag:'SDGs',puuid:'owner-a'},{name:'Abema',tag:'ttv',puuid:'owner-b'}];
const mask=(row,owners)=>{const x=structuredClone(row);try{x.players_json=JSON.stringify(JSON.parse(x.players_json).map(p=>owners.some(a=>a.puuid===p.puuid)?p:{...p,name:null,tag:null}));}catch{x.players_json='[]';}return x;};
function fixture(i){
 const me=i%2?'owner-a':'owner-b',own=accounts.find(x=>x.puuid===me),time=1700000000000+Math.floor(i/3);
 const ps=[{puuid:me,name:own.name,tag:own.tag,team_id:'Blue',agent:'Sage',k:2,d:1,a:0,score:2000,damageDealt:150.125+i,damageReceived:20.25+i,hs:1,bs:3,ls:0,casts:{ultimate:1},castsAt:time},...Array.from({length:9},(_,j)=>({puuid:'p'+j,team_id:j<4?'Blue':'Red',agent:'Sage',k:j===6?1:0,d:j===4||j===5?1:0,a:0,score:100+j}))];
 const rounds=Array.from({length:13},(_,r)=>({r,winner:r<7?'Red':'Blue',attack:r<12?'Blue':'Red',defense:r<12?'Red':'Blue',context:{v:1,e:{at:time,p:ps.map((p,j)=>({u:p.puuid,v:j?5000:800}))},a:{at:time,p:ps.map(p=>({u:p.puuid,ultimate:r===0&&p.puuid===me?1:0}))}}}));
 const kills=[{r:0,t:1000,killer:me,victim:'p4',assistants:[],w:'Vandal',wAt:time},{r:0,t:2000,killer:me,victim:'p5',assistants:[],w:'Vandal',wAt:time},{r:0,t:3000,killer:'p6',victim:me,assistants:[],w:'Vandal',wAt:time}];
 return {match_id:'m'+i,ended_at:time,recorded_at:time,events_recorded_at:time,map:i%3?'Ascent':'Lotus',act_name:'ACT',players_json:JSON.stringify(ps),teams_json:JSON.stringify([{id:'Blue',rounds:6,won:false},{id:'Red',rounds:7,won:true}]),rounds_json:JSON.stringify(rounds),kills_json:JSON.stringify(kills),round_count:null,kill_count:null};
}
test('sufficient per-match reducers reproduce all six analyses across valid and partial two-account matches',()=>{
 const rows=Array.from({length:45},(_,i)=>fixture(i)).reverse();
 rows[3]={...rows[3],kills_json:'[]'};rows[7]={...rows[7],players_json:'bad'};rows[11]={...rows[11],rounds_json:null};rows[12]={...rows[12],events_recorded_at:null};
 const raw=rows.map(x=>mask(x,accounts)),valid=[];
 const contribution=coachRoundContribution(raw,accounts,(r,o)=>valid.push([r.match_id,o]));
 assert.ok(valid.length>30,'Expected verified combat coverage');
 const verified=new Set(valid.map(x=>x[0])),verifiedRows=raw.filter(r=>verified.has(r.match_id));
 const alternate=[{name:'Abema',tag:'ttv',puuid:'owner-b'}];
 const expected=[coachPerformance(raw,accounts),contribution,coachRoundContext(raw,accounts,verified),coachRoundSequence(verifiedRows,accounts),summarizeCoachRounds(verifiedRows,'Dolly','SDGs','owner-a','神戸',alternate),buildCoachMatchTrend(verifiedRows,accounts)];
 const projected=rows.map(row=>projectMatch(row,accounts,'神戸')),stubs=projected.map(makeStub),v=stubs.filter(r=>verified.has(r.match_id));
 for(const n of [1,8,14,18]){
  const {analysis:a}=sufficientAnalysis(projected,n),observations=[];
  const actual=[a.performance(stubs),a.contribution(stubs,accounts,(r,o)=>observations.push([r.match_id,o])),a.context(stubs,accounts,verified),a.sequence(v),a.rounds(v),a.trend(v)];
  assert.deepEqual(actual,expected);assert.equal(JSON.stringify(actual),JSON.stringify(expected));assert.deepEqual(observations,valid);
 }
 assert.throws(()=>sufficientAnalysis([...projected,projected[0]]),/Expected values/);
});
