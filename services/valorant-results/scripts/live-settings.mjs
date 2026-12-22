import { parse } from 'acorn';
import { writeFileSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

// Read static JSON literals with the parser. Never evaluate downloaded Worker code.
function literal(node) {
  if (!node) throw Error('Deployed configuration is not static JSON');
  if (node.type==='Literal' && (node.value===null || ['string','number','boolean'].includes(typeof node.value))) return node.value;
  if (node.type==='ArrayExpression') return node.elements.map(literal);
  if (node.type==='ObjectExpression') return Object.fromEntries(node.properties.map(property=>{
    if (property.type!=='Property' || property.kind!=='init' || property.computed || property.method || !['Identifier','Literal'].includes(property.key.type)) throw Error('Unsupported deployed configuration literal');
    return [property.key.type==='Identifier'?property.key.name:property.key.value,literal(property.value)];
  }));
  throw Error('Deployed configuration is not static JSON');
}
const settingNames=['players_default','discord_config_default'];
// esbuild may emit a JSON module as `var x;` plus one `x = {...}` inside a lazy initializer.
function assignments(node,out=[]) {
  if (!node || typeof node.type!=='string') return out;
  if (node.type==='AssignmentExpression' && node.operator==='=' && node.left.type==='Identifier' && settingNames.includes(node.left.name)) out.push(node);
  for (const value of Object.values(node)) {
    if (Array.isArray(value)) for (const child of value) assignments(child,out);
    else if (value && typeof value.type==='string') assignments(value,out);
  }
  return out;
}
export function extractSettings(source) {
  const ast=parse(source,{ecmaVersion:'latest',sourceType:'module'});
  const found=new Map(),declared=new Set();
  for (const statement of ast.body) {
    if (statement.type!=='VariableDeclaration') continue;
    for (const declaration of statement.declarations) {
      if (declaration.id.type!=='Identifier' || !settingNames.includes(declaration.id.name)) continue;
      if (declared.has(declaration.id.name)) throw Error('Ambiguous deployed configuration');
      declared.add(declaration.id.name);
      if (declaration.init) found.set(declaration.id.name,literal(declaration.init));
    }
  }
  // A name is either initialized where it is declared or assigned exactly once; anything else is ambiguous.
  for (const node of assignments(ast)) {
    if (!declared.has(node.left.name) || found.has(node.left.name)) throw Error('Ambiguous deployed configuration');
    found.set(node.left.name,literal(node.right));
  }
  const players=found.get('players_default'), discord=found.get('discord_config_default');
  if (!Array.isArray(players) || !players.length || players.length>5 || players.some(p=>!p || typeof p.riotId!=='string' || !p.riotId.includes('#') || p.riotId.length>160 || (p.name!==undefined && typeof p.name!=='string'))) throw Error('Cannot safely recover the monitored players');
  if (!discord || discord.sampleOnly || !/^\d{15,22}$/.test(discord.applicationId) || !/^\d{15,22}$/.test(discord.guildId) || !/^[0-9a-f]{64}$/i.test(discord.publicKey)) throw Error('Cannot safely recover Discord configuration');
  return {players,discord};
}
export function deploymentConfig(settings,schedules,worker) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(settings.compatibility_date)) throw Error('Missing live compatibility date');
  const databases=[],vars={};
  const bindings=settings.bindings;
  if (!Array.isArray(bindings)) throw Error('Missing live bindings');
  const kishin=worker==='valorant-results';
  const origin='https://keso-ai-miai.onrender.com';
  for (const binding of bindings) {
    if(kishin){
      if(binding.name==='MAHJONG_C3_SERVICE_TOKEN'&&binding.type==='secret_text')continue;
      if(binding.name==='MAHJONG_C3_ORIGIN'&&binding.type==='plain_text'&&binding.text===origin)continue;
      if(binding.name==='MAHJONG_EAST_MATCH'&&binding.type==='durable_object_namespace'&&binding.class_name==='MahjongEastMatch'&&(!binding.script_name||binding.script_name===worker))continue;
      if(binding.name==='KP_MAHJONG_EAST_MODE'&&binding.type==='plain_text'&&['durable-live','durable-drain'].includes(binding.text)){vars[binding.name]=binding.text;continue;}
      if(binding.name==='EAST_C3_TEST_ONLY')throw Error('Test inference prohibited');
    }
    if (binding.name==='KP_MAHJONG_EAST_MODE' && (binding.type!=='plain_text' || !['','off'].includes(binding.text))) throw Error('Mahjong east must remain OFF for production deployment');
    if (['MAHJONG_EAST_C3','MAHJONG_EAST_MATCH','MAHJONG_C3_ORIGIN','MAHJONG_C3_SERVICE_TOKEN'].includes(binding.name)) throw Error('Mahjong inference binding requires isolated provisioning');
    if (binding.name==='KP_PACHINKO_MODE'
      && (binding.type!=='plain_text' || !['', 'off'].includes(binding.text))) {
      throw Error('Pachinko must remain OFF for the production deployment');
    }
    if(binding.type==='durable_object_namespace'&&binding.name==='VOICE_GATEWAY'&&binding.class_name==='VoiceGateway'&&(!binding.script_name||binding.script_name===worker))continue;
    if(binding.type==='durable_object_namespace'&&binding.name==='RACE_BROADCAST'&&binding.class_name==='RaceBroadcaster'&&(!binding.script_name||binding.script_name===worker))continue;
    if(binding.type==='durable_object_namespace'&&binding.name==='MUSIC_SESSION'&&binding.class_name==='MusicSession'&&(!binding.script_name||binding.script_name===worker))continue;
    if (binding.type==='secret_text') continue; // Wrangler preserves existing secrets; never read or rewrite them.
    if (binding.type==='plain_text' && typeof binding.text==='string') { vars[binding.name]=binding.text;continue; }
    if (binding.type==='d1' && binding.name==='DB' && /^[0-9a-f-]{36}$/i.test(binding.id)) {
      databases.push({binding:binding.name,database_name:binding.name,database_id:binding.id,migrations_dir:'migrations'});continue;
    }
    throw Error('Unrecognized live binding; refusing to drop or change resources');
  }
  if (databases.length!==1) throw Error('Expected one existing DB binding');
  for (const name of ['HENRIK_API_KEY','DISCORD_WEBHOOK_URL']) if (!bindings.some(b=>b.name===name && b.type==='secret_text')) throw Error('Existing Bot secret binding is missing');
  if (!Array.isArray(schedules) || schedules.some(s=>typeof s.cron!=='string')) throw Error('Cannot recover live schedule');
  if (schedules.length!==1 || schedules[0].cron!=='* * * * *') throw Error('Live schedule differs from the handoff; refusing to overwrite it');
  if(kishin){
    vars.MAHJONG_C3_ORIGIN=origin;
    vars.KP_MAHJONG_EAST_MODE??='durable-live'; // API also requires the separately provisioned Worker secret.
  }
  return {name:worker,main:'src/index.ts',compatibility_date:settings.compatibility_date,
    compatibility_flags:settings.compatibility_flags??[],keep_vars:true,vars,
    durable_objects:{bindings:[{name:'VOICE_GATEWAY',class_name:'VoiceGateway'},{name:'RACE_BROADCAST',class_name:'RaceBroadcaster'},{name:'MUSIC_SESSION',class_name:'MusicSession'},...(kishin?[{name:'MAHJONG_EAST_MATCH',class_name:'MahjongEastMatch'}]:[])]},migrations:[{tag:'voice-v1',new_sqlite_classes:['VoiceGateway']},{tag:'race-broadcast-v1',new_sqlite_classes:['RaceBroadcaster']},{tag:'music-session-v1',new_sqlite_classes:['MusicSession']},...(kishin?[{tag:'kishin-v1',new_sqlite_classes:['MahjongEastMatch']}]:[])],
    d1_databases:databases,triggers:{crons:schedules.map(s=>s.cron)},
    ...(settings.observability?{observability:settings.observability}:{})};
}
export async function prepareLiveSettings(directory,env=process.env,request=fetch) {
  const {CLOUDFLARE_API_TOKEN:token,CLOUDFLARE_ACCOUNT_ID:account,VALORANT_RESULTS_WORKER:worker}=env;
  if (!token || !/^[0-9a-f]{32}$/i.test(account??'') || !/^[a-z0-9-]+$/.test(worker??'')) throw Error('Missing or invalid deployment Secrets/account/Worker name');
  const policy=JSON.parse(readFileSync(resolve(directory,'rewards-config.json'),'utf8'));
  const entry=readFileSync(resolve(directory,'src/index.ts'),'utf8');
  if (policy.enabled!==false || policy.startsAt!==null || Object.values(policy.modes).some(mode=>mode.participation!==null || mode.winBonus!==null) || /(?:from|import).*['"][^'"]*(?:wallet|reward-accounts|reward-contract)/.test(entry)) throw Error('Automatic configuration recovery is limited to the current monitor-only deployment; explicit private reward mapping is required for wallet integration');
  const kpConnected=/from ['"]\.\/kp(?:-api)?\.ts['"]/.test(entry);
  const sealed=kpConnected?JSON.parse(readFileSync(resolve(directory,'kp-bootstrap.encrypted.json'),'utf8')):null;
  if(kpConnected&&(!sealed||sealed.version!==1||!sealed.ciphertext||!sealed.wrappedKey||!/^[a-f0-9]{64}$/.test(sealed.keyFingerprint)))throw Error('Encrypted private KP bootstrap is required before wallet deployment');
  if(kpConnected){
    const extra=JSON.parse(readFileSync(resolve(directory,'kp-extra-accounts.encrypted.json'),'utf8'));
    if(extra.version!==1||extra.keyFingerprint!==sealed.keyFingerprint||!extra.wrappedKey||!extra.ciphertext||!extra.iv)
      throw Error('Additional account envelope does not match the existing KP key');
  }
  const base=`https://api.cloudflare.com/client/v4/accounts/${account}/workers/scripts/${worker}`;
  async function get(path,json=true) {
    const response=await request(base+path,{headers:{Authorization:`Bearer ${token}`},signal:AbortSignal.timeout(30000)});
    if (!response.ok) throw Error(`Cloudflare read failed (${response.status}) at ${path}; check token permissions and target account`);
    if (!json) return response;
    const body=await response.json();if(!body.success || !body.result) throw Error('Cloudflare did not return usable live settings');return body.result;
  }
  const settings=await get('/settings');
  if(kpConnected){
    const pub=settings.bindings.find(b=>b.type==='plain_text'&&b.name==='KP_BOOTSTRAP_PUBLIC_KEY')?.text;
    if(!pub||!settings.bindings.some(b=>b.type==='secret_text'&&b.name==='KP_BOOTSTRAP_PRIVATE_KEY'))throw Error('KP bootstrap key is not provisioned');
    const {createHash,createPublicKey}=await import('node:crypto');
    if(createHash('sha256').update(createPublicKey(pub).export({type:'spki',format:'der'})).digest('hex')!==sealed.keyFingerprint)throw Error('KP encrypted mapping uses another key');
  }
  const scheduleResult=await get('/schedules');
  const content=await get('/content/v2',false);
  let sources=[];
  if (content.headers.get('content-type')?.includes('multipart/form-data')) {
    const form=await content.formData();
    for (const [name,value] of form) if (/\.(m?js)$/.test(name)) sources.push(typeof value==='string'?value:await value.text());
  } else if (/javascript/.test(content.headers.get('content-type')??'')) sources=[await content.text()];
  if (sources.length!==1) throw Error('Expected one deployed JavaScript module; refusing to guess configuration');
  const {players,discord}=extractSettings(sources[0]);
  // Keep the deployed roster unchanged, except for the explicitly approved
  // standard notification/KP account. The silent Kobe subaccount is not added.
  const kobayashi={riotId:'mecael#2489',name:'小林'};
  const mergedPlayers=players.some(p=>p.riotId.toLowerCase()===kobayashi.riotId.toLowerCase())
    ? players : [...players,kobayashi];
  if(mergedPlayers.length>5)throw Error('Monitored player limit reached; refuse to evict existing players');
  const wrangler=deploymentConfig(settings,Array.isArray(scheduleResult)?scheduleResult:scheduleResult.schedules,worker);
  // Only these two JSON imports are used by the active monitor/Interactions entry.
  // The unpublished account mapping is not inferred, synced or uploaded to D1.
  for (const [file,value] of Object.entries({'players.json':mergedPlayers,'discord-config.json':discord,'wrangler.jsonc':wrangler,'reward-accounts.json':{guildId:discord.guildId,accounts:[]}}))
    writeFileSync(resolve(directory,file),JSON.stringify(value,null,2)+'\n',{mode:0o600});
  console.log('Recovered live monitor/Discord/DB/cron configuration. No private values logged.');
}
if (process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href) {
  prepareLiveSettings(process.cwd()).catch(error=>{console.error(error.message);process.exitCode=1;});
}
