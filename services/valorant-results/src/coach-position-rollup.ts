import {COACH_COMPETITIVE_MAP_POOL_V26_ACT6,COACH_COMPETITIVE_MAP_POOL_VERSION} from './coach-competitive-map-pool.ts';
import type {PositionSummary} from './coach-position-summary-types.ts';

const pool:readonly string[]=COACH_COMPETITIVE_MAP_POOL_V26_ACT6;
export const POSITION_ROLLUP_VERSION=1;
export const POSITION_PAGE_LIMIT=10;
export const positionOwnerKey=(ids:readonly string[])=>JSON.stringify([...new Set(ids)].sort());
const columns=['matches','verified','deaths','located_deaths','kills','located_kills','comparable','consistent','mismatched','frames','slots','coordinates','directions'] as const;
type Counts=Record<(typeof columns)[number],number>;
const countSql=columns.map(n=>n+' INTEGER NOT NULL CHECK('+n+'>=0)').join(',');
const members='archived_position_owner_matches',totals='archived_position_owner_maps';
const mini='archived_position_owner_inputs';

const pages='archived_position_owner_pages';
const pageVersion=1;
const compactPageLimit=5;
type PageLimit=typeof POSITION_PAGE_LIMIT|typeof compactPageLimit;
const pageColumns='scope,version,page_version,page_size,ended_at,match_id,body';
const pageJson=(pageLimit:PageLimit)=>`json_object('items',json_group_array(json(item)),
 'nextCursor',CASE WHEN COUNT(*)=${pageLimit} THEN ''||json_extract(json_group_array(json(cursor)),'$[#-1]') END)`;
const pageItem=`json_object('endedAt',ended_at,'map',CASE WHEN substr(map_bucket,1,1)<>'@' THEN map_bucket END,
 'coverage',json_object('sampleMatches',matches,'verifiedPositionMatches',verified,
  'missingOrInvalidPositionMatches',matches-verified,'observedOwnVictimEvents',deaths,'knownOwnVictimLocations',located_deaths,
  'observedOwnKillerEvents',kills,'knownOwnKillerLocations',located_kills),
 'parity',json_object('sampleMatches',matches,'comparableMatches',comparable,'consistentMatches',consistent,
  'mismatchedMatches',mismatched,'unavailableMatches',matches-comparable),
 'locations',json_object('observed',coordinates,'slots',slots,'directions',directions))`;
// Keep one materialized page for each valid start row so an old or
// non-boundary cursor still lands on the same page after an archive update.
// A single changed row can affect only its page and up to nine prior starts.
function refreshPages(row:'NEW'|'OLD',pageLimit:PageLimit){
 const key=`scope=${row}.scope AND version=${row}.version`;
 const op=row==='NEW'?'<=':'<';
 return `INSERT INTO ${pages}(${pageColumns})
  SELECT anchor.scope,anchor.version,${pageVersion},${pageLimit},anchor.ended_at,anchor.match_id,
   (SELECT ${pageJson(pageLimit)} FROM (
     SELECT ${pageItem} AS item,json_object('at',ended_at,'id',match_id) AS cursor
      FROM ${members} WHERE scope=anchor.scope AND version=anchor.version
       AND (ended_at,match_id)<=(anchor.ended_at,anchor.match_id)
      ORDER BY ended_at DESC,match_id DESC LIMIT ${pageLimit}
   ))
  FROM (SELECT scope,version,ended_at,match_id FROM ${members}
    WHERE ${key} AND (${row}.ended_at,${row}.match_id)${op}(ended_at,match_id)
    ORDER BY ended_at,match_id LIMIT ${row==='NEW'?pageLimit:pageLimit-1}) AS anchor WHERE true
  ON CONFLICT(scope,version,page_version,page_size,ended_at,match_id) DO UPDATE SET body=excluded.body
   WHERE ${pages}.body<>excluded.body;`;
}

