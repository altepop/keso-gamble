import test from 'node:test';import assert from 'node:assert/strict';import {createHash} from 'node:crypto';
import {validateFailedRepRecovery,attestFailedRepInventory,RECOVERY_WORKERS,RECOVERY_DATABASES} from '../scripts/coach-failed-rep-recovery.mjs';
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const uuid=n=>'00000000-0000-0000-0000-'+String(n).padStart(12,'0');
function fixture(){
 const ids={PRIMARY:uuid(1),ARCHIVE:uuid(2)},settings={live:{bindings:[{type:'d1',name:'DB',id:uuid(3)}]}};
 for(const [role,name] of Object.entries(RECOVERY_WORKERS))settings[name]={bindings:[...Object.entries(ids).map(([name,id])=>({type:'d1',name,id})),{type:'secret_text',name:'BENCH_GATE'},{type:'plain_text',name:'BENCH_ROLE',text:role}]};
 const seed={status:'seed-verified',completed:[],account:'fixture',manifest:'m',fixtureDigest:'d',seedFinalDigest:'f'.repeat(64),ids,protectedIds:[uuid(3)],originalSettings:{live:{hash:hash(settings.live)}},gate:'g',seedCheckpoint:{next:447,pending:null},seedBudget:{pendingReserved:0},smoke:{status:'smoke-complete'}};
 const failed={...structuredClone(seed),status:'ready',completed:[1],lastVerdict:'not-proven',bridge:{updated:['light','load'],moduleHash:'a'.repeat(64),settings:Object.fromEntries(Object.values(RECOVERY_WORKERS).map(n=>[n,hash(settings[n])]))}};
 const dbs=[{name:'live',uuid:uuid(3)},...Object.entries(RECOVERY_DATABASES).map(([k,name])=>({name,uuid:ids[k]}))];
 return {seed,failed,dbs,settings};
}
test('recovery requires exact failed bridge and seed identity; no new resources',()=>{
 const {seed,failed,dbs,settings}=fixture();assert.equal(attestFailedRepInventory(seed,failed,dbs,settings).distinct,true);
 for(const bad of [{...failed,lastVerdict:'candidate-pass'},{...failed,completed:[1,2]},{...failed,seedFinalDigest:'b'.repeat(64)},{...failed,seedBudget:{pendingReserved:1}}])assert.throws(()=>validateFailedRepRecovery(seed,bad));
 assert.throws(()=>attestFailedRepInventory(seed,failed,dbs,{...settings,live:{bindings:[]}}));
 const altered=structuredClone(settings);altered[RECOVERY_WORKERS.load].bindings[0].id=uuid(3);
 assert.throws(()=>attestFailedRepInventory(seed,failed,dbs,altered));
});
