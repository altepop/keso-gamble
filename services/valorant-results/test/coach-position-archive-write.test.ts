import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {activePositionArchive,recordArchivedCompetitivePositions,packPosition} from '../src/coach-position-archive-write.ts';
import {readOwnedPositionEvidence,decodeArchivedPosition} from '../src/coach-position-archive-read.ts';
import {compactCompetitivePositions} from '../src/coach-position-storage.ts';
import {projectPositionEvidence,POSITION_INDEX_SCHEMA,ARCHIVE_VARIANT_SCHEMA} from '../src/coach-position-projection.ts';
import {coachOwnPositionCoverage} from '../src/coach-own-position-coverage.ts';
import {coachPositionEventParity} from '../src/coach-position-event-parity.ts';
import {POSITION_ROLLUP_SCHEMA,POSITION_ROLLUP_VERSION,parsePositionCursor,positionOwnerKey,readPositionPage,readPositionRollup,readPositionRollupBody} from '../src/coach-position-rollup.ts';
import {attachPositionSummaries,POSITION_SUMMARY_SCHEMA} from '../src/coach-position-summary.ts';
function match():any{
 const players=Array.from({length:10},(_,i)=>({puuid:'p'+i,team_id:i<5?'Blue':'Red'}));
 return {metadata:{match_id:'m1',queue:{id:'competitive'},is_completed:true},players,kills:[{round:1,time_in_round_in_ms:1000,killer:{puuid:'p0'},victim:{puuid:'p9'},location:{x:-20,y:0},player_locations:players.slice(0,6).map((p,i)=>({player:{puuid:p.puuid},location:{x:i,y:-i},view_radians:1.25}))}]};
}
function fixture(schema:string){
 const sql=new DatabaseSync(':memory:');sql.exec(schema);
 const stmt=(text:string,args:unknown[]=[])=>({bind:(...p:unknown[])=>stmt(text,p),
 first:async()=>sql.prepare(text).get(...args as never[])??null,
 all:async()=>({results:sql.prepare(text).all(...args as never[])}),
 run:async()=>({success:true,meta:{changes:Number(sql.prepare(text).run(...args as never[]).changes)}}),
 exec:()=>({success:true,meta:{changes:Number(sql.prepare(text).run(...args as never[]).changes)}})});
 const db={prepare:stmt,batch:async(q:ReturnType<typeof stmt>[])=>{sql.exec('BEGIN');try{const r=q.map(x=>x.exec());sql.exec('COMMIT');return r;}catch(e){sql.exec('ROLLBACK');throw e;}}} as unknown as D1Database;
 return {sql,db};
}
const rawSchema='CREATE TABLE archived_positions(id TEXT PRIMARY KEY,body TEXT NOT NULL,digest TEXT NOT NULL,at INTEGER NOT NULL,coordinates INTEGER NOT NULL,bytes INTEGER NOT NULL);';
test('both independent flags and binding required; never fall back to primary on production capture',()=>{
 const archive={} as D1Database;
 assert.equal(activePositionArchive({COACH_POSITION_CAPTURE_ENABLED:'true',COACH_POSITION_ARCHIVE:archive}),undefined);
 assert.equal(activePositionArchive({COACH_POSITION_CAPTURE_ENABLED:'true',COACH_POSITION_ARCHIVE_READY:'true',COACH_POSITION_ARCHIVE:archive}),archive);
});
test('gzip archive round trip preserves all raw bytes and projected coverage/parity is identical',async()=>{
 const m=match(),v=compactCompetitivePositions(m,'history',10)!;
 const row=await packPosition(v.id,v.json,10,v.hasCoordinates);
 assert.equal(await decodeArchivedPosition(row),v.json);
 const roster=JSON.stringify(m.players),kills=JSON.stringify([{r:1,t:1000,killer:'p0',victim:'p9'}]);
 const source={players_json:roster,kills_json:kills,map:'Ascent',positions_json:v.json};
 const projected={...source,positions_json:projectPositionEvidence(v.json)};
 assert.deepEqual(coachOwnPositionCoverage([source],[{puuid:'p0'}]),coachOwnPositionCoverage([projected],[{puuid:'p0'}]));
 assert.deepEqual(coachPositionEventParity([source]),coachPositionEventParity([projected]));
 assert.ok(projected.positions_json.length<source.positions_json.length);
});
test('raw and projection persist only in archive; primary contains compact metadata, variants preserve improvements',async()=>{
 const a=fixture(rawSchema+POSITION_SUMMARY_SCHEMA+';'+ARCHIVE_VARIANT_SCHEMA),b=fixture(POSITION_INDEX_SCHEMA+';CREATE TABLE valorant_match_rosters(match_id TEXT PRIMARY KEY, players_json TEXT,map TEXT,ended_at INTEGER);CREATE TABLE coach_profiles(guild TEXT,subject_id TEXT);CREATE TABLE coach_profile_accounts(guild TEXT,subject_id TEXT,puuid TEXT);CREATE TABLE valorant_match_round_events(match_id TEXT PRIMARY KEY,kills_json TEXT,recorded_at INTEGER)');
 try{
  for(const ddl of POSITION_ROLLUP_SCHEMA)a.sql.exec(ddl);
  b.sql.exec("INSERT INTO coach_profiles VALUES ('g','owner'); INSERT INTO coach_profile_accounts VALUES ('g','owner','p0'),('g','owner','p9');");
  const m=match();
  const players_json=JSON.stringify(m.players),kills_json=JSON.stringify([{r:1,t:1000,killer:'p0',victim:'p9'}]);
  b.sql.prepare('INSERT INTO valorant_match_rosters VALUES (?,?,?,?)').run('m1',players_json,'Ascent',42);
  b.sql.prepare('INSERT INTO valorant_match_round_events VALUES (?,?,?)').run('m1',kills_json,40);
  assert.equal(await recordArchivedCompetitivePositions(b.db,a.db,m,'history',100),true);
  assert.equal(await recordArchivedCompetitivePositions(b.db,a.db,m,'detail',200),false);
  m.kills[0].player_locations.push({player:{puuid:'p6'},location:{x:60,y:0},view_radians:0});
  assert.equal(await recordArchivedCompetitivePositions(b.db,a.db,m,'detail',300),true);
  m.kills[0].player_locations[0].location.x=42;
  assert.equal(await recordArchivedCompetitivePositions(b.db,a.db,m,'detail',400),false);
  const meta=b.sql.prepare('SELECT * FROM coach_position_index').get() as any;
  assert.equal(meta.recorded_at,300);assert.equal(meta.has_coordinates,1);
  assert.equal((a.sql.prepare('SELECT COUNT(*) AS n FROM archived_position_variants').get() as any).n,1);
  const rows=[{match_id:'m1',map:'Ascent',players_json,kills_json,events_recorded_at:40}];
  assert.equal((await attachPositionSummaries(a.db,rows)).loaded,1);
  const raw=await readOwnedPositionEvidence(a.db,new Set(['m1']),'m1');
  assert.ok(raw);assert.equal(await readOwnedPositionEvidence(a.db,new Set(),'m1'),null);
  assert.deepEqual(coachOwnPositionCoverage(rows,[{puuid:'p0'}]),coachOwnPositionCoverage([{...rows[0],positions_json:raw,positionSummary:undefined}],[{puuid:'p0'}]));
  assert.equal(coachPositionEventParity(rows).consistentMatches,1);
  assert.equal(coachPositionEventParity([{...rows[0],events_recorded_at:41}]).unavailableMatches,1);
  assert.equal(coachPositionEventParity([{...rows[0],players_json:'[]'}]).unavailableMatches,1);
  assert.throws(()=>b.sql.prepare('SELECT * FROM archived_positions').all());
  assert.equal((await readPositionRollup(a.db,['p0'])).positionCoverage.verifiedPositionMatches,1);
  const combined=await readPositionRollup(a.db,['p9','p0']);
  assert.equal(combined.positionCoverage.sampleMatches,1);
  assert.equal(combined.positionCoverage.verifiedPositionMatches,0);
  assert.equal(JSON.parse((await readPositionPage(a.db,['p0'],null)).body).items.length,1);
  assert.equal(JSON.parse((await readPositionPage(a.db,['not-linked'],null)).body).items.length,0);
 }finally{a.sql.close();b.sql.close();}
});

