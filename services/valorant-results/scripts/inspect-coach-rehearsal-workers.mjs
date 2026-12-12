import assert from 'node:assert/strict';

const account=process.env.CLOUDFLARE_ACCOUNT_ID;
const token=process.env.CLOUDFLARE_API_TOKEN;
assert.match(account??'',/^[a-f0-9]{32}$/i);
assert.ok(token);
const base='https://api.cloudflare.com/client/v4/accounts/'+account;

async function get(path){
 const response=await fetch(base+path,{
  method:'GET',headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(25000),redirect:'error'
 });
 if(!response.ok)return {status:response.status,result:null,pages:null};
 const data=await response.json();
 return {status:response.status,result:data.success?data.result:null,pages:data.result_info?.total_pages??null};
}

const workers=await get('/workers/scripts');
const production=await get('/workers/scripts/valorant-results/settings');
const protectedBindings=new Set(production.result?.bindings?.filter(b=>b.type==='d1').map(b=>b.id));
const ids=(Array.isArray(workers.result)?workers.result:[])
 .map(w=>w.id).filter(id=>typeof id==='string'&&/^[a-z0-9-]+$/.test(id)&&id!=='valorant-results');
const inspections=await Promise.all(ids.map(async id=>{
 const settings=await get('/workers/scripts/'+id+'/settings');
 const bindings=settings.result?.bindings?.filter(b=>b.type==='d1')??[];
 const bindingAttestation=production.result&&bindings.length>0
  ?!bindings.some(b=>protectedBindings.has(b.id)):null;
 const names=new Set(bindings.map(b=>b.name));
 const candidate=(id.includes('coach')&&/(test|bench|rehears|stag|preview|dev)/.test(id))||
  (names.has('PRIMARY')&&names.has('ARCHIVE'))||
  (bindingAttestation===true&&names.has('DB')&&names.has('COACH_POSITION_ARCHIVE'));
 return {id,candidate,settingsStatus:settings.status,d1Count:bindings.length,noKnownProductionBindings:bindingAttestation,
  observability:Boolean(settings.result?.observability?.enabled)};
}));
console.log('COACH_DEPLOYED_INVENTORY '+JSON.stringify({listStatus:workers.status,listVisible:Array.isArray(workers.result),
 knownWorkerCount:Array.isArray(workers.result)?workers.result.length:null,listPages:workers.pages,
 productionSettingsStatus:production.status,otherSettingsChecked:inspections.length,
 otherSettingsStatuses:inspections.map(x=>x.settingsStatus),candidates:inspections.filter(x=>x.candidate),mutations:0}));
