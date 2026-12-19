import test from 'node:test';
import assert from 'node:assert/strict';
import {gzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {attachArchivedPositions,decodeArchivedPosition} from '../src/coach-position-archive-read.ts';
const raw=JSON.stringify({schema:1,capturedAt:42,roster:[],frames:[{victimLocation:[1,2],coordinateCount:0}]});
function pack(id:string,json=raw){const b=Buffer.from(json);return {id,body:gzipSync(b).toString('base64'),digest:createHash('sha256').update(b).digest('hex'),at:42,coordinates:1,bytes:b.length};}
function fixture(){const sql=new DatabaseSync(':memory:');sql.exec('CREATE TABLE archived_positions(id TEXT PRIMARY KEY,body TEXT,digest TEXT,at INTEGER,coordinates INTEGER,bytes INTEGER)');const reads:string[]=[];
 return {sql,reads,db:{prepare:(statement:string)=>{assert.match(statement,/^SELECT /);reads.push(statement);return {bind:(...params:string[])=>({all:async()=>({results:sql.prepare(statement).all(...params)})})};}} as unknown as D1Database,
 put:(row=pack('a'))=>sql.prepare('INSERT INTO archived_positions VALUES(?,?,?,?,?,?)').run(row.id,row.body,row.digest,row.at,row.coordinates,row.bytes)};
}
test('existing gzip/base64 row is decoded byte-for-byte and verified',async()=>{assert.equal(await decodeArchivedPosition(pack('a')),raw);});
test('digest, declared bytes, gzip and coordinate mismatch fail closed',async()=>{
 for(const changed of [{digest:'0'.repeat(64)},{bytes:1},{body:'YQ=='},{coordinates:0},{at:43}])await assert.rejects(decodeArchivedPosition({...pack('a'),...changed}));
});
test('only requested missing match ids load; preserve existing live rows and unrelated privacy',async()=>{
 const f=fixture();try{for(const id of ['a','b','private'])f.put(pack(id));const rows=[{match_id:'a',positions_json:null},{match_id:'b',positions_json:'live'},{match_id:'missing',positions_json:null}];
 const result=await attachArchivedPositions(f.db,rows);assert.equal(result.loaded,1);assert.equal(result.unavailable,false);assert.deepEqual(rows.map(r=>r.positions_json),[raw,'live',null]);assert.equal(f.reads.length,2);
 }finally{f.sql.close();}
});
test('corrupt row remains missing and other matches are not lost',async()=>{
 const f=fixture();try{f.put({...pack('a'),digest:'0'.repeat(64)});f.put(pack('b'));const rows=[{match_id:'a',positions_json:null},{match_id:'b',positions_json:null}];const result=await attachArchivedPositions(f.db,rows);
 assert.equal(result.unavailable,true);assert.equal(result.loaded,1);assert.equal(rows[0].positions_json,null);assert.equal(rows[1].positions_json,raw);
 }finally{f.sql.close();}
});
test('large report bounds payload queries and reports incomplete evidence',async()=>{
 const f=fixture();try{const rows=Array.from({length:120},(_,i)=>({match_id:'m'+i,positions_json:null}));for(const row of rows)f.put(pack(row.match_id));const result=await attachArchivedPositions(f.db,rows);assert.equal(result.loaded,96);assert.equal(result.unavailable,true);assert.equal(result.queries,27);
 }finally{f.sql.close();}
});
test('archive unavailable never fails the core report',async()=>{
 const db={prepare(){throw Error('unavailable');}} as unknown as D1Database;
 const rows=[{match_id:'a',positions_json:null}];assert.equal((await attachArchivedPositions(db,rows)).unavailable,true);
});
