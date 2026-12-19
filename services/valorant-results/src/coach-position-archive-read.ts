// Read only: the recovery job wrote gzip/base64 and SHA-256 of exact UTF-8.
import {POSITION_MAX_BYTES} from './coach-position-storage.ts';
import {POSITION_PROJECTION_MAX_BYTES} from './coach-position-projection.ts';
const MAX_MATCHES=250, BATCH=4, MAX_BATCHES=24, MAX_DECODED=8*1024*1024;
type PositionRow={match_id:string;positions_json:string|null};
type ArchivedRow={id:string;body:string;digest:string;at:number;coordinates:number;bytes:number};
const hex=(bytes:ArrayBuffer)=>Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('');
export async function decodeArchivedPosition(row:ArchivedRow):Promise<string>{
 if(!Number.isSafeInteger(row.bytes)||row.bytes<=0||row.bytes>POSITION_MAX_BYTES||
  typeof row.body!=='string'||row.body.length>Math.ceil((POSITION_MAX_BYTES+4096)*4/3)||
  !/^[a-f0-9]{64}$/.test(row.digest)||!Number.isSafeInteger(row.at)||row.at<0||
  ![0,1].includes(row.coordinates))throw Error('Invalid position archive envelope');
 const binary=atob(row.body),compressed=Uint8Array.from(binary,c=>c.charCodeAt(0));
 if(compressed[0]!==31||compressed[1]!==139)throw Error('Invalid position archive compression');
 const reader=new Blob([compressed]).stream().pipeThrough(new DecompressionStream('gzip')).getReader();
 const decoded=new Uint8Array(row.bytes);
 let offset=0;
 try{
  for(;;){
   const {done,value}=await reader.read();
   if(done)break;
   if(offset+value.byteLength>decoded.byteLength)throw Error('Position archive expands beyond declared size');
   decoded.set(value,offset);offset+=value.byteLength;
  }
 }finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
 if(offset!==row.bytes||hex(await crypto.subtle.digest('SHA-256',decoded))!==row.digest)throw Error('Position archive integrity mismatch');
 const json=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(decoded);
 const data=JSON.parse(json);
 if(data?.schema!==1||!Array.isArray(data.roster)||!Array.isArray(data.frames)||data.capturedAt!==row.at)throw Error('Invalid position archive schema');
 const hasCoordinates=data.frames.some((f:any)=>f?.victimLocation!=null||Number(f?.coordinateCount)>0)?1:0;
 if(hasCoordinates!==row.coordinates)throw Error('Invalid position archive coordinate flag');
 return json;
}
// Match ids originate from the existing authorized owner report; never from
// a client-provided arbitrary archive id. Preserve the few live rows from
// the recovery interval. No public archive route, writes, or provider calls.
export async function attachArchivedPositions(db:D1Database,rows:PositionRow[]){
 let unavailable=false,bytes=0,loaded=0,queries=0;
 const ids=[...new Set(rows.filter(r=>r.positions_json===null).map(r=>r.match_id))].slice(0,MAX_MATCHES);
 const targets=new Map(rows.map(r=>[r.match_id,r]));
 // Metadata first avoids fetching bulky payloads for absent matches. Indexed
 // lookups are bounded; payload and decompressed bytes are capped separately.
 const available=new Map<string,number>();
 try{
  for(let i=0;i<ids.length;i+=50){
   const part=ids.slice(i,i+50);
   const result=await db.prepare('SELECT id,bytes FROM archived_positions WHERE id IN ('+part.map(()=>'?').join(',')+')').bind(...part).all<{id:string;bytes:number}>();
   queries++;
   for(const row of result.results){
    if(!part.includes(row.id)||available.has(row.id)||!Number.isSafeInteger(row.bytes)||row.bytes<=0||row.bytes>POSITION_MAX_BYTES){unavailable=true;continue;}
    available.set(row.id,row.bytes);
   }
  }
 }catch{return {unavailable:true,loaded,bytes,queries};}
 const selected:string[]=[];
 let reserved=0;
 for(const id of ids){
  const size=available.get(id);if(size===undefined)continue;
  if(selected.length>=BATCH*MAX_BATCHES||reserved+size>MAX_DECODED){unavailable=true;continue;}
  selected.push(id);reserved+=size;
 }
 for(let i=0;i<selected.length;i+=BATCH){
  const part=selected.slice(i,i+BATCH);
  try{
   const result=await db.prepare('SELECT id,body,digest,at,coordinates,bytes FROM archived_positions WHERE id IN ('+part.map(()=>'?').join(',')+')').bind(...part).all<ArchivedRow>();
   queries++;
   const seen=new Set<string>();
   for(const row of result.results){
    const target=targets.get(row.id);
    if(!part.includes(row.id)||seen.has(row.id)||!target||target.positions_json!==null||available.get(row.id)!==row.bytes){unavailable=true;continue;}
    seen.add(row.id);
    try{target.positions_json=await decodeArchivedPosition(row);loaded++;bytes+=row.bytes;}catch{unavailable=true;}
   }
   if(seen.size!==part.length)unavailable=true;
  }catch{unavailable=true;}
 }
 return {unavailable,loaded,bytes,queries};
}

// Once the verified migration marker is deployed, read the bounded compact
// projection instead of decompressing tens of MB on every owner request.
export async function attachArchivedProjections(db:D1Database,rows:PositionRow[]){
 const ids=[...new Set(rows.filter(r=>r.positions_json===null).map(r=>r.match_id))].slice(0,MAX_MATCHES);
 const targets=new Map(rows.map(r=>[r.match_id,r]));
 let unavailable=false,loaded=0,bytes=0;
 for(let i=0;i<ids.length;i+=16){
  const part=ids.slice(i,i+16);
  try{
   const result=await db.prepare(`SELECT a.id,p.projection_json FROM archived_positions a
    LEFT JOIN archived_position_evidence p ON a.id=p.id AND a.digest=p.digest WHERE a.id IN (${part.map(()=>'?').join(',')})`)
    .bind(...part).all<{id:string;projection_json:string}>();
   const seen=new Set<string>();
   for(const r of result.results){
    const row=targets.get(r.id);
    if(!part.includes(r.id)||seen.has(r.id)||!row||row.positions_json!==null||typeof r.projection_json!=='string'){unavailable=true;continue;}
    seen.add(r.id);
    const size=new TextEncoder().encode(r.projection_json).length;
    if(size>POSITION_PROJECTION_MAX_BYTES||bytes+size>MAX_DECODED){unavailable=true;continue;}
    try{const data=JSON.parse(r.projection_json);if(data?.schema!==1||!Array.isArray(data.roster)||!Array.isArray(data.frames))throw Error();row.positions_json=r.projection_json;loaded++;bytes+=size;}catch{unavailable=true;}
   }
  }catch{unavailable=true;}
 }
 return {unavailable,loaded,bytes};
}

/** Detail only. The caller must derive allowedMatchIds from verified owner evidence. */
export async function readOwnedPositionEvidence(db:D1Database,allowedMatchIds:ReadonlySet<string>,matchId:string):Promise<string|null>{
 if(!matchId||matchId.length>128||!allowedMatchIds.has(matchId))return null;
 try{
  const row=await db.prepare('SELECT id,body,digest,at,coordinates,bytes FROM archived_positions WHERE id=?').bind(matchId).first<ArchivedRow>();
  return row?.id===matchId?await decodeArchivedPosition(row):null;
 }catch{return null;}
}
