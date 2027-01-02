import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync,mkdirSync,writeFileSync,readFileSync,readdirSync,rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { extractSettings,deploymentConfig,prepareLiveSettings } from '../scripts/live-settings.mjs';
const players=[{riotId:'Example#TEST',name:'Example'}];
const discord={applicationId:'100000000000000001',guildId:'100000000000000002',publicKey:'a'.repeat(64)};
const source=`var players_default=${JSON.stringify(players)};var discord_config_default=${JSON.stringify(discord)};`;
const settings={compatibility_date:'2026-10-24',bindings:[{type:'d1',name:'DB',id:'00000000-0000-0000-0000-000000000001'},{type:'secret_text',name:'HENRIK_API_KEY'},{type:'secret_text',name:'DISCORD_WEBHOOK_URL'}]};
const schedules=[{cron:'* * * * *'}];
test('static JSON is read without executing any downloaded JavaScript',()=>{
 assert.deepEqual(extractSettings(source+'throw Error("must never run")'),{players,discord});
 assert.throws(()=>extractSettings(source.replace(JSON.stringify(players),'runUntrustedCode()')),/static JSON/);
 assert.throws(()=>extractSettings(source+'var players_default=[];'),/Ambiguous/);
});
test('missing or malformed production configuration is rejected',()=>{
 assert.throws(()=>extractSettings('const players_default=[];'),/players/);
 assert.throws(()=>extractSettings(source.replace('"applicationId":"100000000000000001"','"applicationId":"bad"')),/Discord/);
});
test('D1 identity and schedules are preserved; secret values are never generated',()=>{
 const config=deploymentConfig(settings,schedules,'example-worker');
 assert.equal(config.d1_databases[0].database_id,settings.bindings[0].id);
 assert.deepEqual(config.triggers.crons,['* * * * *']);assert.equal(config.keep_vars,true);
 assert.doesNotMatch(JSON.stringify(config),/HENRIK_API_KEY|DISCORD_WEBHOOK_URL/);
});
test('unknown bindings and changed cron fail closed before deployment',()=>{
 assert.throws(()=>deploymentConfig({...settings,bindings:[...settings.bindings,{type:'r2_bucket',name:'FILES'}]},schedules,'example'),/Unrecognized/);
 assert.throws(()=>deploymentConfig(settings,[{cron:'0 * * * *'}],'example'),/schedule differs/);
 assert.throws(()=>deploymentConfig({...settings,bindings:settings.bindings.slice(0,1)},schedules,'example'),/secret binding/);
});
function fixture(t){const dir=mkdtempSync(join(tmpdir(),'live-settings-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));mkdirSync(join(dir,'src'));writeFileSync(join(dir,'src/index.ts'),'export default {};');writeFileSync(join(dir,'rewards-config.json'),JSON.stringify({enabled:false,startsAt:null,modes:{competitive:{participation:null,winBonus:null}}}));return dir;}
const env={CLOUDFLARE_API_TOKEN:'example-token-never-write',CLOUDFLARE_ACCOUNT_ID:'a'.repeat(32),VALORANT_RESULTS_WORKER:'example-worker'};
test('live settings are written only after successful API reads and validations',async t=>{
 const dir=fixture(t);const requests=[];const request=async(url,options)=>{requests.push(url);assert.equal(options.headers.Authorization,'Bearer '+env.CLOUDFLARE_API_TOKEN);if(url.endsWith('/content/v2')){const form=new FormData();form.set('index.js',new Blob([source],{type:'application/javascript'}),'index.js');return new Response(form);}return Response.json({success:true,result:url.endsWith('/schedules')?{schedules}:settings});};
 await prepareLiveSettings(dir,env,request);assert.equal(requests.length,3);assert.ok(requests[2].endsWith('/content/v2'));
 assert.deepEqual(JSON.parse(readFileSync(join(dir,'players.json'))),[...players,{riotId:'mecael#2489',name:'小林'}]);
 assert.equal(JSON.parse(readFileSync(join(dir,'discord-config.json'))).guildId,discord.guildId);
 assert.deepEqual(JSON.parse(readFileSync(join(dir,'reward-accounts.json'))),{guildId:discord.guildId,accounts:[]});
 for(const name of ['players.json','discord-config.json','wrangler.jsonc','reward-accounts.json'])assert.ok(!readFileSync(join(dir,name),'utf8').includes(env.CLOUDFLARE_API_TOKEN));
});
test('bad Secrets, remote errors and enabled rewards stop recovery',async t=>{
 const dir=fixture(t);
 await assert.rejects(prepareLiveSettings(dir,{},()=>{throw Error('must not call');}),/Secrets/);
 await assert.rejects(prepareLiveSettings(dir,env,async()=>new Response('private response',{status:403})),/Cloudflare read failed \(403\)/);
 writeFileSync(join(dir,'rewards-config.json'),JSON.stringify({enabled:true,startsAt:null,modes:{}}));
 await assert.rejects(prepareLiveSettings(dir,env,()=>{throw Error('must not call');}),/monitor-only/);
});
test('wallet deployment requires the already-provisioned key and a matching encrypted mapping',async t=>{
 const {generateKeyPairSync,createHash,createPublicKey}=await import('node:crypto');
 const dir=fixture(t),publicKey=generateKeyPairSync('rsa',{modulusLength:2048,publicKeyEncoding:{type:'spki',format:'pem'}}).publicKey;
 writeFileSync(join(dir,'src/index.ts'),"import {initializeKp} from './kp.ts';");
 writeFileSync(join(dir,'kp-bootstrap.encrypted.json'),JSON.stringify({version:1,keyFingerprint:'0'.repeat(64),ciphertext:'cipher',wrappedKey:'wrapped'}));
 writeFileSync(join(dir,'kp-extra-accounts.encrypted.json'),JSON.stringify({version:1,keyFingerprint:'0'.repeat(64),ciphertext:'cipher',wrappedKey:'wrapped',iv:'nonce'}));
 await assert.rejects(prepareLiveSettings(dir,env,async()=>Response.json({success:true,result:settings})),/not provisioned/);
 const active={...settings,bindings:[...settings.bindings,{type:'plain_text',name:'KP_BOOTSTRAP_PUBLIC_KEY',text:publicKey},{type:'secret_text',name:'KP_BOOTSTRAP_PRIVATE_KEY'}]};
 await assert.rejects(prepareLiveSettings(dir,env,async()=>Response.json({success:true,result:active})),/another key/);
 const keyFingerprint=createHash('sha256').update(createPublicKey(publicKey).export({type:'spki',format:'der'})).digest('hex');
 writeFileSync(join(dir,'kp-bootstrap.encrypted.json'),JSON.stringify({version:1,keyFingerprint,ciphertext:'cipher',wrappedKey:'wrapped'}));
 writeFileSync(join(dir,'kp-extra-accounts.encrypted.json'),JSON.stringify({version:1,keyFingerprint,ciphertext:'cipher',wrappedKey:'wrapped',iv:'nonce'}));
 await prepareLiveSettings(dir,env,async url=>{if(url.endsWith('/content/v2'))return new Response(source,{headers:{'Content-Type':'application/javascript'}});return Response.json({success:true,result:url.endsWith('/schedules')?{schedules}:active});});
 assert.equal(JSON.parse(readFileSync(join(dir,'wrangler.jsonc'))).vars.KP_BOOTSTRAP_PUBLIC_KEY,publicKey);
});
test('voice and racing Durable Objects are retained while unknown bindings are rejected',()=>{
 const bound={...settings,bindings:[...settings.bindings,{type:'durable_object_namespace',name:'VOICE_GATEWAY',class_name:'VoiceGateway',script_name:'example'}]};
 const config=deploymentConfig(bound,schedules,'example');assert.deepEqual(config.durable_objects.bindings,[{name:'VOICE_GATEWAY',class_name:'VoiceGateway'},{name:'RACE_BROADCAST',class_name:'RaceBroadcaster'},{name:'MUSIC_SESSION',class_name:'MusicSession'}]);assert.deepEqual(config.migrations,[{tag:'voice-v1',new_sqlite_classes:['VoiceGateway']},{tag:'race-broadcast-v1',new_sqlite_classes:['RaceBroadcaster']},{tag:'music-session-v1',new_sqlite_classes:['MusicSession']}]);
 assert.throws(()=>deploymentConfig({...bound,bindings:[...settings.bindings,{type:'durable_object_namespace',name:'VOICE_GATEWAY',class_name:'Other'}]},schedules,'example'),/Unrecognized/);
 assert.doesNotThrow(()=>deploymentConfig({...bound,bindings:[...bound.bindings,{type:'durable_object_namespace',name:'RACE_BROADCAST',class_name:'RaceBroadcaster',script_name:'example'}]},schedules,'example'));
 assert.doesNotThrow(()=>deploymentConfig({...bound,bindings:[...bound.bindings,{type:'durable_object_namespace',name:'MUSIC_SESSION',class_name:'MusicSession',script_name:'example'}]},schedules,'example'));
 assert.throws(()=>deploymentConfig({...bound,bindings:[...bound.bindings,{type:'durable_object_namespace',name:'RACE_BROADCAST',class_name:'RaceBroadcaster',script_name:'other-worker'}]},schedules,'example'),/Unrecognized/);
});
test('the deploy copy includes every shared browser module the Worker imports',()=>{
 const root=new URL('../../../',import.meta.url),workflow=readFileSync(new URL('.github/workflows/valorant-results.yml',root),'utf8');
 const copy=/cp (.+) "\$RUNNER_TEMP\/kp-app\/js\/"/.exec(workflow)?.[1].split(/\s+/)??[];
 const copied=file=>copy.includes('js/*.js')||copy.includes('js/'+file);
 const pending=[],seen=new Set();
 for(const name of readdirSync(new URL('services/valorant-results/src/',root)).filter(n=>n.endsWith('.ts')))for(const [,file] of readFileSync(new URL('services/valorant-results/src/'+name,root),'utf8').matchAll(/from '\.\.\/\.\.\/\.\.\/js\/([\w-]+\.js)'/g))pending.push(file);
 while(pending.length){const file=pending.pop();if(seen.has(file))continue;seen.add(file);for(const [,next] of readFileSync(new URL('js/'+file,root),'utf8').matchAll(/from '\.\/([\w-]+\.js)'/g))pending.push(next);}
 assert.ok(seen.has('racing.js')&&seen.has('engine.js'));
 for(const file of seen)assert.ok(copied(file),`js/${file} is imported by the Worker but not copied for deployment`);
});
test('a lazily initialized JSON module is read once, statically; a second assignment is ambiguous',()=>{
 const lazy=`var players_default;var init_players=__esm({"players.json"(){players_default=${JSON.stringify(players)};}});var discord_config_default;var init_d=__esm({"d.json"(){discord_config_default=${JSON.stringify(discord)};}});`;
 assert.deepEqual(extractSettings(lazy),{players,discord});
 assert.throws(()=>extractSettings(lazy+'players_default=[];'),/Ambiguous/);
 assert.throws(()=>extractSettings(source+`players_default=${JSON.stringify(players)};`),/Ambiguous/);
 assert.throws(()=>extractSettings(lazy.replace(JSON.stringify(players),'loadPlayers()')),/static JSON/);
});
test('Worker sources avoid dynamic imports, which make esbuild lazily initialize the configuration',()=>{
 for(const name of readdirSync(new URL('../src/',import.meta.url)).filter(n=>n.endsWith('.ts')))assert.doesNotMatch(readFileSync(new URL('../src/'+name,import.meta.url),'utf8'),/(?<!\bas\s)\bimport\(/,name); // type-only `as import(...)` is erased
});


test('the private deploy copy contains sibling JSON dependencies of Worker sources',()=>{
 const root=new URL('../../../',import.meta.url),service=new URL('services/valorant-results/',root),workflow=readFileSync(new URL('.github/workflows/valorant-results.yml',root),'utf8');
 const copies=[...workflow.matchAll(/cp ([\w/.-]+\.json) "\$RUNNER_TEMP\/kp-app\/([^"\n]+)\/"/g)].map(m=>[m[1],m[2]+'/'+m[1].split('/').at(-1)]);
 let checked=0;
 for(const file of readdirSync(new URL('src/',service)).filter(f=>f.endsWith('.ts'))){
  const source=new URL('src/'+file,service),text=readFileSync(source,'utf8');
  for(const [,relative]of text.matchAll(/from ['"]((?:\.\.\/)+[^'"\n]+\.json)['"]/g)){
   const dependency=new URL(relative,source);if(dependency.href.startsWith(service.href))continue;
   const path=dependency.href.slice(root.href.length);assert(copies.some(([from,to])=>from===path&&to===path),path+' must exist at the same relative path in the private deploy copy');checked++;
  }
 }
 assert(checked>0,'at least the music catalogue is checked');
});

test('the runner copy holds every shared game folder that the Worker and the page modules import',()=>{
 const flow=readFileSync(new URL('../../../.github/workflows/valorant-results.yml',import.meta.url),'utf8'),need=new Set();
 for(const dir of ['../src/','../../../js/'])for(const f of readdirSync(new URL(dir,import.meta.url)))if(/\.(ts|js)$/.test(f))for(const m of readFileSync(new URL(dir+f,import.meta.url),'utf8').matchAll(/from '(?:\.\.\/)+(\w+)\/shared\//g))need.add(m[1]);
 assert.deepEqual([...need].sort(),['arena','deck']);for(const n of need)assert.ok(flow.includes(`cp ${n}/shared/*.js "$RUNNER_TEMP/kp-app/${n}/shared/"`),n);
});
