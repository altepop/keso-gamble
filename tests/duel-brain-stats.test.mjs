import test from 'node:test';
import assert from 'node:assert/strict';
import {duelBrainStats,duelCpuKp,DUEL_GAME_NAMES} from '../js/duel-bonus.js';
test('daily ties, partial clears, weekly averages and same-tier retries',()=>{
 const day=20000,rows=[];
 function add(user,d,tier){
  for(const game of Object.keys(DUEL_GAME_NAMES))rows.push({user,day:d,game,best:duelCpuKp(game,tier,d*86400000)});
 }
 add('a',day,'normal');add('b',day,'normal');add('c',day,'easy');add('a',day-1,'strong');
 rows.push({...rows[0],user:'d'},{...rows[0],day:day-2});
 const stats=duelBrainStats(day,'a',rows,['loss','win','win'].map((outcome,i)=>({outcome,game:'poker',difficulty:i===1?'easy':'strong',occurred_at:day*86400000+i})));
 assert.deepEqual(stats.ranking.map(r=>r.rank),[1,1,3]);
 assert.equal(stats.days,2);assert.equal(stats.iq,124.5);
 assert.deepEqual(stats.scores,[82.5,82.5,82.5,82.5,100]);
 assert.equal(stats.learning,100);
 assert.equal(duelBrainStats(day,'a',[],[]).iq,null);
});
import {duelCpuBoard} from '../js/duel-phase11-12-view.js';
test('CPU board presents point denominators and escapes ranking labels',()=>{
 const now=20000*86400000,day=20000;
 const best=Object.fromEntries(Object.keys(DUEL_GAME_NAMES).map(g=>[g,duelCpuKp(g,'strong',now)]));
 const brain=duelBrainStats(day,'a',Object.entries(best).map(([game,best])=>({game,best,user:'a',day})),[]);
 const html=duelCpuBoard({now,status:{day,best,brain,members:[{id:'a',name:'<a>'}]}});
 assert.match(html,/100 \/ 100点/);assert.match(html,/1位 \/ 1人/);assert.match(html,/&lt;a&gt;（あなた）/);
 assert.match(html,/IQ 142 ・ 脳年齢 18歳/);
});
