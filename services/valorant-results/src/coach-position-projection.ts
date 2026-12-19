// The raw gzip snapshot remains the source of truth. This lossless projection
// for current coverage/parity calculations omits only fields those calculations
// never read; coordinates are not fabricated. No public projection endpoint.
export const POSITION_PROJECTION_MAX_BYTES=128*1024;
export function projectPositionEvidence(raw:string):string{
 const s=JSON.parse(raw);
 if(s?.schema!==1||!Array.isArray(s.roster)||s.roster.length!==10||
  !Array.isArray(s.frames)||s.frames.length>600)throw Error('Invalid position projection source');
 const projected={schema:1,roster:s.roster.map((r:any)=>({id:r.id,team:r.team})),
  frames:s.frames.map((f:any)=>{
   if(!Array.isArray(f.locations)||f.locations.length>20)throw Error('Invalid frame locations');
   return {round:f.round,time:f.time,killer:f.killer,victim:f.victim,victimLocation:f.victimLocation,
    locations:f.locations.filter((l:any)=>l.player===f.killer).map((l:any)=>({player:l.player,location:l.location}))};
  })};
 const json=JSON.stringify(projected);
 if(new TextEncoder().encode(json).length>POSITION_PROJECTION_MAX_BYTES)throw Error('Position projection exceeds bound');
 return json;
}
export const ARCHIVE_EVIDENCE_SCHEMA="CREATE TABLE IF NOT EXISTS archived_position_evidence (id TEXT PRIMARY KEY,digest TEXT NOT NULL,projection_json TEXT NOT NULL CHECK(json_valid(projection_json)))";
export const ARCHIVE_VARIANT_SCHEMA="CREATE TABLE IF NOT EXISTS archived_position_variants (id TEXT NOT NULL,digest TEXT NOT NULL,body TEXT NOT NULL,at INTEGER NOT NULL,coordinates INTEGER NOT NULL,bytes INTEGER NOT NULL,PRIMARY KEY(id,digest))";
export const POSITION_INDEX_SCHEMA="CREATE TABLE IF NOT EXISTS coach_position_index (match_id TEXT PRIMARY KEY,recorded_at INTEGER NOT NULL,has_coordinates INTEGER NOT NULL CHECK(has_coordinates IN (0,1)),digest TEXT NOT NULL)";
