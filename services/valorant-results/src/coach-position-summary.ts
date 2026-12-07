import type {OwnerCounts,PositionSummary,PositionSummaryRow} from './coach-position-summary-types.ts';
import {buildPositionRollup,readPositionGroups,POSITION_ROLLUP_VERSION,type PositionRollupSource} from './coach-position-rollup.ts';
import {coachPositionEventParity} from './coach-position-event-parity.ts';

export const POSITION_SUMMARY_VERSION=POSITION_ROLLUP_VERSION;
export const POSITION_SUMMARY_SCHEMA=`CREATE TABLE IF NOT EXISTS archived_position_summaries (
 id TEXT NOT NULL, version INTEGER NOT NULL, digest TEXT NOT NULL,
 summary_json TEXT NOT NULL CHECK(json_valid(summary_json)), rollup_json TEXT CHECK(rollup_json IS NULL OR json_valid(rollup_json)), PRIMARY KEY(id,version))`;
export type Source=PositionRollupSource & {players_json:string|null;kills_json:string|null;events_recorded_at:number|null};
export const POSITION_SUMMARY_BATCH=80;
export const POSITION_SUMMARY_ROW_LIMIT=520;

export function buildPositionSummary(raw:string,source:Source|null):PositionSummary{
 const snapshot=JSON.parse(raw);
 if(snapshot?.schema!==1||!Array.isArray(snapshot.roster)||snapshot.roster.length!==10||
  !Array.isArray(snapshot.frames)||snapshot.frames.length>600)throw Error('Invalid position summary input');
 const roster=snapshot.roster.map((r:{id:string})=>r.id) as string[];
 if(new Set(roster).size!==10||roster.some(id=>typeof id!=='string'||!id||id.length>128))throw Error('Invalid position summary roster');
 const owners=Array.from({length:10},()=>[0,0,0,0] as OwnerCounts);
 const safePoint=(value:unknown)=>Array.isArray(value)&&value.length===2&&value.every(n=>typeof n==='number'&&Number.isFinite(n)&&Math.abs(n)<=10000000);
 const index=(n:unknown):n is number=>Number.isInteger(n)&&Number(n)>=0&&Number(n)<10;
 for(const frame of snapshot.frames){
  if(!frame||!index(frame.victim)||!(frame.killer===null||index(frame.killer))||
   !Array.isArray(frame.locations)||frame.locations.length>20)throw Error('Invalid position summary frames');
  const victim=owners[frame.victim];
  victim[0]++;if(safePoint(frame.victimLocation))victim[1]++;
  if(frame.killer!==null){
   const killer=owners[frame.killer];
   killer[2]++;
   const observed=frame.locations.filter((x:{player:number})=>x?.player===frame.killer);
   if(observed.length===1&&safePoint(observed[0].location))killer[3]++;
  }
 }
 const parity=source?.players_json?coachPositionEventParity([{players_json:source.players_json,kills_json:source.kills_json,positions_json:raw}]):null;
 const sum=(key:string)=>snapshot.frames.reduce((n:number,f:Record<string,unknown>)=>{
  const value=f[key];
  if(!Number.isSafeInteger(value)||Number(value)<0||Number(value)>10)throw Error('Invalid position summary coverage');
  return n+Number(value);
 },0);
 return {roster,owners,events:snapshot.frames.length,slots:snapshot.frames.length*10,
  listed:sum('coordinateCount'),directions:sum('directionCount'),at:source?.events_recorded_at??null,length:source?.kills_json?.length??null,
  parity:parity?.consistentMatches?'consistent':parity?.mismatchedMatches?'mismatched':'unavailable'};
}
export async function readPositionSummarySource(db:D1Database,id:string):Promise<Source|null>{
 const source=await db.prepare(`SELECT r.players_json,r.map,r.ended_at,e.kills_json,e.recorded_at AS events_recorded_at
  FROM valorant_match_rosters r LEFT JOIN valorant_match_round_events e ON e.match_id=r.match_id WHERE r.match_id=?`).bind(id).first<Source>();
 return source?{...source,groups:await readPositionGroups(db)}:null;
}
export function positionSummaryWrite(archive:D1Database,id:string,digest:string,summary:PositionSummary,source?:Source|null){
 return archive.prepare(`INSERT INTO archived_position_summaries(id,version,digest,summary_json,rollup_json)
  SELECT id,?,digest,?,? FROM archived_positions WHERE id=? AND digest=?
  ON CONFLICT(id,version) DO UPDATE SET digest=excluded.digest,summary_json=excluded.summary_json,rollup_json=excluded.rollup_json
  WHERE archived_position_summaries.digest<>excluded.digest OR archived_position_summaries.summary_json<>excluded.summary_json OR archived_position_summaries.rollup_json IS NOT excluded.rollup_json`)
  .bind(POSITION_SUMMARY_VERSION,JSON.stringify(summary),source===undefined?null:buildPositionRollup(summary,source),id,digest);
}
export async function attachPositionSummaries(db:D1Database,rows:PositionSummaryRow[]){
 if(rows.length>POSITION_SUMMARY_ROW_LIMIT)throw Error('Position summary window exceeded');
 const targets=new Map(rows.map(r=>[r.match_id,r]));
 const ids=[...targets.keys()];
 let loaded=0,bytes=0,queries=0,rowsRead=0,unavailable=false;
 for(let i=0;i<ids.length;i+=POSITION_SUMMARY_BATCH){
  const part=ids.slice(i,i+POSITION_SUMMARY_BATCH);
  try{
   const result=await db.prepare(`SELECT s.id,s.summary_json FROM archived_position_summaries s
    JOIN archived_positions a ON a.id=s.id AND a.digest=s.digest
    WHERE s.version=? AND s.id IN (${part.map(()=>'?').join(',')})`)
    .bind(POSITION_SUMMARY_VERSION,...part).all<{id:string;summary_json:string}>();
   queries++;
   rowsRead+=result.meta?.rows_read??0;
   for(const {id,summary_json} of result.results){
    const row=targets.get(id);
    if(!row||row.positionSummary||typeof summary_json!=='string'||summary_json.length>4096){unavailable=true;continue;}
    try{
     const s=JSON.parse(summary_json) as PositionSummary;
     const validCount=(value:unknown)=>Number.isSafeInteger(value)&&Number(value)>=0&&Number(value)<=600;
     if(!Array.isArray(s.roster)||s.roster.length!==10||new Set(s.roster).size!==10||
      !s.roster.every(id=>typeof id==='string'&&id.length>0&&id.length<=128)||
      !Array.isArray(s.owners)||s.owners.length!==10||!s.owners.every(v=>Array.isArray(v)&&v.length===4&&v.every(validCount)&&v[1]<=v[0]&&v[3]<=v[2])||
      !validCount(s.events)||s.slots!==s.events*10||
      ![s.listed,s.directions].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=s.slots)||
      !['unavailable','consistent','mismatched'].includes(s.parity))throw Error('Invalid summary record');
     row.positionSummary=s;loaded++;bytes+=summary_json.length;
    }catch{unavailable=true;}
   }
  }catch{unavailable=true;}
 }
 return {loaded,bytes,queries,rowsRead,unavailable};
}
