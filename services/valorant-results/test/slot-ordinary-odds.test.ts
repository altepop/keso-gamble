import test from 'node:test';
import assert from 'node:assert/strict';
import {ordinaryLiveSlotRng,SLOT_ORDINARY_HIT_REDUCTION_PERCENT} from '../src/slot-ordinary-odds.ts';

function sequence(values:number[]){
 let i=0;
 return (n:number)=>{assert.ok(i<values.length,'unexpected RNG draw');const v=values[i++];assert.ok(v>=0&&v<n);return v;};
}
function drawReels(values:number[]){
 const rand=ordinaryLiveSlotRng(sequence(values));
 return [rand(21),rand(21),rand(21)];
}
const symbol=(v:number)=>v<6?0:v<11?1:v<15?2:v<18?3:v<20?4:5;
function hit(reels:number[]){
 const [a,b,c]=reels.map(symbol);
 return a===b&&b===c||[a,b,c].filter(x=>x===0).length===2||[a,b,c].filter(x=>x===5).length===2;
}
test('ordinary slot reduces only ordinary hits at exact ten-percent boundary',()=>{
 assert.equal(SLOT_ORDINARY_HIT_REDUCTION_PERCENT,10);
 for(const reels of [[0,0,0],[0,6,0],[6,6,6],[11,11,11],[15,15,15],[18,18,18]]){
  assert.deepEqual(drawReels([...reels,10]),reels);
  assert.equal(hit(drawReels([...reels,9,0])),false);
 }
 assert.deepEqual(drawReels([20,20,20]),[20,20,20]);
 const temple=ordinaryLiveSlotRng(sequence([20,0,20,999]));
 assert.deepEqual([temple(21),temple(21),temple(21)],[20,0,20]);
 assert.equal(temple(1000),999);
 assert.deepEqual(drawReels([0,6,11]),[0,6,11]);
});
test('all replacement outcomes are distinct losing reel stops and all natural winning classes retain correct frequencies',()=>{
 const observed=new Set<string>();
 for(let k=0;k<7140;k++){
  const result=drawReels([0,0,0,0,k]);
  assert.equal(hit(result),false);
  observed.add(result.join(','));
 }
 assert.equal(observed.size,7140);
 let hits=0,features=0,normalPayout=0;
 const pays=[5,10,20,40,100,300];
 for(let i=0;i<21;i++)for(let j=0;j<21;j++)for(let k=0;k<21;k++){
  const s=[i,j,k].map(symbol);
  if(s.filter(x=>x===5).length>=2){features++;continue;}
  if(!hit([i,j,k]))continue;
  hits++;
  normalPayout+=s.every(x=>x===s[0])?pays[s[0]]:1.5;
 }
 assert.equal(hits,2060);assert.equal(features,61);
 const expectedHit=(hits*.9+features)/9261;
 assert.ok(expectedHit>.206&&expectedHit<.207);
 const reduction=normalPayout*.10/9261;
 assert.ok(reduction>.085&&reduction<.086);
});

// Conservative bound: a filled temple may pay its coin sum OR the grand prize.
// Adding both overestimates the actual award, even when the coin sum exceeds 200x.
test('maximum shared jackpot and relic allowance cannot make ordinary spins positive expectation',()=>{
 const memo=new Map<string,[number,number]>();
 function remaining(n:number,r:number,t:number):[number,number]{
  if(n===0)return [0,1];if(r===0||t===0)return [0,0];
  const key=[n,r,t].join(',');const cached=memo.get(key);if(cached)return cached;
  let added=0,filled=0,choose=1;
  for(let k=0;k<=n;k++){
   const p=choose*.065**k*.935**(n-k);
   const [a,f]=remaining(n-k,k?3:r-1,t-1);added+=p*(k+a);filled+=p*f;
   choose=choose*(n-k)/(k+1);
  }
  const out:[number,number]=[added,filled];memo.set(key,out);return out;
 }
 const [added,filled]=remaining(9,3,36);
 const templeUpper=(6+added)*.928+200*filled;
 const base=(7920*.9+300)/9261;
 const jackpotUpper=1000/9261;
 const relicUpper=.01; // ceil(0.005*bet)/bet <= 1% for bet >=100
 assert.ok(base+60/9261*templeUpper+jackpotUpper+relicUpper<1);
});
