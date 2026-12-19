import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {readCoachMemberReport} from '../src/coach-member-report.ts';
import {projectCoachSelfReport} from '../src/coach-self-report.ts';
import {COACH_REPORT_SCHEMA,REBUILD_COACH_CANDIDATES_SQL,REBUILD_COACH_FACTS_SQL} from '../src/coach-report-storage.ts';
function fixture(){
 const sql=new DatabaseSync(':memory:');
 sql.exec('CREATE TABLE valorant_match_rosters(match_id TEXT PRIMARY KEY,ended_at INTEGER,recorded_at INTEGER,map TEXT,act_name TEXT,players_json TEXT,teams_json TEXT);CREATE TABLE valorant_match_round_events(match_id TEXT PRIMARY KEY,rounds_json TEXT,kills_json TEXT,recorded_at INTEGER);CREATE TABLE coach_member_links(riot_id TEXT,match_id TEXT);CREATE TABLE coach_member_queue(match_id TEXT,status TEXT);');
 for(const ddl of COACH_REPORT_SCHEMA)sql.exec(ddl);
 for(let i=0;i<520;i++){
  const id='m'+String(i).padStart(4,'0'),focus=i%2===0?'a':'b';
  const players=Array.from({length:10},(_,j)=>({puuid:j===0?'vdk':j===1?focus:'other'+j,name:j===0?'Dolly':j===1?(focus==='a'?'Aquatopia':'Abema'):'masked',tag:j===0?'SDGs':j===1?(focus==='a'?'toppy':'ttv'):'X',team_id:j<5?'Blue':'Red',agent:j<3?'Sage':'Jett',k:j===0||j===1?1:0,d:j===5||j===6?1:0,a:0,score:200+j,damageDealt:200+i,damageReceived:150+i,hs:1,bs:2,ls:0}));
  const rounds=Array.from({length:20},(_,r)=>({r,winner:r<13?'Blue':'Red',attack:r<12?'Blue':'Red',defense:r<12?'Red':'Blue',context:{v:1,e:{at:1700000000000,p:players.map(p=>({u:p.puuid,v:2000}))}}}));
  const kills=[{r:0,t:1000,killer:'vdk',victim:'other5',assistants:[],w:'Vandal'},{r:0,t:2000,killer:focus,victim:'other6',assistants:[],w:'Vandal'}];
  sql.prepare('INSERT INTO valorant_match_rosters VALUES(?,?,?,?,?,?,?)').run(id,1700000000000+Math.floor(i/2),1700000001000+i,i%3?'Ascent':'Lotus','ACT',JSON.stringify(players),JSON.stringify([{id:'Blue',rounds:13,won:true},{id:'Red',rounds:7,won:false}]));
  sql.prepare('INSERT INTO valorant_match_round_events VALUES(?,?,?,?)').run(id,i%29===0?'[]':JSON.stringify(rounds),i%17===0?'[]':JSON.stringify(kills),1700000002000+i);
 }
 sql.exec(REBUILD_COACH_CANDIDATES_SQL);sql.exec(REBUILD_COACH_FACTS_SQL);
 const db={prepare:q=>({bind:(...args)=>({all:async()=>({results:sql.prepare(q).all(...args)}),first:async()=>sql.prepare(q).get(...args)??null})})};
 return {sql,db};
}
test('full report staged scan/analysis parity for one-account and two-account scopes, 520 rows, 250-window',async()=>{
 const {sql,db}=fixture();
 const coverage={people:[],enabled:true};
 const baseline=process.env.COACH_FIXED_ORACLE_ROOT;
 const old=baseline?await import(pathToFileURL(resolve(baseline,'services/valorant-results/src/coach-member-report.ts')).href):null;
 const oldProject=baseline?await import(pathToFileURL(resolve(baseline,'services/valorant-results/src/coach-self-report.ts')).href):null;
 try{
  for(const [person,accounts] of [['VDK',[{riotId:'Dolly#SDGs',puuid:'vdk'}]],['神戸',[{riotId:'Aquatopia#toppy',puuid:'a'},{riotId:'Abema#ttv',puuid:'b'}]],['Aquatopia',[{riotId:'Aquatopia#toppy',puuid:'a'}]]]){
   const expected=await readCoachMemberReport(db,person,coverage,accounts,undefined,false,true);
   assert.equal(expected.archivedMatches,250);
   if(old){const reference=await old.readCoachMemberReport(db,person,coverage,accounts,undefined,false,true);assert.deepEqual(expected,reference);assert.equal(JSON.stringify(projectCoachSelfReport(expected)),JSON.stringify(oldProject.projectCoachSelfReport(reference)));}
   for(const n of [1,3,8]){
    const staged=await readCoachMemberReport(db,person,coverage,accounts,undefined,false,true,n);
    assert.deepEqual(staged,expected);
    assert.equal(JSON.stringify(projectCoachSelfReport(staged)),JSON.stringify(projectCoachSelfReport(expected)));
   }
  }
 }finally{sql.close();}
});

test('fixed oracle: grouped summaries and bounded form history preserve tie order and sparse stats',async()=>{
 const baseline=process.env.COACH_FIXED_ORACLE_ROOT;if(!baseline)return;
 const old=await import(pathToFileURL(resolve(baseline,'services/valorant-results/src/coach-performance.ts')).href);
 const {coachPerformance}=await import('../src/coach-performance.ts');
 const accounts=[{name:'A',tag:'T',puuid:'a'}];
 const rows=Array.from({length:250},(_,i)=>{
  const p=[{puuid:'a',name:'A',tag:'T',team_id:'Blue',agent:i%3===0?'Sage':'Jett',k:i%17===0?null:1+i%28,d:i%13===0?null:1+i%14,a:i%7,score:1000+i,damageDealt:10.1+i,damageReceived:2.2+i},...Array.from({length:9},(_,j)=>({puuid:'p'+j,team_id:j<4?'Blue':'Red',agent:'Sage',k:j,d:j,a:j}))];
  return {match_id:'m'+i,ended_at:i%37===0?0:1700000000000+Math.floor(i/4),recorded_at:1700000000000+i,map:i%2?'Ascent':'Lotus',players_json:JSON.stringify(p),teams_json:JSON.stringify([{id:'Blue',rounds:13,won:true},{id:'Red',rounds:7,won:false}]),rounds_json:null};
 });
 for(const input of [rows,rows.slice().reverse(),[...rows.slice(0,100),rows[12],...rows.slice(100,249)]]){
  const actual=coachPerformance(input,accounts),expected=old.coachPerformance(input,accounts);
  assert.deepEqual(actual,expected);assert.equal(JSON.stringify(actual),JSON.stringify(expected));
 }
});
