import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {duelCpuBoard,duelCpuResult,duelPvePanel} from '../js/duel-phase11-12-view.js';
import {duelSportPicker} from '../js/duel-view.js';
import {duelCpuTodayGame,DUEL_GAME_NAMES} from '../js/duel-bonus.js';
import {earnStats,earnTodayPanel,todayFlow} from '../js/earn-view.js';
import {todayTask} from '../js/home-view.js';

const now=Date.now(),day=Math.floor((now+32400000)/86400000),none={day,best:{},extra:0};
const all=Object.fromEntries(Object.keys(DUEL_GAME_NAMES).map(g=>[g,10000]));
test('CPU戦 shows what is left, and tells someone in debt that they can play',()=>{
 const html=duelCpuBoard({status:none,debt:18400,now});
 assert.match(html,/60,000 KP/);assert.match(html,/借KP 18,400 KP がある間も遊べる/);assert.match(html,/引き分けで達成/);
 assert.doesNotMatch(duelCpuBoard({status:none,now}),/借KP/);
 assert.match(duelCpuBoard({status:{day,best:all,extra:10},now}),/今日の分は全部取った/);
 assert.equal((duelSportPicker({cpu:none}).match(/2倍/g)??[]).length,1);assert.doesNotMatch(duelSportPicker({practice:true,cpu:none}),/duel-sport-kp/);
});
test('the strength menu names what each win adds, and 三目並べ つよい asks for a draw',()=>{
 const html=duelPvePanel({live:true,game:'trio',cpu:{...none,best:{trio:3000}},now});
 assert.match(html,/つよい　引き分けで \+2,000 KP/);assert.match(html,/ふつう　勝つと \+500 KP/);
});
test('a result names its KP; a loss says nothing was lost; an unread ledger is not shown as zero',()=>{
 const match={turn:'finished',winner:'draw',game:'trio',level:'strong',reward:{amount:5000,sweep:15000,today:{day,best:all,extra:0}}};
 assert.match(duelCpuResult(match,now),/引き分けで達成[\s\S]*\+20,000 KP[\s\S]*7種目制覇/);
 assert.match(duelCpuResult({...match,winner:'cpu',reward:{amount:0,sweep:0,today:none}},now),/減ってはいない/);
 assert.match(duelCpuResult({...match,reward:null},now),/入出金履歴/);
 assert.equal(duelCpuResult({...match,winner:null},now),'','an abandoned match claims nothing');
});
test('稼ぐ and ホーム lead to CPU戦; the seven-game prize is income but not a match',()=>{
 const state={serverWallet:true,duelCpu:none,debt:{amount:5}};
 assert.match(earnTodayPanel(state,now),/借KPがあっても遊べる[\s\S]*最大 60,000 KP|最大 60,000 KP[\s\S]*借KPがあっても遊べる/);assert.ok(earnTodayPanel(state,now).includes(DUEL_GAME_NAMES[duelCpuTodayGame(now)]));
 assert.deepEqual([todayTask(state).title,todayTask(state).screen],['CPU戦に勝って借KPを返す','duels']);
 assert.equal(todayTask({serverWallet:true,duelCpu:{day,best:all,extra:10}}).screen,'play');
 const ledger=[['duel-pve:m:u',5000],['duel-pve-all:g:u:1',15000]].map(([id,delta])=>({id,kind:'duel-pve',label:'',delta,time:now}));
 assert.deepEqual(earnStats(ledger).map(m=>[m.label,m.games,m.average]),[['CPU戦',1,5000]]);
 assert.deepEqual(todayFlow(ledger,now).sources,[{name:'決闘',delta:20000}]);
});
test('ヒット＆ブロー: four digits pass the check before a guess is sent',()=>{
 const source=readFileSync(new URL('../js/app.js',import.meta.url),'utf8'),rule=source.match(/if\(!(\/.*?\/)\.test\(guess\)/);
 assert.ok(rule);const pattern=new RegExp(rule[1].slice(1,-1));assert.ok(pattern.test('0123'));assert.ok(!pattern.test('012'));
});
test('the duel view keeps the text the post-deploy check looks for',()=>{
 const view=readFileSync(new URL('../js/duel-view.js',import.meta.url),'utf8'),smoke=readFileSync(new URL('../scripts/post-deploy-smoke.mjs',import.meta.url),'utf8');
 const wanted=[...smoke.matchAll(/viewCode\.includes\('([^']+)'\)/g)].map(m=>m[1]);
 assert.ok(wanted.length>=3);for(const text of wanted)assert.ok(view.includes(text),text);
});
