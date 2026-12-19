// Execute the existing verified fixture reconstruction in a temporary local
// script copy. Exact anchors fail closed; no deployed or seed mode is accepted.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,unlinkSync} from 'node:fs';
import {randomBytes} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
assert.equal(process.env.COACH_PROJECTION_LOCAL_ONLY,'1');
assert.ok(!process.env.COACH_DEPLOYED_REHEARSAL&&!process.env.COACH_SEED_PHASE);
assert.ok(process.env.COACH_FIXED_ORACLE_ROOT&&process.env.COACH_PROJECTION_OUTPUT);
let s=readFileSync('scripts/rehearse-position-archive.mjs','utf8');
function replace(a,b){assert.equal(s.split(a).length,2,'Fixture reconstruction anchor mismatch');s=s.replace(a,b);}
replace(" stage='workerd-cpu';"," stage='sufficient-projection-local';\n if(env.COACH_PROJECTION_LOCAL_ONLY==='1'){\n const {runSufficientProjection}=await import('./coach-sufficient-projection-local.mjs');\n await runSufficientProjection({runtime,workerName,manifest:EXPECTED_RECOVERY,oracleRoot:env.COACH_FIXED_ORACLE_ROOT,output:env.COACH_PROJECTION_OUTPUT,remoteWrites});\n }else{\n stage='workerd-cpu';");
replace("}catch(error){\n const safe="," }\n}catch(error){\n const safe=");
const tmp=resolve('scripts/.coach-projection-local-'+randomBytes(8).toString('hex')+'.mjs');
writeFileSync(tmp,s,{flag:'wx',mode:0o600});
try{await import(pathToFileURL(tmp).href);}finally{unlinkSync(tmp);}
