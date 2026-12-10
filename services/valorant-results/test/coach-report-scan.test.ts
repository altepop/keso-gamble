import test from 'node:test';import assert from 'node:assert/strict';import {DatabaseSync} from 'node:sqlite';
import {readCoachIndexedRows,beginCoachReportScan,readCoachReportScanPage,COACH_REPORT_SCHEMA,REBUILD_COACH_CANDIDATES_SQL,REBUILD_COACH_FACTS_SQL} from '../src/coach-report-storage.ts';
function setup(){
 const sql=new DatabaseSync(':memory:');
 sql.exec('CREATE TABLE valorant_match_rosters(match_id TEXT PRIMARY KEY,ended_at INTEGER,recorded_at INTEGER,map TEXT,act_name TEXT,players_json TEXT,teams_json TEXT);CREATE TABLE valorant_match_round_events(match_id TEXT PRIMARY KEY,rounds_json TEXT,kills_json TEXT,recorded_at INTEGER)');
 for(const ddl of COACH_REPORT_SCHEMA)sql.exec(ddl);
 for(let i=0;i<290;i++){
  const id='m'+String(i).padStart(3,'0');
  const ps=[{puuid:'a'},...(i%3===0?[{puuid:'b'}]:i%3===1?[{puuid:'c'}]:[])];
  sql.prepare('INSERT INTO valorant_match_rosters VALUES(?,?,?,?,?,?,?)').run(id,1700000000000+Math.floor(i/4),0,'Ascent',null,JSON.stringify(ps),'[]');
  sql.prepare('INSERT INTO valorant_match_round_events VALUES(?,?,?,?)').run(id,'[]','[]',0);
 }
 sql.exec(REBUILD_COACH_CANDIDATES_SQL);sql.exec(REBUILD_COACH_FACTS_SQL);
 const db={prepare:(q:string)=>({bind:(...args:unknown[])=>({all:async()=>({results:sql.prepare(q).all(...args as never[])})})})} as unknown as D1Database;
 return {sql,db};
}
test('bounded keyset reader equals original top-250 rows for one and overlapping two owners, including timestamp ties',async()=>{
 const {sql,db}=setup();try{
  for(const ids of [['a'],['a','b'],['b','c']])for(const size of [1,3,8]){
   const expected=(await readCoachIndexedRows(db,ids)).results,rows=[];let scan=await beginCoachReportScan(db,ids);
   while(!scan.done){const page=await readCoachReportScanPage(db,ids,scan,size);rows.push(...page.rows);scan=JSON.parse(JSON.stringify(page.next));}
   assert.deepEqual(rows,expected);assert.equal(scan.processed,expected.length);
  }
 }finally{sql.close();}
});
test('scan rejects changed revisions, cross-owner, invalid bounds, and unchanged cursor on oversize',async()=>{
 const {sql,db}=setup();try{
  const start=await beginCoachReportScan(db,['a']);
  await assert.rejects(readCoachReportScanPage(db,['b'],start,1),/cross-owner/);
  await assert.rejects(readCoachReportScanPage(db,['a'],start,9),/Invalid/);
  const page=await readCoachReportScanPage(db,['a'],start,1);
  sql.prepare('UPDATE coach_report_revisions SET revision=revision+1 WHERE puuid=?').run('a');
  await assert.rejects(readCoachReportScanPage(db,['a'],page.next,1),/Stale/);
  assert.equal(start.processed,0);
 }finally{sql.close();}
});
