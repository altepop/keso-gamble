import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {coachReportSectionResponse,COACH_REPORT_SCHEMA,REBUILD_COACH_CANDIDATES_SQL,readCoachIndexedRows,readCoachReportSection,rebuildCoachReportSections} from '../src/coach-report-storage.ts';
function fixture(){
 const sql=new DatabaseSync(':memory:');
 sql.exec('CREATE TABLE valorant_match_rosters(match_id TEXT PRIMARY KEY,ended_at INTEGER,recorded_at INTEGER,map TEXT,act_name TEXT,players_json TEXT,teams_json TEXT); CREATE TABLE valorant_match_round_events(match_id TEXT PRIMARY KEY,rounds_json TEXT,kills_json TEXT,recorded_at INTEGER);');
 const stmt=(text:string,args:any[]=[])=>({bind:(...p:any[])=>stmt(text,p),all:async()=>({results:sql.prepare(text).all(...args)}),
 first:async()=>sql.prepare(text).get(...args)??null,run:async()=>({meta:{changes:Number(sql.prepare(text).run(...args).changes)}})});
 return {sql,db:{prepare:stmt} as unknown as D1Database};
}
test('owner index backfill and triggers preserve deduplication and freshest ordering',async()=>{
 const {sql,db}=fixture();try{
  const match=sql.prepare('INSERT INTO valorant_match_rosters VALUES (?,?,0,NULL,NULL,?,NULL)');
  match.run('old',100,JSON.stringify([{puuid:'one'}]));
  for(const ddl of COACH_REPORT_SCHEMA)sql.exec(ddl);
  sql.exec(REBUILD_COACH_CANDIDATES_SQL);
  match.run('both',200,JSON.stringify([{puuid:'one'},{puuid:'two'}]));
  match.run('other',300,JSON.stringify([{puuid:'foreign'}]));
  assert.deepEqual((await readCoachIndexedRows(db,['one','two'])).results.map(x=>x.match_id),['both','old']);
  assert.deepEqual((await readCoachIndexedRows(db,['one','two'],1)).results.map(x=>x.match_id),['both']);
  sql.prepare('UPDATE valorant_match_rosters SET players_json=? WHERE match_id=?').run(JSON.stringify([{puuid:'foreign'}]),'both');
  assert.deepEqual((await readCoachIndexedRows(db,['one','two'])).results.map(x=>x.match_id),['old']);
 }finally{sql.close();}
});
test('round facts commit with raw events and snapshot publishing rejects stale input',async()=>{
 const {sql,db}=fixture();try{
  for(const ddl of COACH_REPORT_SCHEMA)sql.exec(ddl);
  sql.prepare("INSERT INTO valorant_match_rosters VALUES ('m',100,0,NULL,NULL,?,NULL)").run(JSON.stringify([{puuid:'one'}]));
  sql.exec("INSERT INTO valorant_match_round_events VALUES ('m','[{}]','[{},{}]',1)");
  assert.equal((await readCoachIndexedRows(db,['one'])).results[0].kill_count,2);
  assert.equal(await rebuildCoachReportSections(db,['one'],async()=>({archivedMatches:1,roundContribution:{rounds:1},matchTrend:[]})),true);
  assert.deepEqual(JSON.parse((await readCoachReportSection(db,['one'],'rounds'))!),{roundContribution:{rounds:1}});
  assert.equal(await readCoachReportSection(db,['foreign'],'rounds'),null);
  assert.equal(await rebuildCoachReportSections(db,['one'],async()=>{
   sql.exec("UPDATE valorant_match_round_events SET kills_json='[{}]',recorded_at=2 WHERE match_id='m'");
   return {archivedMatches:1,roundContribution:{rounds:1}};
  }),false);
  assert.equal(await readCoachReportSection(db,['one'],'rounds'),null);
  assert.equal((await readCoachIndexedRows(db,['one'])).results[0].kill_count,1);
 }finally{sql.close();}
});

test('preformatted private section preserves the authorized projection and HTTP policy',async()=>{
 const authoritative={roundContribution:{rounds:3},fullDiagnosis:{items:[{title:'見直します。'}]}};
 const snapshot={payload:JSON.stringify(authoritative),revision:'[17,21]'};
 const response=coachReportSectionResponse('rounds',snapshot,{'Cache-Control':'no-store','Vary':'Origin'});
 assert.equal(response.headers.get('Content-Type'),'application/json; charset=utf-8');
 assert.equal(response.headers.get('Cache-Control'),'no-store');
 assert.equal(response.headers.get('Vary'),'Origin');
 assert.deepEqual(await response.json(),{section:'rounds',revision:'[17,21]',data:authoritative});
});

test('saved round counters and full diagnosis are sent as separate versioned payloads',async()=>{
 const {sql,db}=fixture();try{
  for(const ddl of COACH_REPORT_SCHEMA)sql.exec(ddl);
  const value={roundContribution:{rounds:7},roundSequence:{matches:2},fullDiagnosis:{items:[{title:'改善点'}]},
   roundContext:{economy:{rounds:4}},matchFeedback:{sessions:[]}};
  assert.equal(await rebuildCoachReportSections(db,['owner'],async()=>value),true);
  assert.deepEqual(JSON.parse((await readCoachReportSection(db,['owner'],'rounds'))!),{roundContribution:value.roundContribution,roundSequence:value.roundSequence});
  assert.deepEqual(JSON.parse((await readCoachReportSection(db,['owner'],'round-detail'))!),{fullDiagnosis:value.fullDiagnosis,roundContext:value.roundContext});
  assert.deepEqual(JSON.parse((await readCoachReportSection(db,['owner'],'details'))!),{matchFeedback:value.matchFeedback});
 }finally{sql.close();}
});