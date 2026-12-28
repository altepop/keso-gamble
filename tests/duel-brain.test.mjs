import test from 'node:test';
import assert from 'node:assert/strict';
import {duelCpuLeft,duelCpuKp,DUEL_GAME_NAMES} from '../js/duel-bonus.js';
import {duelBrainReport} from '../js/duel-phase11-12-view.js';

test('daily brain report follows seven best CPU tiers, even on double days',()=>{
 const games=Object.keys(DUEL_GAME_NAMES);
 for(let day=21000;day<21006;day++){
  const now=day*86400000;
  const best={};
  const report=(time=now)=>duelBrainReport(duelCpuLeft({day,best,extra:10},time),time);
  for(const game of games){
   assert.match(report(),/あと[1-7]種目/);
   best[game]=duelCpuKp(game,'easy',now);
  }
  assert.match(report(),/58！ 脳年齢は 60歳/);
  best.trio=duelCpuKp('trio','strong',now);
  assert.match(report(),/70！ 脳年齢は 54歳/);
  for(const game of games)best[game]=duelCpuKp(game,'normal',now);
  assert.match(report(),/107！ 脳年齢は 39歳/);
  best.poker=duelCpuKp('poker','easy',now);
  assert.match(report(),/100！ 脳年齢は 42歳/);
  assert.match(report(),/知能指数 −7/);
  best.poker=duelCpuKp('poker','normal',now);
  assert.match(report(),/107！ 脳年齢は 39歳/);
  assert.doesNotMatch(report(),/かんたん止まり/);
  for(const game of games)best[game]=duelCpuKp(game,'strong',now);
  assert.match(report(),/142！ 脳年齢は 18歳/);
  assert.match(report(now+15*3600000),/あと7種目/);
 }
});
