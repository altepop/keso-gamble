// Pure acceptance evidence checks. No Cloudflare or filesystem operations.
export function checkBackgroundEvidence(attempts,invocations){
 const expected=new Map(),actual=new Map(),duplicateAttempts=[],duplicateTelemetry=[],unexpectedTelemetry=[];
 for(const a of attempts){
  if(expected.has(a.id))duplicateAttempts.push(a.id);
  expected.set(a.id,a);
 }
 for(const v of invocations){
  if(!expected.has(v.id)){unexpectedTelemetry.push(v.id);continue;}
  if(actual.has(v.id)){duplicateTelemetry.push(v.id);continue;}
  actual.set(v.id,v);
 }
 const missing=[],invalid=[],backgroundCpuExceeded=[],backgroundBadOutcome=[],backgroundHttpFailed=[];
 for(const [id,a] of expected){
  const v=actual.get(id);
  if(a.role==='load'&&(!(a.status>=200&&a.status<300)||a.error))backgroundHttpFailed.push(id);
  if(!v){missing.push(id);continue;}
  if(v.role!==a.role||!Number.isFinite(v.cpuMs)||v.cpuMs<0||typeof v.outcome!=='string'||!v.outcome||!Array.isArray(v.d1)||v.d1.some(q=>q.rowsWritten!==0)){
   invalid.push(id);continue;
  }
  if(a.role==='load'){
   if(v.cpuMs>10||v.outcome==='exceededCpu')backgroundCpuExceeded.push(id);
   if(v.outcome!=='ok')backgroundBadOutcome.push(id);
  }
 }
 const ok=[missing,invalid,duplicateAttempts,duplicateTelemetry,unexpectedTelemetry,backgroundCpuExceeded,backgroundBadOutcome,backgroundHttpFailed].every(x=>x.length===0);
 return {ok,attemptCount:attempts.length,matched:actual.size,missing,invalid,duplicateAttempts,duplicateTelemetry,unexpectedTelemetry,backgroundCpuExceeded,backgroundBadOutcome,backgroundHttpFailed};
}
