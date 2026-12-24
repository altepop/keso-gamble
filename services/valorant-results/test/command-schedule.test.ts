import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {URL as NodeURL} from 'node:url';
import {COMMAND_SLOTS,commandSlotDue} from '../src/command-schedule.ts';
test('each command registration runs once in ten minutes and never in the same minute as another',()=>{
 const jobs=Object.keys(COMMAND_SLOTS) as Array<keyof typeof COMMAND_SLOTS>,start=Date.parse('2026-12-24T13:00:00Z');
 const due=Array.from({length:10},(_,m)=>jobs.filter(job=>commandSlotDue(job,start+m*60_000+999)));
 assert.ok(due.every(list=>list.length<=1));
 assert.deepEqual(due.flat().sort(),[...jobs].sort());
});
test('the scheduled handler uses the slot of each registration',()=>{
 const source=readFileSync(new NodeURL('../src/index.ts',import.meta.url),'utf8');
 for(const [job,call] of [['music','ensureMusicCommand'],['rank','ensureRankCommand'],['games','ensureGameCommands'],['prediction','ensurePredictionCommand']])
  assert.match(source,new RegExp(`if\\(commandSlotDue\\('${job}',[^\\n]+\\n\\s+ctx\\.waitUntil\\(track\\(env,'[a-z_]+',\\(\\)=>${call}\\(env\\)`));
});
