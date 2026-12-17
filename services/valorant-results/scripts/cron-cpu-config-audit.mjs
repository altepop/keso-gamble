import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';

// G-0c: GET only. Never emit raw responses, binding values, account IDs or tokens.
const worker='valorant-results';
const hash=x=>createHash('sha256').update(x).digest('hex');
const list=x=>Array.isArray(x)?x:null;
const cronList=x=>list(x)??list(x?.schedules);
const safeName=x=>typeof x==='string'&&/^[A-Z][A-Z0-9_]{0,79}$/.test(x);
export async function auditCronConfig(env=process.env,request=fetch){
 const account=env.CLOUDFLARE_ACCOUNT_ID,token=env.CLOUDFLARE_API_TOKEN;
 if(!/^[a-f0-9]{32}$/i.test(account??'')||!token)throw Error('Missing audit credentials');
 const base='https://api.cloudflare.com/client/v4/accounts/'+account;
 const status={};let requests=0;
 const get=async(label,path)=>{
  requests++;
  try{
   const res=await request(base+path,{method:'GET',headers:{Authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(15000)});
   if(!res.ok){status[label]='HTTP_'+res.status;return null;}
   const p=await res.json();
   if(p.success!==true||p.result==null){status[label]='INVALID_RESPONSE';return null;}
   status[label]='OK';
   return {result:p.result,info:p.result_info};
  }catch{status[label]='UNAVAILABLE';return null;}
 };
 const script='/workers/scripts/'+worker;
 const [settings,schedules,deployments,scripts,subscriptions,queues]=await Promise.all([
  get('settings',script+'/settings'),get('targetSchedules',script+'/schedules'),
  get('deployments',script+'/deployments'),get('scripts','/workers/scripts'),
  get('subscriptions','/subscriptions'),get('queues','/queues')
 ]);
 const s=settings?.result,bindings=list(s?.bindings),target=cronList(schedules?.result);
 const names=list(scripts?.result)?.map(x=>x.id);
 let accountCronCount=null;
 // This legacy endpoint is documented as a single-page list; reject explicit pagination/unknown IDs.
 if(names&&names.length<=100&&names.includes(worker)&&new Set(names).size===names.length&&
    names.every(x=>typeof x==='string'&&/^[a-zA-Z0-9_-]+$/.test(x))&&
    (scripts.info?.total_pages??1)===1&&(scripts.info?.total_count??names.length)===names.length){
  let total=0,valid=true;
  for(const [i,name] of names.entries()){
   const rows=name===worker?target:cronList((await get('otherSchedule_'+i,'/workers/scripts/'+encodeURIComponent(name)+'/schedules'))?.result);
   if(!rows||rows.some(x=>typeof x.cron!=='string')){valid=false;continue;}
   total+=rows.length;
  }
  if(valid)accountCronCount=total;
 }
 const ds=list(deployments?.result)??list(deployments?.result?.deployments);
 const first=ds?.[0];
 const versions=list(first?.versions)?.map(v=>({id:typeof v.version_id==='string'&&/^[a-f0-9-]{36}$/i.test(v.version_id)?v.version_id:null,percentage:typeof v.percentage==='number'?v.percentage:null}))??null;
 const d1=bindings?.filter(b=>b.type==='d1').map(b=>({binding:safeName(b.name)?b.name:null,idHash:typeof b.id==='string'?hash(b.id):null}))??null;
 const result={
  observedAt:new Date().toISOString(),worker,requests,status,
  targetCrons:target?.every(x=>typeof x.cron==='string'&&/^[0-9* ,/\-]+$/.test(x.cron))?target.map(x=>x.cron):null,
  accountCronCount,scriptCount:names?.length??null,
  compatibilityDate:typeof s?.compatibility_date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s.compatibility_date)?s.compatibility_date:null,
  compatibilityFlags:list(s?.compatibility_flags)?.filter(x=>typeof x==='string'&&/^[a-z0-9_]+$/.test(x))??null,
  observabilityEnabled:typeof s?.observability?.enabled==='boolean'?s.observability.enabled:null,
  d1,secretNames:bindings?.filter(b=>b.type==='secret_text').map(b=>safeName(b.name)?b.name:null)??null,
  durableObjectBindings:bindings?.filter(b=>b.type==='durable_object_namespace').map(b=>safeName(b.name)?b.name:null)??null,
  queueBindings:bindings?.filter(b=>b.type==='queue').map(b=>safeName(b.name)?b.name:null)??null,
  queueCount:list(queues?.result)?.length??null,
  subscriptionCount:list(subscriptions?.result)?.length??null,
  activeDeploymentCandidateVersions:versions,
  // Counts do not establish plan/entitlement; require independent account/dashboard evidence.
  planVerified:false,henrikPlanVerified:false,discordRouteVerified:false,
  effectiveWranglerVerified:false,gate:'UNPROVEN'
 };
 return result;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 auditCronConfig().then(r=>console.log(JSON.stringify(r,null,2))).catch(()=>{console.error('G-0c audit unavailable');process.exitCode=1;});
}