test('stored pages follow cursor boundaries after inserts, replacements and deletes',async()=>{
 const f=fixture(rawSchema+POSITION_SUMMARY_SCHEMA);
 try{
  for(const ddl of POSITION_ROLLUP_SCHEMA)f.sql.exec(ddl);
  const insert=f.sql.prepare('INSERT INTO archived_position_owner_inputs VALUES (?,?,?,?) ON CONFLICT(match_id,version) DO UPDATE SET payload=excluded.payload');
  const remove=f.sql.prepare('DELETE FROM archived_position_owner_matches WHERE scope=? AND version=? AND match_id=?');
  const ids=['player'],scope=positionOwnerKey(ids);
  const save=(n:number,at=n)=>insert.run('m'+n,POSITION_ROLLUP_VERSION,'digest',
   JSON.stringify([[scope,at,'@historical',1,1,2,1,3,1,1,0,1,10,100,65,58]]));
  const page=async(cursor:string|null=null)=>JSON.parse((await readPositionPage(f.db,ids,parsePositionCursor(cursor))).body);
  for(let n=1;n<=21;n++)save(n);
  const first=await page();
  assert.deepEqual(first.items.map((item:{endedAt:number})=>item.endedAt),[21,20,19,18,17,16,15,14,13,12]);
  assert.deepEqual(JSON.parse(first.nextCursor),{at:12,id:'m12'});
  const half=async(cursor:string|null)=>JSON.parse((await readPositionPage(f.db,ids,parsePositionCursor(cursor),5)).body);
  const head=await half(null),tail=await half(head.nextCursor);
  assert.deepEqual({items:[...head.items,...tail.items],nextCursor:tail.nextCursor},first);
  assert.equal(first.items[0].map,null);
  assert.equal(first.items[0].coverage.observedOwnVictimEvents,2);
  assert.equal(first.items[0].parity.mismatchedMatches,1);
  assert.equal(first.items[0].locations.directions,58);
  const second=await page(first.nextCursor);
  assert.deepEqual((await page(second.nextCursor)).items.map((item:{endedAt:number})=>item.endedAt),[1]);
  assert.equal((await page(JSON.stringify({at:1,id:'m1'}))).nextCursor,null);
  save(20,8);
  remove.run(scope,POSITION_ROLLUP_VERSION,'m12');
  for(const id of ['player','other']){
   const {queries,rowsRead,...expected}=await readPositionRollup(f.db,[id]);
   assert.deepEqual(JSON.parse(await readPositionRollupBody(f.db,[id])),expected);
  }
  const revised=await page();
  assert.deepEqual(revised.items.map((item:{endedAt:number})=>item.endedAt),[21,19,18,17,16,15,14,13,11,10]);
  assert.deepEqual((await page(first.nextCursor)).items.map((item:{endedAt:number})=>item.endedAt),[11,10,9,8,8,7,6,5,4,3]);
  assert.deepEqual(JSON.parse((await readPositionPage(f.db,['other'],null)).body),{items:[],nextCursor:null});
 }finally{f.sql.close();}
});
