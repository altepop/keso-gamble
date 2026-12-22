import test from 'node:test';
import assert from 'node:assert/strict';
import {payments,resultKeys,scoreLines,scoreText} from '../js/mahjong-east/voices.js';
import {clips} from '../js/mahjong-east/voice-index.js';
const ron={winner:1,round:0,loser:0,tsumo:false,delta:[-3900,5900,0,0]};
test('Ron excludes deposits and only taunts the payer when human',()=>{
 assert.deepEqual(resultKeys(ron),['ron','pause','3900','pause','hit']);
 assert.deepEqual(resultKeys({...ron,loser:2,delta:[0,5900,-3900,0]}),['ron','pause','3900']);
 assert.deepEqual(resultKeys({...ron,winner:0,loser:1,delta:[5900,-3900,0,0]}),['ron','pause','3900']);
 assert.deepEqual(resultKeys({tenpai:[false,true,true,false]}),['draw']);
});
test('Tsumo uses actual paid amounts including counters, child first',()=>{
 const r={round:2,winner:1,tsumo:true,loser:null,delta:[-2100,9300,-4100,-2100]};
 assert.deepEqual(payments(r),['2100','pause','4100']);
 assert.deepEqual(payments({...r,round:1,delta:[-4000,13000,-4000,-4000]}),['all4000']);
 assert.deepEqual(payments({...r,round:1}),[]);
});
test('Skip ambiguous numbers, responsibility payments and invalid results',()=>{
 for(const change of [{pao:true},{delta:[-3900,4000,0,0]},{loser:3},{delta:[-2000,3900,-1900,0]},{delta:[NaN,0,0,0]}])assert.deepEqual(payments({...ron,...change}),[]);
 assert.deepEqual(resultKeys({...ron,loser:1}),[]);
});
test('Every hundred from 100 to 99900 is represented exactly',()=>{
 for(let n=100;n<100000;n+=100){
  const keys=payments({...ron,delta:[-n,n,0,0]});
  assert.ok(clips.every(bank=>keys.every(k=>bank[k])));
  assert.equal(keys.reduce((s,k)=>s+Number(k),0),n);
 }
});
test('Audio sprite covers the four seats and all nine opponent quips without overlap',()=>{
 const keys=['ron','tsumo','reach','pon','chi','kan'];
 for(let i=0;i<4;i++){
  const bank=clips[i];
  for(const k of [...keys,'3900','all'])assert.ok(bank[k],i+k);
  for(const k of ['hit','win','threat'])assert.equal(!!bank[k],i!==0);
  let end=0;
  for(const [start,len] of Object.values(bank).sort((a,b)=>a[0]-b[0])){
   assert.ok(start>=end&&len>0);
   end=start+len;
  }
 }
});
test('Every active seat can read the complete result without crossing banks',()=>{
 for(let winner=0;winner<4;winner++){
  for(let round=0;round<4;round++){
   const delta=[-2100,-2100,-2100,-2100];
   if(round!==winner)delta[round]=-4100;
   delta[winner]=round===winner?6300:8300;
   const keys=resultKeys({winner,tsumo:true,round,delta});
   assert.ok(keys.every(k=>k==='pause'||clips[winner][k]));
   assert.equal(keys.includes('all2100'),winner===round);
   assert.equal(keys.includes('win'),!!winner);
  }
 }
});
test('Two honba are announced independently from riichi deposits',()=>{
 const r={winner:0,round:0,tsumo:true,loser:null,honba:2,delta:[5600,-1200,-1200,-1200]};
 assert.equal(scoreText(r),'1000オールは、1200オール');
 assert.deepEqual(resultKeys(r),['tsumo1000to1200']);
 assert.deepEqual(payments(r),['allBase1000','pause','all1200']);
 const noCounters={...r,honba:0,delta:[5000,-1000,-1000,-1000]};
 assert.equal(scoreText(noCounters),'1000オール');
 assert.deepEqual(resultKeys(noCounters),['tsumo','pause','all1000']);
 for(const h of [-1,1.5,12,null])assert.deepEqual(payments({...r,honba:h}),[]);
});
test('Both payer pairs for child tsumo and both amounts for ron',()=>{
 const child={winner:1,round:0,tsumo:true,honba:2,delta:[-2200,6600,-1200,-1200]};
 assert.equal(scoreText(child),'1000・2000は、1200・2200');
 assert.deepEqual(payments(child),['1000','pause','base2000','pause','1200','pause','2200']);
 assert.deepEqual(resultKeys(child),['child2','pause','win']);
 const hit={...ron,honba:2,delta:[-4500,6500,0,0]};
 assert.equal(scoreText(hit),'3900は、4500');
 assert.deepEqual(resultKeys(hit),['ron2','pause','hit']);
 assert.deepEqual(payments({...hit,honba:1,delta:[-8300,8300,0,0]}),['base8000','pause','8300']);
});
test('All four winners, all dealers and counters 0-10 have complete announcements',()=>{
 for(let w=0;w<4;w++)for(let round=0;round<4;round++)for(let h=0;h<=10;h++){
  const dealer=w===round,delta=Array(4).fill(-1000-100*h);
  if(!dealer)delta[round]-=1000;
  delta[w]=(dealer?3000:4000)+300*h+2000;
  const r={winner:w,round,honba:h,delta,tsumo:true};
  assert.deepEqual(scoreLines(r)[0],dealer?[1000]:[1000,2000]);
  const loser=(w+1)%4,deb=Array(4).fill(0);
  deb[loser]=-3900-h*300;deb[w]=1000-deb[loser];
  const hit={...r,tsumo:false,loser,delta:deb};
  assert.deepEqual(scoreLines(hit)[0],[3900]);
  for(const example of [r,hit]){
   assert.equal(scoreLines(example).length,h?2:1);
   assert.ok(resultKeys(example).every(k=>k==='pause'||clips[w][k]));
  }
 }
});