const rollupBodies='archived_position_rollup_bodies';
const rollupBodyVersion=1;
const emptyRollupCounts=Object.fromEntries(columns.map(n=>[n,0])) as Counts;
function rollupCoverageSql(alias:string){
 const v=(n:string)=>alias+'.'+n;
 return `'sampleMatches',${v('matches')},'verifiedPositionMatches',${v('verified')},
  'missingOrInvalidPositionMatches',${v('matches')}-${v('verified')},
  'observedOwnVictimEvents',${v('deaths')},'knownOwnVictimLocations',${v('located_deaths')},
  'observedOwnKillerEvents',${v('kills')},'knownOwnKillerLocations',${v('located_kills')}`;
}
function rollupParitySql(alias:string){
 const v=(n:string)=>alias+'.'+n;
 return `'sampleMatches',${v('matches')},'comparableMatches',${v('comparable')},
  'consistentMatches',${v('consistent')},'mismatchedMatches',${v('mismatched')},
  'unavailableMatches',${v('matches')}-${v('comparable')}`;
}
const rollupGuidance='専用アーカイブに保存された全期間の試合です。整合性は保存時に照合しています。';
const literal=(value:string)=>"'"+value.replaceAll("'","''")+"'";
const mapValues=pool.map((map,i)=>`(${i},${literal(map)})`).join(',');
function rollupJson(row:'OLD'|'NEW'){
 const meta=`'version',${literal(String(COACH_COMPETITIVE_MAP_POOL_VERSION))},'historicalMatches',h.matches,
  'unknownMapMatches',u.matches,'sampleMatches',o.matches,'analysisOnly',json('true'),'guidance',${literal(rollupGuidance)}`;
 return `WITH source AS (
   SELECT map_bucket,${columns.join(',')} FROM ${totals} WHERE scope=${row}.scope AND version=${row}.version
  ), overall AS (SELECT ${columns.map(n=>`COALESCE(SUM(${n}),0) AS ${n}`).join(',')} FROM source),
  categories AS (
   SELECT COALESCE(SUM(matches) FILTER (WHERE map_bucket='@historical'),0) AS historical,
    COALESCE(SUM(matches) FILTER (WHERE map_bucket='@unknown'),0) AS unknown,
    COALESCE(SUM(comparable) FILTER (WHERE map_bucket='@historical'),0) AS historical_comparable,
    COALESCE(SUM(comparable) FILTER (WHERE map_bucket='@unknown'),0) AS unknown_comparable FROM source
  ), map_list(idx,map) AS (VALUES ${mapValues}), maps AS (
   SELECT list.map,${columns.map(n=>`COALESCE(s.${n},0) AS ${n}`).join(',')}
    FROM map_list list LEFT JOIN source s ON s.map_bucket=list.map ORDER BY list.idx
  )
  SELECT json_object(
   'positionCoverage',json_object(${rollupCoverageSql('o')},'guidance',${literal(rollupGuidance)}),
   'positionEventParity',json_object(${rollupParitySql('o')},'guidance',${literal(rollupGuidance)}),
   'mapPositionCoverage',json_object(${meta},'pool',
     json((SELECT json_group_array(json_object('map',m.map,${rollupCoverageSql('m')},'status',
       CASE WHEN m.matches=0 THEN '未収集' WHEN m.verified=0 THEN '位置データ未取得' WHEN m.verified<5 THEN 'まだ分かりません' ELSE '取得状況を確認可能' END)) FROM maps m))),
   'mapPositionEventParity',json_object(${meta},'historicalComparableMatches',h.comparable,'unknownMapComparableMatches',u.comparable,'pool',
     json((SELECT json_group_array(json_object('map',m.map,${rollupParitySql('m')},'status',
       CASE WHEN m.matches=0 THEN '未収集' WHEN m.comparable=0 THEN '比較不能' ELSE '整合性を確認可能' END)) FROM maps m))),
   'locationCoverage',json_object('observed',o.coordinates,'slots',o.slots,'directions',o.directions,'frames',o.frames)
  ) FROM overall o CROSS JOIN (SELECT historical AS matches,historical_comparable AS comparable FROM categories) h
   CROSS JOIN (SELECT unknown AS matches,unknown_comparable AS comparable FROM categories) u`;
}
export const POSITION_ROLLUP_SCHEMA=[
 `CREATE TABLE IF NOT EXISTS ${rollupBodies}(scope TEXT NOT NULL,version INTEGER NOT NULL,body_version INTEGER NOT NULL,
  body TEXT NOT NULL CHECK(json_valid(body)),PRIMARY KEY(scope,version,body_version)) WITHOUT ROWID`,
 `CREATE TABLE IF NOT EXISTS ${pages}(scope TEXT NOT NULL,version INTEGER NOT NULL,page_version INTEGER NOT NULL,page_size INTEGER NOT NULL,
  ended_at INTEGER NOT NULL,match_id TEXT NOT NULL,body TEXT NOT NULL CHECK(json_valid(body)),
  PRIMARY KEY(scope,version,page_version,page_size,ended_at,match_id)) WITHOUT ROWID`,
 `CREATE TABLE IF NOT EXISTS ${mini}(match_id TEXT NOT NULL, version INTEGER NOT NULL, digest TEXT NOT NULL, payload TEXT NOT NULL CHECK(json_valid(payload)), PRIMARY KEY(match_id,version))`,
 `CREATE TABLE IF NOT EXISTS ${members}(scope TEXT NOT NULL, version INTEGER NOT NULL, match_id TEXT NOT NULL, ended_at INTEGER NOT NULL, map_bucket TEXT NOT NULL, ${countSql}, PRIMARY KEY(scope,version,match_id))`,
 `CREATE INDEX IF NOT EXISTS coach_position_owner_page ON ${members}(scope,version,ended_at DESC,match_id DESC)`,
 `CREATE INDEX IF NOT EXISTS coach_position_members_by_match ON ${members}(match_id,version)`,
 `CREATE TABLE IF NOT EXISTS ${totals}(scope TEXT NOT NULL, version INTEGER NOT NULL, map_bucket TEXT NOT NULL, ${countSql}, PRIMARY KEY(scope,version,map_bucket))`,
 ...['INSERT','UPDATE','DELETE'].map(op=>{
  const row=op==='DELETE'?'OLD':'NEW';
  return `CREATE TRIGGER IF NOT EXISTS coach_position_rollup_body_${op.toLowerCase()}_v${rollupBodyVersion}
   AFTER ${op} ON ${totals} BEGIN
    INSERT INTO ${rollupBodies}(scope,version,body_version,body)
    VALUES(${row}.scope,${row}.version,${rollupBodyVersion},(${rollupJson(row)}))
    ON CONFLICT(scope,version,body_version) DO UPDATE SET body=excluded.body
     WHERE body<>excluded.body;
   END`;
 }),
 `CREATE TRIGGER IF NOT EXISTS coach_position_owner_subtract AFTER DELETE ON ${members} BEGIN
  UPDATE ${totals} SET ${columns.map(n=>n+'='+n+'-OLD.'+n).join(',')}
   WHERE scope=OLD.scope AND version=OLD.version AND map_bucket=OLD.map_bucket;
  DELETE FROM ${totals} WHERE scope=OLD.scope AND version=OLD.version AND map_bucket=OLD.map_bucket AND matches=0;
 END`,
 `CREATE TRIGGER IF NOT EXISTS coach_position_owner_add AFTER INSERT ON ${members} BEGIN
  INSERT INTO ${totals}(scope,version,map_bucket,${columns.join(',')})
  VALUES(NEW.scope,NEW.version,NEW.map_bucket,${columns.map(n=>'NEW.'+n).join(',')})
  ON CONFLICT(scope,version,map_bucket) DO UPDATE SET ${columns.map(n=>n+'='+n+'+excluded.'+n).join(',')};
 END`,
 `CREATE TRIGGER IF NOT EXISTS coach_position_page_insert_v${pageVersion} AFTER INSERT ON ${members} BEGIN
  ${refreshPages('NEW',POSITION_PAGE_LIMIT)}
  ${refreshPages('NEW',compactPageLimit)}
 END`,
 `CREATE TRIGGER IF NOT EXISTS coach_position_page_delete_v${pageVersion} AFTER DELETE ON ${members} BEGIN
  DELETE FROM ${pages} WHERE scope=OLD.scope AND version=OLD.version AND page_version=${pageVersion}
   AND ended_at=OLD.ended_at AND match_id=OLD.match_id;
  ${refreshPages('OLD',POSITION_PAGE_LIMIT)}
  ${refreshPages('OLD',compactPageLimit)}
 END`,
 ...['INSERT','UPDATE'].map(op=>`CREATE TRIGGER IF NOT EXISTS coach_position_rollup_from_summary_${op.toLowerCase()}
  AFTER ${op} ON archived_position_summaries WHEN NEW.rollup_json IS NOT NULL BEGIN
   INSERT INTO ${mini}(match_id,version,digest,payload) VALUES (NEW.id,NEW.version,NEW.digest,NEW.rollup_json)
   ON CONFLICT(match_id,version) DO UPDATE SET digest=excluded.digest,payload=excluded.payload
    WHERE ${mini}.digest<>excluded.digest OR ${mini}.payload<>excluded.payload;
  END`),
 ...['INSERT','UPDATE'].map(op=>`CREATE TRIGGER IF NOT EXISTS coach_position_owner_input_${op.toLowerCase()} AFTER ${op} ON ${mini} BEGIN
  DELETE FROM ${members} WHERE match_id=NEW.match_id AND version=NEW.version;
  INSERT INTO ${members}(scope,version,match_id,ended_at,map_bucket,${columns.join(',')})
   SELECT json_extract(value,'$[0]'),NEW.version,NEW.match_id,json_extract(value,'$[1]'),json_extract(value,'$[2]'),
    ${columns.map((_,i)=>"json_extract(value,'$["+(i+3)+"]')").join(',')}
   FROM json_each(NEW.payload);
 END`)
];
export type PositionRollupSource={map?:string|null;ended_at?:number|null;groups?:readonly string[][]};
export function buildPositionRollup(summary:PositionSummary,source:PositionRollupSource|null){
 const map=source?.map?pool.includes(source.map)?source.map:'@historical':'@unknown';
 const scopes=new Map(summary.roster.map((id,i)=>[positionOwnerKey([id]),[i]]));
 for(const group of source?.groups??[]){
  if(group.length!==2||group[0]===group[1])continue;
  const indexes=group.map(id=>summary.roster.indexOf(id)).filter(i=>i>=0);
  if(indexes.length)scopes.set(positionOwnerKey(group),indexes);
 }
 const entries=[];
 for(const [scope,indexes] of scopes){
  const verified=indexes.length===1&&summary.events>0?1:0;
  const own=verified?summary.owners[indexes[0]]:[0,0,0,0];
  const parity=summary.parity;
  entries.push([scope,source?.ended_at??0,map,1,verified,...own,parity==='unavailable'?0:1,
   parity==='consistent'?1:0,parity==='mismatched'?1:0,summary.events,summary.slots,summary.listed,summary.directions]);
 }
 return JSON.stringify(entries);
}
export const positionRollupSql=`INSERT INTO ${mini}(match_id,version,digest,payload)
 SELECT id,?,digest,? FROM archived_positions WHERE id=? AND digest=?
 ON CONFLICT(match_id,version) DO UPDATE SET digest=excluded.digest,payload=excluded.payload
 WHERE ${mini}.digest<>excluded.digest OR ${mini}.payload<>excluded.payload`;
