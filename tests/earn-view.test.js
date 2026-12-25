import test from 'node:test';
import assert from 'node:assert/strict';
import {earnStats,earnStatsPanel,earnTodayPanel,flowCard,holdingsCard,itemsCard,netWorthCard,stockCost,todayFlow} from '../js/earn-view.js';
import {duelPickupGame,DUEL_GAME_NAMES} from '../js/duel-bonus.js';

const NOW=Date.parse('2026-12-25T03:00:00Z'); // 12:00 JST
const row=(id,kind,label,delta,time=NOW-1000)=>({id,kind,label,detail:'',delta,time});
test('何で稼げてる：one game is one entry with its relics, stake, payout and bonus',()=>{
 const ledger=[row('m1','match','VALORANT アンレ',1000),row('relic:m1','relic','遺物',9000),row('m2','match','VALORANT アンレ',-2000),
  row('duel:stake:a:d1','duel','決闘',-5000),row('duel:payout:a:d1','duel','決闘',10000),row('duel-bonus:d1:u','duel-bonus','ボーナス',5000),row('relic:duel-bonus:d1:u','relic','遺物',5000),
  row('mahjong-east:e1:start','mahjong-east-entry','参加費',-1000),row('mahjong-east:e1:close','mahjong-east-settle','精算',3000),row('relic:mahjong-east:e1','relic','遺物',6000),
  row('relic:quiz:x','relic','遺物',70),row('v','voice','通話',15),row('g','game','競馬',-500)];
 assert.deepEqual(earnStats(ledger).map(m=>[m.label,m.games,m.average,m.best]),[['決闘',1,15000,15000],['鬼神卓',1,8000,8000],['VALORANT アンレ',2,4000,10000]]);
 const html=earnStatsPanel({ledger});assert.match(html,/👑 <b>決闘<\/b>/);assert.match(html,/2戦・最高 \+10,000 KP/);
 assert.match(earnStatsPanel({ledger:[]}),/試合の記録が入ると/);
 assert.doesNotMatch(earnStatsPanel({ledger:[row('x','match','<img>',-5)]}),/<img>|👑/);
});
test('今日まだ取れるKP: voice and quiz leftovers, and this week\'s duel',()=>{
 const html=earnTodayPanel({voiceRewards:{enabled:true,dailyCap:720,earned:700},quizRates:{RANKED:100,DAILY:50},quizLimits:{RANKED:10,DAILY:1},quizCounts:{RANKED:4,DAILY:1}},NOW);
 assert.match(html,/あと 20 KP/);assert.match(html,/最大 600 KP/);assert.ok(html.includes(DUEL_GAME_NAMES[duelPickupGame(NOW)]));assert.match(html,/最大 \+40,000 KP/);
 assert.match(earnTodayPanel({voiceRewards:{enabled:true,dailyCap:720,earned:720}},NOW),/今日の分は受取済み/);
});
test('今日の動き uses the Japanese day and says when the 100 rows do not reach the morning',()=>{
 const early=Date.parse('2026-12-24T14:59:59Z'),flow=todayFlow([row('a','match','',500),row('b','relic','',-200),row('c','match','',9999,early)],NOW);
 assert.deepEqual(flow,{net:300,partial:false,sources:[{name:'VALORANT',delta:500},{name:'遺物',delta:-200}]});
 const full=Array.from({length:100},(_,i)=>row('r'+i,'voice','',15));assert.equal(todayFlow(full,NOW).partial,true);assert.match(flowCard({ledger:full},NOW),/直近100件ぶん/);
});
test('純資産 subtracts 借KP; only held stocks are listed, with a profit only when the kept trades explain them',()=>{
 const html=netWorthCard({cash:1000,ledger:[],debt:{amount:5000,intervalMinutes:10,interestPercent:1}},2000,NOW);assert.match(html,/<strong class="led amber">−2,000 KP<\/strong>/);assert.match(html,/借KP <b>−5,000 KP/);
 const t=(side,quantity,price,fee=0)=>({symbol:'a',side,quantity,price,fee}),trades=[t('sell',5,30),t('buy',10,20,10)]; // newest first
 assert.equal(stockCost(trades,'a',5),105);assert.equal(stockCost(trades,'a',9),null);assert.equal(stockCost([t('sell',1,10)],'a',0),null);
 const card=holdingsCard({holdings:{a:5,b:0},prices:{a:30,b:9},trades},[{id:'a',name:'甲'},{id:'b',name:'乙'}]);assert.match(card,/甲/);assert.match(card,/\+45 KP/);assert.doesNotMatch(card,/乙/);
});
test('持ち物 matches /item: running, box, tickets and relic tools; errors and empty bags are told apart',()=>{
 const items={running:[{emoji:'🪆',name:'身代わり人形',detail:'<b>',until:NOW}],box:[{id:'1|x',emoji:'🐎',name:'馬',count:2,detail:'',expires:null}],tickets:[{id:'free',emoji:'🎴',name:'お試し札',count:1,detail:'残り2枚'}],relic:[{id:'shards',emoji:'💠',name:'欠片',count:1200,detail:''}]};
 const html=itemsCard(items);for(const text of ['使用中','12/25','×2','残り2枚','×1,200','/item'])assert.ok(html.includes(text),text);assert.doesNotMatch(html,/<b>身代|<small><b>/);
 assert.match(itemsCard({running:[],box:[],tickets:[],relic:[]}),/空っぽ/);assert.match(itemsCard(null,{error:'失敗<'}),/⚠️ 失敗&lt;/);assert.doesNotMatch(itemsCard(null,{error:'x'}),/空っぽ/);
});
