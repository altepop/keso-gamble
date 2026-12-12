// Installed only by the explicitly approved report preparation, not the deploy workflow.
export const COACH_REPORT_VERSION=1;
export const COACH_REPORT_SECTIONS_VERSION=3;
export const COACH_ROUND_DETAIL_BODY_VERSION=1;
const candidates='coach_report_candidates', revisions='coach_report_revisions', facts='coach_report_round_facts';
function roundOpenings(kills:string){
 return `(SELECT json_group_array(json_array(round_id,killer,victim,time))
  FROM (SELECT json_extract(value,'$.r') AS round_id,json_extract(value,'$.t') AS time,
   json_extract(value,'$.killer') AS killer,json_extract(value,'$.victim') AS victim,
   row_number() OVER (PARTITION BY json_extract(value,'$.r') ORDER BY json_extract(value,'$.t'),CAST(key AS INTEGER)) AS position
   FROM json_each(CASE WHEN json_valid(${kills}) THEN ${kills} ELSE '[]' END)
   WHERE type='object' AND json_type(value,'$.r')='integer' AND json_type(value,'$.t')='integer'
    AND json_type(value,'$.victim')='text') WHERE position=1)`;
}
export const COACH_REPORT_SCHEMA=[
 `CREATE TABLE IF NOT EXISTS ${candidates}(puuid TEXT NOT NULL,match_id TEXT NOT NULL,ended_at INTEGER NOT NULL,
   PRIMARY KEY(puuid,match_id))`,
 `CREATE INDEX IF NOT EXISTS coach_report_latest ON ${candidates}(puuid,ended_at DESC,match_id DESC)`,
 `CREATE INDEX IF NOT EXISTS coach_report_match_owners ON ${candidates}(match_id,puuid)`,
 `CREATE TABLE IF NOT EXISTS ${revisions}(puuid TEXT PRIMARY KEY,revision INTEGER NOT NULL)`,
 `CREATE TABLE IF NOT EXISTS ${facts}(match_id TEXT NOT NULL,version INTEGER NOT NULL,events_recorded_at INTEGER NOT NULL,
   rounds INTEGER,kills INTEGER,openings_json TEXT NOT NULL CHECK(json_valid(openings_json)), PRIMARY KEY(match_id,version))`,
 `CREATE TABLE IF NOT EXISTS coach_report_sections(scope TEXT NOT NULL,version INTEGER NOT NULL,
   stamp TEXT NOT NULL,overview TEXT NOT NULL,rounds TEXT NOT NULL,details TEXT NOT NULL,round_detail TEXT NOT NULL,
   PRIMARY KEY(scope,version))`,
 `CREATE TABLE IF NOT EXISTS coach_round_detail_bodies(scope TEXT NOT NULL,version INTEGER NOT NULL,body_version INTEGER NOT NULL,
  stamp TEXT NOT NULL,body TEXT NOT NULL CHECK(json_valid(body)),PRIMARY KEY(scope,version,body_version)) WITHOUT ROWID`,
 ...['INSERT','UPDATE'].map(op=>`CREATE TRIGGER IF NOT EXISTS coach_round_detail_body_${op.toLowerCase()}_v${COACH_ROUND_DETAIL_BODY_VERSION}
  AFTER ${op} ON coach_report_sections BEGIN
   INSERT INTO coach_round_detail_bodies(scope,version,body_version,stamp,body)
    VALUES(NEW.scope,NEW.version,${COACH_ROUND_DETAIL_BODY_VERSION},NEW.stamp,
     json_object('section','round-detail','revision',NEW.stamp,'data',json(NEW.round_detail)))
    ON CONFLICT(scope,version,body_version) DO UPDATE SET stamp=excluded.stamp,body=excluded.body;
 END`),
 `CREATE TRIGGER IF NOT EXISTS coach_round_detail_body_delete AFTER DELETE ON coach_report_sections BEGIN
  DELETE FROM coach_round_detail_bodies WHERE scope=OLD.scope AND version=OLD.version;
 END`,
 ...['INSERT','UPDATE'].map(op=>`CREATE TRIGGER IF NOT EXISTS coach_report_roster_${op.toLowerCase()} AFTER ${op} ON valorant_match_rosters BEGIN
   INSERT INTO ${revisions}(puuid,revision) SELECT puuid,1 FROM ${candidates} WHERE match_id=NEW.match_id
    ON CONFLICT(puuid) DO UPDATE SET revision=revision+1;
   DELETE FROM ${candidates} WHERE match_id=NEW.match_id;
   INSERT OR IGNORE INTO ${candidates}(puuid,match_id,ended_at)
    SELECT DISTINCT json_extract(value,'$.puuid'),NEW.match_id,NEW.ended_at
    FROM json_each(CASE WHEN json_valid(NEW.players_json) THEN NEW.players_json ELSE '[]' END)
    WHERE type='object' AND json_type(value,'$.puuid')='text' AND length(json_extract(value,'$.puuid')) BETWEEN 1 AND 128
     AND NEW.ended_at IS NOT NULL LIMIT 10;
   INSERT INTO ${revisions}(puuid,revision) SELECT puuid,1 FROM ${candidates} WHERE match_id=NEW.match_id
    ON CONFLICT(puuid) DO UPDATE SET revision=revision+1;
 END`),
 `CREATE TRIGGER IF NOT EXISTS coach_report_roster_delete AFTER DELETE ON valorant_match_rosters BEGIN
   INSERT INTO ${revisions}(puuid,revision) SELECT puuid,1 FROM ${candidates} WHERE match_id=OLD.match_id
    ON CONFLICT(puuid) DO UPDATE SET revision=revision+1;
   DELETE FROM ${candidates} WHERE match_id=OLD.match_id;
 END`,
 ...['INSERT','UPDATE'].map(op=>`CREATE TRIGGER IF NOT EXISTS coach_report_events_${op.toLowerCase()} AFTER ${op} ON valorant_match_round_events BEGIN
   INSERT INTO ${facts}(match_id,version,events_recorded_at,rounds,kills,openings_json)
    VALUES(NEW.match_id,${COACH_REPORT_VERSION},NEW.recorded_at,
      CASE WHEN json_valid(NEW.rounds_json) THEN json_array_length(NEW.rounds_json) END,
      CASE WHEN json_valid(NEW.kills_json) THEN json_array_length(NEW.kills_json) END,${roundOpenings('NEW.kills_json')})
    ON CONFLICT(match_id,version) DO UPDATE SET events_recorded_at=excluded.events_recorded_at,rounds=excluded.rounds,kills=excluded.kills,openings_json=excluded.openings_json;
   INSERT INTO ${revisions}(puuid,revision) SELECT puuid,1 FROM ${candidates} WHERE match_id=NEW.match_id
    ON CONFLICT(puuid) DO UPDATE SET revision=revision+1;
 END`),
 `CREATE TRIGGER IF NOT EXISTS coach_report_events_delete AFTER DELETE ON valorant_match_round_events BEGIN
   DELETE FROM ${facts} WHERE match_id=OLD.match_id;
   INSERT INTO ${revisions}(puuid,revision) SELECT puuid,1 FROM ${candidates} WHERE match_id=OLD.match_id
    ON CONFLICT(puuid) DO UPDATE SET revision=revision+1;
 END`
];
export const REBUILD_COACH_CANDIDATES_SQL=`INSERT OR IGNORE INTO ${candidates}(puuid,match_id,ended_at)
 SELECT json_extract(p.value,'$.puuid'),r.match_id,r.ended_at
 FROM valorant_match_rosters r JOIN json_each(CASE WHEN json_valid(r.players_json) AND json_array_length(r.players_json)<=10 THEN r.players_json ELSE '[]' END) p
 WHERE p.type='object' AND json_type(p.value,'$.puuid')='text' AND length(json_extract(p.value,'$.puuid')) BETWEEN 1 AND 128 AND r.ended_at IS NOT NULL`;
