import {createHash} from 'node:crypto';
const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const same=(a,b)=>digest(a)===digest(b);
const ok=(condition,message)=>{if(!condition)throw Error(message);};
export const RECOVERY_WORKERS={light:'keso-coach-rehearsal-light-950',load:'keso-coach-rehearsal-load-950'};
export const RECOVERY_DATABASES={PRIMARY:'keso-coach-rehearsal-primary-950',ARCHIVE:'keso-coach-rehearsal-archive-950'};
export function validateFailedRepRecovery(seed,failed){
 ok(seed?.status==='seed-verified'&&Array.isArray(seed.completed)&&seed.completed.length===0,'Seed not verified');
 ok(failed?.status==='ready'&&same(failed.completed,[1])&&failed.lastVerdict==='not-proven','Not the failed rep1 state');
 for(const key of ['account','manifest','fixtureDigest','seedFinalDigest','ids','protectedIds','originalSettings','gate','seedCheckpoint','seedBudget','smoke'])ok(same(seed[key],failed[key]),'Recovery immutable field mismatch: '+key);
 ok(/^[a-f0-9]{64}$/.test(seed.seedFinalDigest??'')&&seed.seedCheckpoint?.next===447&&seed.seedCheckpoint.pending===null&&seed.seedBudget?.pendingReserved===0,'Unverified or pending seed');
 ok(seed.smoke?.status==='smoke-complete'&&same(failed.bridge?.updated,['light','load'])&&/^[a-f0-9]{64}$/.test(failed.bridge?.moduleHash??''),'Incomplete bridge state');
 const ids=Object.values(seed.ids??{});ok(ids.length===2&&new Set(ids).size===2&&ids.every(x=>/^[a-f0-9-]{36}$/.test(x)&&!seed.protectedIds.includes(x)),'Dedicated ID mismatch');
 ok(Object.keys(failed.bridge.settings??{}).length===2&&Object.values(RECOVERY_WORKERS).every(n=>/^[a-f0-9]{64}$/.test(failed.bridge.settings[n]??'')),'Bridge hashes missing');
 return {seedFinalDigest:seed.seedFinalDigest,moduleHash:failed.bridge.moduleHash};
}
export function attestFailedRepInventory(seed,failed,dbs,settings){
 const proof=validateFailedRepRecovery(seed,failed);
 const names=new Map(dbs.map(x=>[x.name,x.uuid])),ids=new Set(dbs.map(x=>x.uuid));
 ok(names.size===dbs.length&&ids.size===dbs.length,'Duplicate database inventory');
 ok(Object.entries(RECOVERY_DATABASES).every(([role,n])=>names.get(n)===seed.ids[role])&&seed.protectedIds.every(id=>ids.has(id)),'Database identity changed');
 const expected=[...Object.keys(seed.originalSettings),...Object.values(RECOVERY_WORKERS)];
 ok(Object.keys(settings).length===expected.length&&expected.every(n=>Object.hasOwn(settings,n)),'Worker inventory changed');
 for(const n of Object.keys(seed.originalSettings)){
  const x=settings[n];ok(digest(x)===seed.originalSettings[n].hash&&Array.isArray(x.bindings)&&!x.bindings.some(b=>b.type==='d1'&&Object.values(seed.ids).includes(b.id)),'Original Worker mismatch');
 }
 for(const [role,n] of Object.entries(RECOVERY_WORKERS)){
  const x=settings[n];
  ok(digest(x)===failed.bridge.settings[n]&&Array.isArray(x.bindings)&&x.bindings.length===4&&Object.entries(seed.ids).every(([name,id])=>x.bindings.some(b=>b.type==='d1'&&b.name===name&&b.id===id))&&x.bindings.some(b=>b.name==='BENCH_GATE'&&b.type==='secret_text')&&x.bindings.some(b=>b.name==='BENCH_ROLE'&&b.type==='plain_text'&&b.text===role),'Dedicated bridge Worker mismatch');
 }
 return {...proof,originalWorkers:Object.keys(seed.originalSettings).length,dedicatedWorkers:2,protectedIds:seed.protectedIds.length,distinct:true};
}
