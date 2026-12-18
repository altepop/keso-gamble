import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Miniflare} from 'miniflare';

test('legacy recovery avoids historical scans after retries are exhausted',async()=>{
 const runtime=new Miniflare({workers:[{config:{name:'legacy-cost',compatibilityDate:'2026-10-24',env:{DB:{type:'d1'}},manifest:{mainModule:'worker.mjs',modules:{'worker.mjs':{type:'esm',contents:'export default {fetch(){return new Response("ok")}}'}}}}}]});
 try{
  const db=await runtime.getD1Database('DB','legacy-cost');
  const before=`SELECT r.match_id,r.ended_at,r.players_json
 FROM valorant_match_rosters r
 JOIN valorant_match_round_events e ON e.match_id=r.match_id
 WHERE e.rounds_json IS NOT NULL AND e.kills_json IS NULL AND r.ended_at<?
 AND EXISTS (SELECT 1 FROM json_each(r.players_json) p
   WHERE json_extract(p.value,'$.name')='Dolly' AND json_extract(p.value,'$.tag')='SDGs')
 AND EXISTS (SELECT 1 FROM monitor_state s
   WHERE s.key='coach_round_backfill:unavailable:'||r.match_id AND s.value='missing_kills')
 AND EXISTS (SELECT 1 FROM monitor_state s WHERE s.key='coach_round_backfill:retry_once:'||r.match_id)
 AND NOT EXISTS (SELECT 1 FROM monitor_state s
   WHERE s.key='coach_round_backfill:legacy_v2_once:'||r.match_id)
 ORDER BY r.ended_at DESC LIMIT 1`;
  const after=readFileSync(new URL('../src/coach-v2-recovery.ts',import.meta.url),'utf8').split('const PICK=`')[1].split('`;')[0];
  for(const sql of [
   'CREATE TABLE monitor_state(key TEXT PRIMARY KEY,value TEXT NOT NULL)',
   'CREATE TABLE valorant_match_rosters(match_id TEXT PRIMARY KEY,ended_at INTEGER,players_json TEXT)',
   'CREATE INDEX recent ON valorant_match_rosters(ended_at DESC)',
   'CREATE TABLE valorant_match_round_events(match_id TEXT PRIMARY KEY,rounds_json TEXT,kills_json TEXT)',
   "WITH RECURSIVE n(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM n WHERE i<1000) INSERT INTO valorant_match_rosters SELECT 'm'||i,i,'[{\"name\":\"Dolly\",\"tag\":\"SDGs\"}]' FROM n",
   "INSERT INTO valorant_match_round_events SELECT match_id,'[]',NULL FROM valorant_match_rosters"
  ])await db.prepare(sql).run();
  const plan=await db.prepare('EXPLAIN QUERY PLAN '+after).bind(1001).all();
  const compare=async(expected,strict)=>{
   const [a,b]=await db.batch([before,after].map(sql=>db.prepare(sql).bind(1001)));
   assert.deepEqual(b.results,a.results);
   assert.equal(b.results[0]?.match_id,expected);
   console.log('LEGACY_COST',JSON.stringify({before:a.meta.rows_read,after:b.meta.rows_read,calls:1,plan:plan.results.map(x=>x.detail)}));
   if(strict)assert.ok(b.meta.rows_read<a.meta.rows_read);
  };
  const put=(key,value='1')=>db.prepare('INSERT INTO monitor_state VALUES(?,?)').bind('coach_round_backfill:'+key,value).run();
  await put('enabled','rechecked');
  await compare(undefined,true);
  await put('unavailable:m1','missing_kills');
  await compare(undefined,true);
  await put('retry_once:m1');
  await compare('m1',false);
  await put('legacy_v2_once:m1');
  await compare(undefined,true);
 }finally{await runtime.dispose();}
});