export const REBUILD_COACH_FACTS_SQL=`INSERT OR IGNORE INTO ${facts}(match_id,version,events_recorded_at,rounds,kills,openings_json)
 SELECT match_id,${COACH_REPORT_VERSION},recorded_at,
 CASE WHEN json_valid(rounds_json) THEN json_array_length(rounds_json) END,
 CASE WHEN json_valid(kills_json) THEN json_array_length(kills_json) END,${roundOpenings('kills_json')}
 FROM valorant_match_round_events`;
export type ReportMatchRow={match_id:string;ended_at:number;recorded_at:number;map:string|null;act_name:string|null;players_json:string;teams_json:string|null;
 rounds_json:string|null;kills_json:string|null;events_recorded_at:number|null;round_count?:number|null;kill_count?:number|null};

// Each owned account is first constrained by the covering index. A two-account
// owner may appear twice in one match; deduplicate before picking the final window.
export async function readCoachIndexedRows(db:D1Database,ids:readonly string[],limit=250){
 if(!ids.length||ids.length>2||!Number.isSafeInteger(limit)||limit<1||limit>250)throw Error('Invalid coach match window');
 const perOwner=ids.map((_,i)=>`c${i} AS (SELECT match_id,ended_at FROM ${candidates}
  WHERE puuid=? ORDER BY ended_at DESC,match_id DESC LIMIT ?)`);
 const union=ids.map((_,i)=>`SELECT match_id,ended_at FROM c${i}`).join(' UNION ');
 return db.prepare(`WITH ${perOwner.join(',')}, recent AS (
  SELECT match_id,ended_at FROM (${union}) ORDER BY ended_at DESC,match_id DESC LIMIT ?
 )
 SELECT r.match_id,r.ended_at,r.recorded_at,r.map,r.act_name,r.players_json,r.teams_json,
  e.rounds_json,e.kills_json,e.recorded_at AS events_recorded_at,f.rounds AS round_count,f.kills AS kill_count
 FROM recent c JOIN valorant_match_rosters r ON r.match_id=c.match_id
 LEFT JOIN valorant_match_round_events e ON e.match_id=c.match_id
 LEFT JOIN ${facts} f ON f.match_id=c.match_id AND f.version=${COACH_REPORT_VERSION} AND f.events_recorded_at=e.recorded_at
 ORDER BY c.ended_at DESC,c.match_id DESC`).bind(...ids.flatMap(id=>[id,limit]),limit).all<ReportMatchRow>();
}
type ReportSection='overview'|'rounds'|'details'|'round-detail';
const sectionKeys={
 rounds:new Set(['roundContribution','roundSequence']),
 roundDetail:new Set(['roundContext','fullDiagnosis','coachingNotes','coachSignals','individual','individualMapAgent']),
 details:new Set(['matchTrend','matchFeedback'])
};
function sortedIds(ids:readonly string[]){return [...new Set(ids)].sort();}
async function reportStamp(db:D1Database,ids:readonly string[]){
 const ordered=sortedIds(ids);
 if(!ordered.length||ordered.length>2)throw Error('Invalid coach report owner');
 const read=await db.prepare(`SELECT puuid,revision FROM ${revisions} WHERE puuid IN (${ordered.map(()=>'?').join(',')})`)
  .bind(...ordered).all<{puuid:string;revision:number}>();
 const revisionsById=new Map(read.results.map(r=>[r.puuid,r.revision]));
 return {scope:JSON.stringify(ordered),stamp:JSON.stringify(ordered.map(id=>revisionsById.get(id)??0)),ids:ordered};
}
// Private keyset reader for a revision-pinned, bounded background scan.
// The cursor is internal; do not accept it from an unauthenticated client.
export type CoachReportScanCursor={endedAt:number;matchId:string};
export type CoachReportScan={version:1;scope:string;stamp:string;processed:number;cursor:CoachReportScanCursor|null;done:boolean};
export async function beginCoachReportScan(db:D1Database,ids:readonly string[]):Promise<CoachReportScan>{
 const r=await reportStamp(db,ids);return {version:1,scope:r.scope,stamp:r.stamp,processed:0,cursor:null,done:false};
}
export async function readCoachReportScanPage(db:D1Database,ids:readonly string[],scan:CoachReportScan,batchSize:number){
 if(scan.version!==1||scan.done||!Number.isSafeInteger(scan.processed)||scan.processed<0||scan.processed>=250||!Number.isSafeInteger(batchSize)||batchSize<1||batchSize>8||Boolean(scan.cursor)!==(scan.processed>0))throw Error('Invalid report scan checkpoint');
 const before=await reportStamp(db,ids);
 if(before.scope!==scan.scope||before.stamp!==scan.stamp)throw Error('Stale or cross-owner report scan');
 const limit=Math.min(batchSize,250-scan.processed),cursor=scan.cursor;
 if(cursor&&(!Number.isSafeInteger(cursor.endedAt)||typeof cursor.matchId!=='string'||!cursor.matchId))throw Error('Invalid report scan cursor');
 const perOwner=before.ids.map((_,i)=>`c${i} AS (SELECT match_id,ended_at FROM ${candidates}
  WHERE puuid=?${cursor?' AND (ended_at,match_id)<(?,?)':''} ORDER BY ended_at DESC,match_id DESC LIMIT ?)`);
 const union=before.ids.map((_,i)=>`SELECT match_id,ended_at FROM c${i}`).join(' UNION ');
 const page=await db.prepare(`WITH ${perOwner.join(',')}, recent AS (
  SELECT match_id,ended_at FROM (${union}) ORDER BY ended_at DESC,match_id DESC LIMIT ?
 )
 SELECT r.match_id,r.ended_at,r.recorded_at,r.map,r.act_name,r.players_json,r.teams_json,
  e.rounds_json,e.kills_json,e.recorded_at AS events_recorded_at,f.rounds AS round_count,f.kills AS kill_count
 FROM recent c JOIN valorant_match_rosters r ON r.match_id=c.match_id
 LEFT JOIN valorant_match_round_events e ON e.match_id=r.match_id
 LEFT JOIN ${facts} f ON f.match_id=c.match_id AND f.version=${COACH_REPORT_VERSION} AND f.events_recorded_at=e.recorded_at
 ORDER BY c.ended_at DESC,c.match_id DESC`).bind(...before.ids.flatMap(id=>cursor?[id,cursor.endedAt,cursor.matchId,limit]:[id,limit]),limit).all<ReportMatchRow>();
 const after=await reportStamp(db,ids);
 if(after.stamp!==scan.stamp||after.scope!==scan.scope)throw Error('Report scan changed during read');
 if(page.results.length>limit)throw Error('Report scan exceeded limit');
 const last=page.results.at(-1),processed=scan.processed+page.results.length;
 const next:CoachReportScan={...scan,processed,cursor:last?{endedAt:last.ended_at,matchId:last.match_id}:cursor,done:processed===250||page.results.length<limit};
 if(last&&(!Number.isSafeInteger(last.ended_at)||!last.match_id))throw Error('Invalid report scan boundary');
 // No checkpoint is advanced on failure; a caller can retry a smaller batch.
 const chars=page.results.reduce((n,r)=>n+r.players_json.length+(r.teams_json?.length??0)+(r.rounds_json?.length??0)+(r.kills_json?.length??0),0);
 if(chars>262144)throw Error('Report scan requires smaller batch or finer-grained row');
 return {rows:page.results,next};
}

