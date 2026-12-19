import test from 'node:test';
import assert from 'node:assert/strict';
import {checkBackgroundEvidence} from '../scripts/coach-background-evidence.mjs';
const a=[{id:'a',role:'light',status:200},{id:'b',role:'load',status:200}];
const t=[{id:'a',role:'light',cpuMs:2,outcome:'ok',d1:[]},{id:'b',role:'load',cpuMs:10,outcome:'ok',d1:[{rowsWritten:0}]}];
test('background CPU threshold, outcome and HTTP are independent hard gates',()=>{
 assert.equal(checkBackgroundEvidence(a,t).ok,true);
 for(const changes of [{cpuMs:10.01},{outcome:'exceededCpu'},{outcome:'exception'},{d1:[{rowsWritten:1}]}])assert.equal(checkBackgroundEvidence(a,[t[0],{...t[1],...changes}]).ok,false);
 assert.equal(checkBackgroundEvidence([a[0],{...a[1],status:500}],t).ok,false);
});
test('missing, duplicated, mismatched and malformed evidence cannot pass',()=>{
 for(const telemetry of [[t[0]],[...t,t[1]],[t[0],{...t[1],role:'light'}],[t[0],{...t[1],cpuMs:NaN}],[...t,{...t[1],id:'unknown'}]])assert.equal(checkBackgroundEvidence(a,telemetry).ok,false);
 assert.equal(checkBackgroundEvidence([...a,a[0]],t).ok,false);
});
