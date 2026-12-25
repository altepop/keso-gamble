import test from 'node:test';
import assert from 'node:assert/strict';
import {duelSkillBoard,skillUp} from '../js/duel-skill-view.js';
import {earnStatsPanel} from '../js/earn-view.js';
import {gamePicker} from '../js/casino-view.js';
import {ownerPanel,luxuryPanel} from '../js/racing-view.js';
import {directivesView} from '../js/progression-views.js';
import {directiveBoard,orderTimeline} from '../js/directive-view.js';
import {createInitialState} from '../js/engine.js';
const s=(mode,game,points,verified_games=0,wins=0)=>({mode,game,points,verified_games,wins}),now=Date.parse('2026-12-25T12:00:00+09:00');
const card=(html,game)=>html.match(new RegExp(`<button type="button" class="skill-card" data-duel-skill="${game}"[\\s\\S]*?</button>`))[0];
test('every duel game shows the higher of its two skills, how far the next hundred is, and プロ from 1,000',()=>{
 const html=duelSkillBoard({live:true,now,progress:{skills:[s('pve','othello',1032,90,71),s('pvp','othello',84,9,6),s('pvp','poker',140,16,10),s('pve','trio',999,1,1)]}});
 assert.equal((html.match(/class="skill-card"/g)||[]).length,7);
 assert.match(card(html,'othello'),/プロ[\s\S]*1,032[\s\S]*aria-valuenow="32"[\s\S]*CPU戦 90戦71勝・1,100まであと68<br>対人戦 84/);
 assert.match(card(html,'poker'),/>140<[\s\S]*対人戦 16戦10勝・200まであと60/);assert.doesNotMatch(card(html,'trio'),/プロ/);assert.match(card(html,'gomoku'),/>0<[\s\S]*最初の1勝/);
 assert.match(html,/data-duel-skill-mode="pvp"[\s\S]*ボーナス2倍/);
});
test('an unread record is never shown as 0, and a bad value cannot break the markup',()=>{
 for(const html of [duelSkillBoard({live:false}),duelSkillBoard({live:true,busy:true}),duelSkillBoard({live:true,error:'x'})]){assert.doesNotMatch(html,/led amber">0</);assert.match(html,/--/);}
 assert.doesNotMatch(duelSkillBoard({live:true,progress:{skills:[s('pve','trio','<img>','<img>')]}}),/<img/);
});
test('the result says what the match added and which hundred it passed',()=>{
 assert.match(skillUp('othello',{points:208,delta:16}),/208[\s\S]*\+16[\s\S]*200を突破/);assert.doesNotMatch(skillUp('othello',{points:256,delta:16}),/突破/);
 assert.match(skillUp('trio',{points:1004,delta:8}),/プロになった/);assert.match(skillUp('trio',{points:40,delta:0}),/変わらず/);
 assert.doesNotMatch(skillUp('trio',{points:40,delta:null}),/変わらず|\+/);assert.match(skillUp('trio',null),/増減未確認/);
});
test('the boards only state what the records say',()=>{
 const row=(id,label,delta)=>({id,kind:'match',label,delta,time:now});
 assert.match(earnStatsPanel({ledger:[row('1','VALORANT アンレ',3000),row('2','VALORANT アンレ',1000)]}),/page-board[\s\S]*アンレ[\s\S]*\+2,000 KP[\s\S]*2戦/);
 assert.doesNotMatch(earnStatsPanel({ledger:[row('1','VALORANT アンレ',-3000)]}),/page-board/,'nothing is called the best while it loses KP');
 assert.match(gamePicker('roulette',5000),/jackpot-line[\s\S]*5,000 KP/);assert.doesNotMatch(gamePicker('slot',5000),/jackpot-line/);assert.doesNotMatch(gamePicker('roulette'),/jackpot-line/);
 const state={...createInitialState(),serverWallet:true,selfUserId:'a',members:[]};assert.doesNotMatch(ownerPanel(state,now),/page-board/);
 const horse={id:'h',name:'馬<b>',gradeLabel:'下級',style:'front',races:3,wins:1,seconds:0,thirds:0,earnings:900,racesLeft:17,sellValue:10,retired_at:1};
 const board=ownerPanel({...state,horses:[horse]},now);assert.match(board,/page-board[\s\S]*通算 1勝[\s\S]*900 KP/);assert.doesNotMatch(board,/馬<b>/);
 assert.equal((luxuryPanel(state).match(/with-icon/g)||[]).length,10);
});
test('the orders are listed with their prices, cheapest first, and one is chosen',()=>{
 const html=directivesView({...createInitialState(),serverWallet:true,selfUserId:'a',members:[]},{'directive-task':'unrated'},'');
 assert.deepEqual([...html.matchAll(/name="directive-task" value="(\w+)"/g)].map(m=>m[1]),['unrated','competitive','solo_competitive','solo_death_unrated']);
 assert.match(html,/value="unrated" checked[\s\S]*?20,000 KP/);assert.equal((html.match(/ checked/g)||[]).length,1);
});
test('指名 leads with what is due: an order for the member, then the ones they gave, with the real deadlines',()=>{
 const H=3600000,members=[{id:'a',name:'甲'},{id:'b',name:'乙<b>'}],d=(target,issuer,hours,more={})=>({id:target+hours,target,issuer,task:'unrated',cost:20000,status:'active',time:now-hours*H,...more}),board=(...directives)=>directiveBoard({selfUserId:'a',directives},members,now);
 assert.match(board(d('b','a',1),d('a','b',.5)),/あなたに指令が来ている[\s\S]*アンレ1試合[\s\S]*あと5時間[\s\S]*\+1,000 KP/);assert.doesNotMatch(board(d('a','b',7)),/1,000 KP/);
 assert.match(board(d('b','a',1)),/乙&lt;b&gt;に[\s\S]*あと23時間[\s\S]*半額/);assert.match(board(d('b','a',30)),/あと18時間[\s\S]*全額戻る/);assert.match(board(d('b','a',50)),/全額返還/);
 assert.match(board(d('b','a',1,{status:'completed'})),/次は誰を/);
 assert.match(orderTimeline(d('b','a',24),now),/aria-valuenow="50"[\s\S]*あと24時間。過ぎても未達成なら全額/);
});
