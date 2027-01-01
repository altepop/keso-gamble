import test from 'node:test';
import assert from 'node:assert/strict';
import {ALT,PRICE,LIMIT,buySkin,wearSkin,wearing,owns,addGems} from '../arena/shared/skins.js';
import {applyLevel,levelOf,prizeAt} from '../arena/shared/level.js';
import {REWARDS,TIERS,rewardsFor} from '../arena/shared/trophies.js';
import {CHAR_IDS,CHARS} from '../arena/shared/config.js';
import {readRoster} from '../arena/shared/roster.js';
const base=(o={})=>({...readRoster({}),...o});
test('全員に色違いが1つあり、いつもの色とは違う',()=>{assert.deepEqual(Object.keys(ALT).sort(),[...CHAR_IDS].sort());for(const id of CHAR_IDS)assert.notEqual(ALT[id].look,CHARS[id].color);});
test('買うとケソ玉が減って着る。足りない・未加入・購入済みなら同じものを返す',()=>{
 const r=base({gem:PRICE+5}),a=buySkin(r,'vdk');assert.deepEqual([a.gem,wearing(a)],[5,{vdk:'alt'}]);assert.equal(buySkin(a,'vdk'),a);const poor=base({gem:PRICE-1});assert.equal(buySkin(poor,'vdk'),poor);assert.equal(buySkin(r,'kobe'),r);assert.equal(buySkin(r,'__proto__'),r);assert.deepEqual(wearing(wearSkin(a,'vdk',null)),{});assert.equal(addGems(base({gem:-4}),3).gem,3);
});
test('限定スキンは最高記録で決まり、下がっても失わない',()=>{const r=base({book:{vdk:{ball:{n:10,best:LIMIT},vault:{n:0,best:LIMIT-1}}}});assert.deepEqual([owns(r,'vdk','silver'),owns(r,'vdk','gold')],[true,false]);r.book.vdk.vault.best=LIMIT;assert.equal(owns(r,'vdk','gold'),true);});
test('ごほうびの段はランクと同じで、またいだ段だけを返す',()=>{assert.deepEqual(Object.keys(REWARDS).map(Number),TIERS.slice(1).map(t=>t.at));assert.deepEqual(rewardsFor(49,50),[{at:50,kp:3000}]);assert.deepEqual(rewardsFor(50,119),[]);assert.equal(rewardsFor(0,1000).length,7);});
test('レベルは途切れず上がり、全員そろった後はケソ玉だけになる',()=>{let r=base(),seen=1,gem=0;for(let i=0;i<400;i++){const x=applyLevel(r,'win');assert.equal(x.change.from,seen);seen=x.change.to;gem+=x.change.prize.gem;r=x.roster;}assert.equal(r.gem,gem);assert.equal(levelOf(r.xp).n,seen);assert.deepEqual(prizeAt(20),{gem:100});const all=applyLevel({...base(),goal:null,xp:69},'lose').change.prize;assert.deepEqual([all.coin,all.pt],[0,0]);assert.equal(applyLevel(r,'quit').change,null);});
