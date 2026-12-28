import test from 'node:test';
import assert from 'node:assert/strict';
import {duelCpuLeft,duelCpuKp,DUEL_GAME_NAMES} from '../js/duel-bonus.js';
import {duelBrainReport,duelBrainVerdict} from '../js/duel-phase11-12-view.js';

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


test('verdict boundaries include 100 and 120 in the neutral band',()=>{
 assert.match(duelBrainVerdict(99),/二桁/);
 for(const iq of [100,107,120])assert.match(duelBrainVerdict(iq),/まずまず/);
 assert.match(duelBrainVerdict(121),/キレすぎ/);
});

test('both reports agree for all 3^7 CPU difficulty combinations',()=>{
 const day=21000,now=day*86400000,games=Object.keys(DUEL_GAME_NAMES);
 for(let code=0;code<3**7;code++){
  let iq=107,age=39,easy=0,strong=0;
  const best={};
  games.forEach((game,i)=>{
   const tier=Math.floor(code/3**i)%3;
   best[game]=duelCpuKp(game,['easy','normal','strong'][tier],now);
   if(tier===0)easy++;
   if(tier===2)strong++;
   iq+=[-7,0,5][tier];
   age+=[3,0,-3][tier];
  });
  const left=duelCpuLeft({day,best},now);
  for(const compact of [false,true]){
   const html=duelBrainReport(left,now,compact);
   assert.ok(html.includes('知能指数は '+iq+'！ 脳年齢は '+age+'歳！'));
   assert.ok(html.includes(duelBrainVerdict(iq,easy,strong)));
   assert.match(html,iq<100?/wwww/:iq<=120?/まずまず/:/👏|🏆|👑/);
  }
 }
});

test('mixed clears get the actual counts only below 100',()=>{
 const line=duelBrainVerdict(94,4,3);
 assert.match(line,/つよいに3種目/);
 assert.match(line,/かんたんで4種目/);
 assert.match(line,/知能指数94/);
 assert.match(duelBrainVerdict(100,1,0),/まずまず/);
 assert.match(duelBrainVerdict(120,1,4),/まずまず/);
});
