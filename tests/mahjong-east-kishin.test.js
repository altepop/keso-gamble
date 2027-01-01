import test from 'node:test';
import assert from 'node:assert/strict';
import {secureEastGame,wallCode} from '../js/mahjong-east/table-events.js';
import {createEastSession,baselineEastCpu} from '../services/valorant-results/src/mahjong-east-session.js';
import {deal} from '../js/mahjong-east/vendor/src/modeb/wall.js';
import {shanten} from '../js/mahjong-east/vendor/src/modeb/shanten.js';
import {kindOf,toCounts} from '../js/mahjong-east/vendor/src/modeb/tiles.js';

test('Kishin improves every CPU mean while preserving human deal and entire draw order',async()=>{
 const n=Number(process.env.DEAL_SAMPLE||1024),sum=[0,0,0,0],before=[0,0,0,0];
 for(let i=0;i<n;i+=64){
  const secret=(i+7777).toString(16).padStart(64,'0');
  const a=await secureEastGame(secret),b=await secureEastGame(secret,true);
  for(let j=0;j<64&&i+j<n;j++){
   const dealer=j%4;a.round=b.round=dealer;
   const x=deal(a.wallForRound(j),dealer),y=deal(b.wallForRound(j),dealer);
   const raw=a.wallOrder(j),final=b.wallOrder(j);
   assert.deepEqual(x.hands[0],y.hands[0]);
   assert.deepEqual(raw.slice(52),final.slice(52));
   assert.equal(new Set(final).size,136);
   for(let s=1;s<4;s++){
    const count=h=>shanten(toCounts(h.hands[s].map(kindOf)));
    const old=count(x),now=count(y);before[s]+=old;sum[s]+=old-now;
    assert.ok(now<=old&&(old===0||now>0));
   }
  }
 }
 for(let s=1;s<4;s++){
  console.log(s,n,before[s]/n,(before[s]-sum[s])/n,sum[s]/n);
  assert.ok(sum[s]/n>=.5);
 }
});
test('a new match deals to all four alike, and one begun with the adjustment keeps its own deal',async()=>{
 const seed=(7777).toString(16).padStart(64,'0'),start=(checkpoint=null)=>createEastSession({seed,entry:10000,checkpoint,chooseCpu:baselineEastCpu()});
 const hands=async boost=>{const g=await secureEastGame(seed,boost);return deal(g.wallForRound(0),0).hands.map(h=>h.slice().sort((a,b)=>a-b));};
 const plain=await hands(false),raised=await hands(true);assert.notDeepEqual(plain,raised);
 const s=await start(),now=s.exportCheckpoint();assert.equal(now.dealVersion,0);
 // The hash of the wall tells which deal is on the table.
 const code=x=>x.snapshot().proof.code,fair=await secureEastGame(seed),old=await secureEastGame(seed,true);fair.wallForRound(0);old.wallForRound(0);
 assert.equal(code(s),await wallCode(fair.wallOrder(0)));
 const before=await start({...now,dealVersion:1,seq:0,journal:[],last:null});
 assert.equal(code(before),await wallCode(old.wallOrder(0)));assert.equal(before.exportCheckpoint().dealVersion,1);
});
