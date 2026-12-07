import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {activePositionArchive,recordArchivedCompetitivePositions,packPosition} from '../src/coach-position-archive-write.ts';
import {attachArchivedProjections,decodeArchivedPosition} from '../src/coach-position-archive-read.ts';
import {compactCompetitivePositions} from '../src/coach-position-storage.ts';
import {projectPositionEvidence,POSITION_INDEX_SCHEMA,ARCHIVE_EVIDENCE_SCHEMA,ARCHIVE_VARIANT_SCHEMA} from '../src/coach-position-projection.ts';
import {coachOwnPositionCoverage} from '../src/coach-own-position-coverage.ts';
import {coachPositionEventParity} from '../src/coach-position-event-parity.ts';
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
 const a=fixture(rawSchema+ARCHIVE_EVIDENCE_SCHEMA+';'+ARCHIVE_VARIANT_SCHEMA),b=fixture(POSITION_INDEX_SCHEMA);
 try{
  const m=match();assert.equal(await recordArchivedCompetitivePositions(b.db,a.db,m,'history',100),true);
  assert.equal(await recordArchivedCompetitivePositions(b.db,a.db,m,'detail',200),false);
  m.kills[0].player_locations.push({player:{puuid:'p6'},location:{x:60,y:0},view_radians:0});
  assert.equal(await recordArchivedCompetitivePositions(b.db,a.db,m,'detail',300),true);
  m.kills[0].player_locations[0].location.x=42;
  assert.equal(await recordArchivedCompetitivePositions(b.db,a.db,m,'detail',400),false);
  const meta=b.sql.prepare('SELECT * FROM coach_position_index').get() as any;
  assert.equal(meta.recorded_at,300);assert.equal(meta.has_coordinates,1);
  assert.equal((a.sql.prepare('SELECT COUNT(*) AS n FROM archived_position_variants').get() as any).n,1);
  const rows=[{match_id:'m1',positions_json:null as string|null},{match_id:'not-present',positions_json:null as string|null}];
  assert.equal((await attachArchivedProjections(a.db,rows)).loaded,1);assert.ok(rows[0].positions_json);assert.equal(rows[1].positions_json,null);
  assert.throws(()=>b.sql.prepare('SELECT * FROM archived_positions').all());
 }finally{a.sql.close();b.sql.close();}
});