export function positionRollupWrite(db:D1Database,id:string,digest:string,summary:PositionSummary,source:PositionRollupSource|null){
 return db.prepare(positionRollupSql).bind(POSITION_ROLLUP_VERSION,buildPositionRollup(summary,source),id,digest);
}
export async function readPositionGroups(db:D1Database){
 const rows=await db.prepare(`SELECT a.guild,a.subject_id,a.puuid FROM coach_profile_accounts a
  JOIN coach_profiles p ON p.guild=a.guild AND p.subject_id=a.subject_id`).all<{guild:string;subject_id:string;puuid:string}>();
 const groups=new Map<string,string[]>();
 for(const row of rows.results){
  const key=JSON.stringify([row.guild,row.subject_id]);
  const ids=groups.get(key)??[];ids.push(row.puuid);groups.set(key,ids);
 }
 return [...groups.values()].filter(x=>x.length===2&&x.every(id=>typeof id==='string'&&id.length>0&&id.length<=128));
}
const empty=()=>({...emptyRollupCounts});
const coverage=(v:Counts)=>({sampleMatches:v.matches,verifiedPositionMatches:v.verified,
 missingOrInvalidPositionMatches:v.matches-v.verified,observedOwnVictimEvents:v.deaths,knownOwnVictimLocations:v.located_deaths,
 observedOwnKillerEvents:v.kills,knownOwnKillerLocations:v.located_kills});
