import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {LEGACY_CRON,resolveCronRoute} from '../src/cron-routing.ts';

test('only the deployed legacy expression routes; equivalent and unknown expressions fail closed',()=>{
 assert.equal(resolveCronRoute(LEGACY_CRON),'legacy');
 for(const cron of [undefined,null,'','*/1 * * * *','0-59 * * * *','* * * * * ','0 * * * *','legacy',{}])assert.equal(resolveCronRoute(cron),null);
});
test('routing guard is first executable statement in scheduled handler',()=>{
 const source=readFileSync(new URL('../src/index.ts',import.meta.url),'utf8');
 assert.match(source,/async scheduled\(_event: ScheduledController, env: Env, ctx: ExecutionContext\): Promise<void> \{\s*if\(resolveCronRoute\(_event\.cron\)!=='legacy'\)\{console\.warn\('unknown_cron_rejected'\);return;\}/);
});
