import test from 'node:test';
import assert from 'node:assert/strict';
import {payments,resultKeys} from '../js/mahjong-east/voices.js';
import {clips} from '../js/mahjong-east/voice-index.js';
const ron={winner:1,round:0,loser:0,tsumo:false,delta:[-3900,5900,0,0]};
test('Ron excludes deposits and only taunts the payer when human',()=>{
 assert.deepEqual(resultKeys(ron),['1ron','pause','3900','pause','1hit']);
 assert.deepEqual(resultKeys({...ron,loser:2,delta:[0,5900,-3900,0]}),['1ron','pause','3900']);
 assert.deepEqual(resultKeys({...ron,winner:0,loser:1,delta:[5900,-3900,0,0]}),['0ron','pause','3900']);
 assert.deepEqual(resultKeys({tenpai:[false,true,true,false]}),['draw']);
});
test('Tsumo uses actual paid amounts including counters, child first',()=>{
 const r={round:2,winner:1,tsumo:true,loser:null,delta:[-2100,9300,-4100,-2100]};
 assert.deepEqual(payments(r),['2000','100','pause','4000','100']);
 assert.deepEqual(payments({...r,round:1,delta:[-4000,13000,-4000,-4000]}),['4000','all']);
 assert.deepEqual(payments({...r,round:1}),[]);
});
test('Skip ambiguous numbers, responsibility payments and invalid results',()=>{
 for(const change of [{pao:true},{delta:[-3900,4000,0,0]},{loser:3},{delta:[-2000,3900,-1900,0]},{delta:[NaN,0,0,0]}])assert.deepEqual(payments({...ron,...change}),[]);
 assert.deepEqual(resultKeys({...ron,loser:1}),[]);
});
test('Every hundred from 100 to 99900 is represented exactly',()=>{
 for(let n=100;n<100000;n+=100){
  const keys=payments({...ron,delta:[-n,n,0,0]});
  assert.ok(keys.every(k=>clips[k]));
  assert.equal(keys.reduce((s,k)=>s+Number(k),0),n);
 }
});
test('Audio sprite covers the four seats and all nine opponent quips without overlap',()=>{
 const keys=['ron','tsumo','reach','pon','chi','kan'];
 for(let i=0;i<4;i++){
  for(const k of keys)assert.ok(clips[i+k],i+k);
  for(const k of ['hit','win','threat'])assert.equal(!!clips[i+k],i!==0);
 }
 let end=0;
 for(const [start,len] of Object.values(clips).sort((a,b)=>a[0]-b[0])){
  assert.ok(start>=end&&len>0);
  end=start+len;
 }
});