/** Call from offline/non-request preparation. CAS prevents publishing stale analysis. */
export async function rebuildCoachReportSections(db:D1Database,ids:readonly string[],generate:()=>Promise<Record<string,unknown>>){
 const input=await reportStamp(db,ids);
 const overview:Record<string,unknown>={},rounds:Record<string,unknown>={},details:Record<string,unknown>={},roundDetail:Record<string,unknown>={};
 for(const [name,value] of Object.entries(await generate())){
  if(name==='performance'&&value&&typeof value==='object'&&!Array.isArray(value)){
   const {timeline,...summary}=value as Record<string,unknown>;
   if(Array.isArray(timeline))details.performanceTimeline=timeline;
   overview.performance=summary;
  }else if(sectionKeys.rounds.has(name))rounds[name]=value;
  else if(sectionKeys.roundDetail.has(name))roundDetail[name]=value;
  else if(sectionKeys.details.has(name))details[name]=value;
  else overview[name]=value;
 }
 const sections=[overview,rounds,details,roundDetail].map(value=>JSON.stringify(value));
 if(sections.some(value=>new TextEncoder().encode(value).length>512*1024))throw Error('Coach section exceeded storage bounds');
 const checks=input.ids.map(()=>`COALESCE((SELECT revision FROM ${revisions} WHERE puuid=?),0)`).join(',');
 const stored=await db.prepare(`INSERT INTO coach_report_sections(scope,version,stamp,overview,rounds,details,round_detail)
  SELECT ?,?,?,?,?,?,? WHERE json_array(${checks})=?
  ON CONFLICT(scope,version) DO UPDATE SET stamp=excluded.stamp,overview=excluded.overview,
   rounds=excluded.rounds,details=excluded.details,round_detail=excluded.round_detail`)
  .bind(input.scope,COACH_REPORT_SECTIONS_VERSION,input.stamp,...sections,...input.ids,input.stamp).run();
 return Boolean(stored.meta.changes);
}
export async function readCoachReportSnapshotSection(db:D1Database,ids:readonly string[],section:ReportSection){
 const ordered=sortedIds(ids);
 if(!ordered.length||ordered.length>2||!['overview','rounds','details','round-detail'].includes(section))throw Error('Invalid coach report section');
 const checks=ordered.map(()=>`COALESCE((SELECT revision FROM ${revisions} WHERE puuid=?),0)`).join(',');
 const column=section==='round-detail'?'round_detail':section;
 const row=await db.prepare(`SELECT ${column} AS payload,stamp AS revision FROM coach_report_sections
  WHERE scope=? AND version=? AND stamp=json_array(${checks})`).bind(JSON.stringify(ordered),COACH_REPORT_SECTIONS_VERSION,...ordered)
  .first<{payload:string;revision:string}>();
 return row??null;
}

