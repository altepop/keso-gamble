import test from 'node:test';
import assert from 'node:assert/strict';
import {auditCronConfig} from '../scripts/cron-cpu-config-audit.mjs';
const env={CLOUDFLARE_ACCOUNT_ID:'a'.repeat(32),CLOUDFLARE_API_TOKEN:'fixture-secret-token'};
function mock({denyOther=false,truncated=false}={}){
 const calls=[];
 const request=async(url,options)=>{
  assert.equal(options.method,'GET');assert.equal(options.redirect,'error');
  assert.equal(new URL(url).hostname,'api.cloudflare.com');calls.push(url);
  const p=new URL(url).pathname;
  let result,info;
  if(p.endsWith('/settings'))result={compatibility_date:'2026-01-01',compatibility_flags:['nodejs_compat'],observability:{enabled:true},bindings:[{type:'d1',name:'DB',id:'fixture-private-db'},{type:'secret_text',name:'HENRIK_API_KEY',text:'fixture-secret-value'},{type:'plain_text',name:'PRIVATE',text:'fixture-private-value'}]};
  else if(p.endsWith('/valorant-results/schedules'))result={schedules:[{cron:'* * * * *'}]};
  else if(p.endsWith('/other-worker/schedules')){
   if(denyOther)return new Response('',{status:403});
   result={schedules:[{cron:'0 * * * *'}]};
  }else if(p.endsWith('/deployments'))result={deployments:[{versions:[{version_id:'11111111-1111-1111-1111-111111111111',percentage:100}]}]};
  else if(p.endsWith('/workers/scripts')){result=[{id:'valorant-results'},{id:'other-worker'}];if(truncated)info={total_pages:2};}
  else if(p.endsWith('/subscriptions')||p.endsWith('/queues'))result=[];
  else throw Error('unexpected URL');
  return Response.json({success:true,result,result_info:info});
 };
 return {calls,request};
}
test('GET-only inventory, redaction and explicit unresolved entitlement',async()=>{
 const f=mock(),r=await auditCronConfig(env,f.request),serialized=JSON.stringify(r);
 assert.equal(r.accountCronCount,2);assert.equal(r.requests,7);assert.equal(f.calls.length,7);
 assert.deepEqual(r.targetCrons,['* * * * *']);assert.deepEqual(r.secretNames,['HENRIK_API_KEY']);
 assert.equal(r.gate,'UNPROVEN');assert.equal(r.planVerified,false);
 for(const value of ['fixture-private-db','fixture-secret-value','fixture-private-value','fixture-secret-token','other-worker',env.CLOUDFLARE_ACCOUNT_ID])assert.ok(!serialized.includes(value));
});
test('denied schedule or truncated account inventory cannot prove cron count',async()=>{
 for(const opt of [{denyOther:true},{truncated:true}]){
  const f=mock(opt),r=await auditCronConfig(env,f.request);
  assert.equal(r.accountCronCount,null);assert.equal(r.gate,'UNPROVEN');
 }
});
test('missing credentials stop before network',async()=>{
 await assert.rejects(auditCronConfig({},()=>{assert.fail('network');}),/Missing audit credentials/);
});
