import type {Match} from './results.ts';
import {compactCompetitivePositions,positionSnapshotImproves,POSITION_MAX_BYTES} from './coach-position-storage.ts';
import {decodeArchivedPosition} from './coach-position-archive-read.ts';
import {positionRollupWrite} from './coach-position-rollup.ts';
import {buildPositionSummary,positionSummaryWrite,readPositionSummarySource} from './coach-position-summary.ts';
type Archived={id:string;body:string;digest:string;at:number;coordinates:number;bytes:number};
type Meta=Pick<Archived,'id'|'digest'|'at'|'coordinates'>;
const toHex=(a:ArrayBuffer)=>Array.from(new Uint8Array(a),n=>n.toString(16).padStart(2,'0')).join('');
export function activePositionArchive(env:{COACH_POSITION_CAPTURE_ENABLED?:string;COACH_POSITION_ARCHIVE_READY?:string;COACH_POSITION_ARCHIVE?:D1Database}){
 return env.COACH_POSITION_CAPTURE_ENABLED==='true'&&env.COACH_POSITION_ARCHIVE_READY==='true'?env.COACH_POSITION_ARCHIVE:undefined;
}
export async function packPosition(id:string,raw:string,at:number,coordinates:number):Promise<Archived>{
 const data=new TextEncoder().encode(raw);
 if(data.length<1||data.length>POSITION_MAX_BYTES)throw Error('Position archive byte limit');
 const compressed=new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
 let binary='';for(let i=0;i<compressed.length;i+=8192)binary+=String.fromCharCode(...compressed.subarray(i,i+8192));
 return {id,body:btoa(binary),digest:toHex(await crypto.subtle.digest('SHA-256',data)),at,coordinates,bytes:data.length};
}
export async function positionArchiveMetadata(archive:D1Database,id:string):Promise<Meta|null>{
 return archive.prepare('SELECT id,digest,at,coordinates FROM archived_positions WHERE id=?').bind(id).first<Meta>();
}
export async function syncPositionIndex(primary:D1Database,row:Meta){
 if(!row.id||!Number.isSafeInteger(row.at)||row.at<0||![0,1].includes(row.coordinates)||!/^[a-f0-9]{64}$/.test(row.digest))throw Error('Invalid archive index metadata');
 await primary.prepare(`INSERT INTO coach_position_index(match_id,recorded_at,has_coordinates,digest) VALUES(?,?,?,?)
 ON CONFLICT(match_id) DO UPDATE SET
 recorded_at=MAX(coach_position_index.recorded_at,excluded.recorded_at),
 has_coordinates=MAX(coach_position_index.has_coordinates,excluded.has_coordinates),
 digest=CASE WHEN excluded.recorded_at>=coach_position_index.recorded_at THEN excluded.digest ELSE coach_position_index.digest END
 WHERE excluded.has_coordinates>coach_position_index.has_coordinates OR
 (excluded.recorded_at>=coach_position_index.recorded_at AND excluded.digest<>coach_position_index.digest)`)
 .bind(row.id,row.at,row.coordinates,row.digest).run();
}
export async function refreshArchivedPositionSummary(primary:D1Database,archive:D1Database,id:string){
 const row=await archive.prepare('SELECT id,body,digest,at,coordinates,bytes FROM archived_positions WHERE id=?').bind(id).first<Archived>();
 if(!row)return;
 const source=await readPositionSummarySource(primary,id);
 const summary=buildPositionSummary(await decodeArchivedPosition(row),source);
 await archive.batch([positionSummaryWrite(archive,id,row.digest,summary),positionRollupWrite(archive,id,row.digest,summary,source)]);
}
export async function recordArchivedCompetitivePositions(primary:D1Database,archive:D1Database,raw:unknown,endpoint:'history'|'detail',now=Date.now()):Promise<boolean>{
 if(primary===archive)throw Error('Position archive must be distinct');
 const compact=compactCompetitivePositions(raw,endpoint,now);if(!compact)return false;
 const prior=await archive.prepare('SELECT id,body,digest,at,coordinates,bytes FROM archived_positions WHERE id=?').bind(compact.id).first<Archived>();
 const source=await readPositionSummarySource(primary,compact.id);
 if(prior){
  const old=await decodeArchivedPosition(prior);
  if(now<prior.at||!positionSnapshotImproves(JSON.parse(old),compact.payload)){
   const summary=buildPositionSummary(old,source);
   await archive.batch([positionSummaryWrite(archive,prior.id,prior.digest,summary),
    positionRollupWrite(archive,prior.id,prior.digest,summary,source)]);
   await syncPositionIndex(primary,prior);return false;
  }
 }
 const row=await packPosition(compact.id,compact.json,now,compact.hasCoordinates);
 const summary=buildPositionSummary(compact.json,source);
 const changes=prior?[
  archive.prepare('INSERT OR IGNORE INTO archived_position_variants(id,digest,body,at,coordinates,bytes) SELECT id,digest,body,at,coordinates,bytes FROM archived_positions WHERE id=? AND digest=?').bind(prior.id,prior.digest),
  archive.prepare('UPDATE archived_positions SET body=?,digest=?,at=?,coordinates=?,bytes=? WHERE id=? AND digest=? AND at=?').bind(row.body,row.digest,row.at,row.coordinates,row.bytes,row.id,prior.digest,prior.at)
 ]:[
  archive.prepare('INSERT OR IGNORE INTO archived_positions(id,body,digest,at,coordinates,bytes) VALUES(?,?,?,?,?,?)').bind(row.id,row.body,row.digest,row.at,row.coordinates,row.bytes)
 ];
 // The canonical archive row and its versioned summary commit together.
 changes.push(positionSummaryWrite(archive,row.id,row.digest,summary),positionRollupWrite(archive,row.id,row.digest,summary,source));
 const result=await archive.batch(changes);
 if(result.length!==changes.length||result.some(r=>!r.success))throw Error('Archive transaction failed');
 const persisted=await positionArchiveMetadata(archive,row.id);
 if(!persisted)throw Error('Archive save unconfirmed');
 await syncPositionIndex(primary,persisted);
 return persisted.digest===row.digest&&Boolean(result[prior?1:0].meta?.changes);
}
const seen=new WeakMap<object,Set<string>>();
export async function captureArchivedCompetitivePositions(primary:D1Database,archive:D1Database,match:Match,endpoint:'history'|'detail',now=Date.now()){
 const compact=compactCompetitivePositions(match,endpoint,0);if(!compact)return;
 const key=toHex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(compact.json)));
 let keys=seen.get(archive);if(!keys){keys=new Set();seen.set(archive,keys);}
 if(keys.has(key))return;if(keys.size>=128)keys.delete(keys.values().next().value!);keys.add(key);
 try{await recordArchivedCompetitivePositions(primary,archive,match,endpoint,now);}
 catch{keys.delete(key);console.warn('coach_position_archive_save_pending');}
}