export async function readCoachReportSection(db:D1Database,ids:readonly string[],section:ReportSection){
 return (await readCoachReportSnapshotSection(db,ids,section))?.payload??null;
}

/** Stored sections are already JSON-encoded from the authorized report projection. */
export function coachReportSectionResponse(section:ReportSection,snapshot:{payload:string;revision:string},init?:HeadersInit){
 const headers=new Headers(init);
 headers.set('Content-Type','application/json; charset=utf-8');
 return new Response(coachReportSectionBody(section,snapshot),{headers});
}
export function coachReportSectionBody(section:ReportSection,snapshot:{payload:string;revision:string}){
 return `{"section":${JSON.stringify(section)},"revision":${JSON.stringify(snapshot.revision)},"data":${snapshot.payload}}`;
}

export async function readCoachRoundDetailBody(db:D1Database,ids:readonly string[]){
 const ordered=sortedIds(ids);
 if(!ordered.length||ordered.length>2)throw Error('Invalid coach report owner');
 const checks=ordered.map(()=>`COALESCE((SELECT revision FROM ${revisions} WHERE puuid=?),0)`).join(',');
 return await db.prepare(`SELECT body,stamp AS revision FROM coach_round_detail_bodies
  WHERE scope=? AND version=? AND body_version=? AND stamp=json_array(${checks})`)
  .bind(JSON.stringify(ordered),COACH_REPORT_SECTIONS_VERSION,COACH_ROUND_DETAIL_BODY_VERSION,...ordered)
  .first<{body:string;revision:string}>()??null;
}
