import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {attachArchiveBinding} from '../scripts/attach-position-archive-binding.mjs';
import {deploymentConfig} from '../scripts/live-settings.mjs';
const primary='aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',archive='bbbbbbbb-cccc-dddd-eeee-ffffffffffff';
const env={CLOUDFLARE_ACCOUNT_ID:'a'.repeat(32),CLOUDFLARE_API_TOKEN:'test'};
function fixture(t){const d=mkdtempSync(join(tmpdir(),'coach-archive-'));t.after(()=>rmSync(d,{recursive:true,force:true}));const f=join(d,'wrangler.jsonc');writeFileSync(f,JSON.stringify({name:'valorant-results',d1_databases:[{binding:'DB',database_id:primary}]}));return {d,f};}
const request=(rows)=>async(url,opts)=>{assert.match(url,/d1\/database\?per_page=100$/);assert.equal(opts.method,undefined);return {ok:true,json:async()=>({success:true,result:rows})};};
const named={name:'keso-coach-position-archive',uuid:archive};
test('attaches exactly one pre-existing distinct D1 binding and is idempotent',async t=>{
 const {d,f}=fixture(t);await attachArchiveBinding(d,env,request([named]));await attachArchiveBinding(d,env,request([named]));
 const config=JSON.parse(readFileSync(f,'utf8'));assert.equal(config.d1_databases.length,2);assert.equal(config.d1_databases[1].database_id,archive);
});
test('missing, duplicate and primary-as-archive never modify configuration',async t=>{
 const {d,f}=fixture(t),before=readFileSync(f,'utf8');for(const rows of [[],[named,named],[{...named,uuid:primary}]])await assert.rejects(attachArchiveBinding(d,env,request(rows)));assert.equal(readFileSync(f,'utf8'),before);
});
test('existing private archive binding survives recovery and cannot alias primary',()=>{
 const settings={compatibility_date:'2026-10-24',bindings:[{type:'d1',name:'DB',id:primary},{type:'d1',name:'COACH_POSITION_ARCHIVE',id:archive},{type:'secret_text',name:'HENRIK_API_KEY'},{type:'secret_text',name:'DISCORD_WEBHOOK_URL'}]};
 const result=deploymentConfig(settings,[{cron:'* * * * *'}],'valorant-results');assert.equal(result.d1_databases.length,2);assert.equal(result.d1_databases[1].database_id,archive);
 assert.throws(()=>deploymentConfig({...settings,bindings:settings.bindings.map(b=>b.name==='COACH_POSITION_ARCHIVE'?{...b,id:primary}:b)},[{cron:'* * * * *'}],'valorant-results'));
});