const parity=(v:Counts)=>({sampleMatches:v.matches,comparableMatches:v.comparable,consistentMatches:v.consistent,
 mismatchedMatches:v.mismatched,unavailableMatches:v.matches-v.comparable});
export async function readPositionRollup(db:D1Database,ids:readonly string[]){
 if(!ids.length||ids.length>2)throw Error('Invalid position scope');
 const result=await db.prepare(`SELECT map_bucket,${columns.join(',')} FROM ${totals} WHERE scope=? AND version=?`)
  .bind(positionOwnerKey(ids),POSITION_ROLLUP_VERSION).all<Counts&{map_bucket:string}>();
 return {...formatPositionRollup(result.results),rowsRead:result.meta?.rows_read??0,queries:1};
}
function formatPositionRollup(rows:readonly (Counts&{map_bucket:string})[]){
 const byMap=new Map(rows.map(r=>[r.map_bucket,r]));
 const overall=empty();
 for(const v of byMap.values())for(const n of columns)overall[n]+=v[n];
 const history=byMap.get('@historical')??empty(),unknown=byMap.get('@unknown')??empty();
 const extra={version:COACH_COMPETITIVE_MAP_POOL_VERSION,historicalMatches:history.matches,unknownMapMatches:unknown.matches,sampleMatches:overall.matches,analysisOnly:true};
 const guidance=rollupGuidance;
 return {
  positionCoverage:{...coverage(overall),guidance},
  positionEventParity:{...parity(overall),guidance},
  mapPositionCoverage:{...extra,guidance,pool:pool.map(map=>{
   const v=byMap.get(map)??empty();return {map,...coverage(v),status:!v.matches?'未収集':!v.verified?'位置データ未取得':v.verified<5?'まだ分かりません':'取得状況を確認可能'};
  })},
  mapPositionEventParity:{...extra,guidance,historicalComparableMatches:history.comparable,unknownMapComparableMatches:unknown.comparable,
   pool:pool.map(map=>{const v=byMap.get(map)??empty();return {map,...parity(v),status:!v.matches?'未収集':!v.comparable?'比較不能':'整合性を確認可能'};})},
  locationCoverage:{observed:overall.coordinates,slots:overall.slots,directions:overall.directions,frames:overall.frames}
 };
}
const emptyRollupBody=JSON.stringify(formatPositionRollup([]));
export async function readPositionRollupBody(db:D1Database,ids:readonly string[]){
 if(!ids.length||ids.length>2)throw Error('Invalid position scope');
 const page=await db.prepare(`SELECT body FROM ${rollupBodies} WHERE scope=? AND version=? AND body_version=?`)
  .bind(positionOwnerKey(ids),POSITION_ROLLUP_VERSION,rollupBodyVersion).all<{body:string}>();
 return page.results[0]?.body??emptyRollupBody;
}
type Cursor={at:number;id:string};
export function parsePositionCursor(value:string|null):Cursor|null{
 if(!value)return null;
 if(value.length>700)throw Error('Invalid position cursor');
 const data=JSON.parse(value) as Cursor;
 if(!data||!Number.isSafeInteger(data.at)||data.at<0||typeof data.id!=='string'||!data.id||data.id.length>128)throw Error('Invalid position cursor');
 return data;
}
const emptyPage='{"items":[],"nextCursor":null}';
export async function readPositionPage(db:D1Database,ids:readonly string[],cursor:Cursor|null,limit:PageLimit=POSITION_PAGE_LIMIT){
 if(!ids.length||ids.length>2)throw Error('Invalid position scope');
 const query=db.prepare(`SELECT body FROM ${pages}
  WHERE scope=? AND version=? AND page_version=? AND page_size=? ${cursor?'AND (ended_at,match_id)<(?,?)':''}
  ORDER BY ended_at DESC,match_id DESC LIMIT 1`);
 const args=[positionOwnerKey(ids),POSITION_ROLLUP_VERSION,pageVersion,limit,...(cursor?[cursor.at,cursor.id]:[])];
 const page=await query.bind(...args).all<{body:string}>();
 return {body:page.results[0]?.body??emptyPage,rowsRead:page.meta?.rows_read??0,queries:1};
}
