import test from 'node:test';
import assert from 'node:assert/strict';
import {gzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {validateArchiveRow,migrationManifest} from '../scripts/prepare-position-archive-migration.mjs';
const json=JSON.stringify({schema:1,capturedAt:42,roster:Array.from({length:10},(_,i)=>({id:'p'+i,team:i<5?'Blue':'Red'})),frames:[{round:1,time:100,killer:0,victim:9,victimLocation:[1,2],coordinateCount:1,locations:[{player:0,location:[3,4]}]}]});
const bytes=Buffer.from(json),digest=createHash('sha256').update(bytes).digest('hex');
const row={id:'match1',at:42,coordinates:1,bytes:bytes.length,digest,body:gzipSync(bytes).toString('base64')};
test('preflight verifies raw integrity, coordinate flag and current metric parity',()=>{
 const projected=validateArchiveRow(row);
 assert.equal(projected.digest,digest);assert.equal(projected.id,'match1');
 assert.deepEqual(JSON.parse(projected.projection).frames[0].locations,[{player:0,location:[3,4]}]);
 for(const patch of [{digest:'0'.repeat(64)},{at:43},{coordinates:0},{bytes:1}])assert.throws(()=>validateArchiveRow({...row,...patch}));
});
test('migration manifest fails closed without exactly 520 distinct verified entries',()=>{
 const r=validateArchiveRow(row);assert.throws(()=>migrationManifest([r]));
 const entries=Array.from({length:520},(_,i)=>({...r,id:'m'+i}));
 assert.match(migrationManifest(entries),/^[a-f0-9]{64}$/);
 assert.throws(()=>migrationManifest(entries.map(()=>r)));
});
