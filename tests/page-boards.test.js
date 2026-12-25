import test from 'node:test';
import assert from 'node:assert/strict';
import {duelSkillBoard,skillUp} from '../js/duel-skill-view.js';
import {earnStatsPanel} from '../js/earn-view.js';
import {blackjackView,chinchiroView,gamePicker} from '../js/casino-view.js';
import {baccaratView,minesView,slotView,videoPokerView} from '../js/casino-more-view.js';
import {readFileSync} from 'node:fs';
import {leadScreen} from '../js/home-view.js';
import {ALL_NORMAL_RELICS,RELIC_MODE_NAMES} from '../services/valorant-results/src/relic-catalog.ts';
import {demoRelics,demoFunds,demoGifts,demoHorses,demoJackpot,demoSkills} from '../js/home-demo.js';
import {ownerPanel,luxuryPanel,raceStageFirst} from '../js/racing-view.js';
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
 const state={...createInitialState(),serverWallet:true,selfUserId:'a',members:[]};assert.match(ownerPanel(state,now),/page-board[\s\S]*自分の馬を持つ[\s\S]*3,000 KPから/);
 const horse={id:'h',name:'馬<b>',gradeLabel:'下級',style:'front',races:3,wins:1,seconds:0,thirds:0,earnings:900,racesLeft:17,sellValue:10,retired_at:1};
 const board=ownerPanel({...state,horses:[horse,{...horse,id:'i'}]},now);assert.match(board,/page-board[\s\S]*通算 2勝[\s\S]*1,800 KP/);assert.doesNotMatch(ownerPanel({...state,horses:[horse]},now),/page-board/,'one horse is not shown twice');assert.doesNotMatch(board,/馬<b>/);
 assert.equal((luxuryPanel(state).match(/with-icon/g)||[]).length,9);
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
 assert.equal(board(d('b','a',1,{status:'completed'})),'','with nothing running the form leads');
 assert.match(orderTimeline(d('b','a',24),now),/aria-valuenow="50"[\s\S]*あと24時間。過ぎても未達成なら全額/);
});
test('the race taking bets leads, unless there is a race to watch',()=>{
 const card={id:900000},bets={raceBets:[{raceId:900000}]};
 assert.equal(raceStageFirst({card,runs:false},bets),false,'a race nobody bet on is never the lead');
 assert.equal(raceStageFirst({card,runs:true,finished:false},{}),true);assert.equal(raceStageFirst({card,runs:true,finished:true},{}),false);
 assert.equal(raceStageFirst({card,runs:true,finished:true},{},900000),true,'the result stays where the member watched it');assert.equal(raceStageFirst({card,runs:true,finished:true},bets),true);
});
test('the samples are marked, and the rewards among them are the real ones at their real prices',()=>{
 assert.match(duelSkillBoard({live:false,sample:demoSkills}),/見本<\/em>[\s\S]*820/);assert.doesNotMatch(duelSkillBoard({live:true,progress:null,sample:demoSkills}),/見本|820/,'a live wallet never shows them');
 const state={...createInitialState(),members:[],horses:demoHorses},html=ownerPanel(state,now,null,{sample:true});
 assert.match(html,/見本<\/em>/);assert.equal((html.match(/data-action="horse-(?:sell|buy)"[^>]*disabled/g)??[]).length,(html.match(/data-action="horse-(?:sell|buy)"/g)??[]).length);
 const real=JSON.parse(readFileSync(new URL('../services/valorant-results/kp-crowdfund.json',import.meta.url),'utf8')).items;
 for(const i of demoGifts.items){const r=real.find(x=>x.id===i.id);assert.deepEqual([i.cat,i.name,i.base,i.off,i.detail,i.price,i.limited],[r.cat,r.name,r.base,r.off,r.detail,r.base*(100-r.off)/100,!!r.limited]);}
 for(const r of demoRelics){const d=ALL_NORMAL_RELICS.find(x=>x.name===r.name);assert.deepEqual([r.mode,r.short],[RELIC_MODE_NAMES[d.mode],d.short]);}
 assert.deepEqual([...new Set(demoGifts.items.map(i=>i.cat))].sort(),demoGifts.categories.map(c=>c.id).sort());
 assert.match(gamePicker('roulette',demoJackpot,true),/見本/);assert.doesNotMatch(gamePicker('roulette',5000),/見本/);
});
test('an order the member cannot pay for says how much is missing, and the shop leads with its feature',()=>{
 const poor={...createInitialState(),cash:9550,members:[]};assert.match(directivesView(poor,{},''),/value="unrated" checked[\s\S]*disabled>あと10,450 KPで指名できる/);
 assert.match(luxuryPanel(poor,{now:Date.parse('2026-12-25T20:00:00+09:00')}),/page-board[\s\S]*まもなく発売[\s\S]*業火の一撃札[\s\S]*25,000 KP[\s\S]*hero-cta/);assert.equal((luxuryPanel(poor).match(/data-item="ichigeki-goka"/g)??[]).length,1,'the feature is not listed again');
 const owned={...poor,luxury:{ichigeki:{'ichigeki-goka':{blocked:'もう持っています',held:'1枚'}}}};assert.match(luxuryPanel(owned),/page-board[\s\S]*丁半の回数札[\s\S]*hero-cta[\s\S]*業火の一撃札[\s\S]*もう持っています/,'one that cannot be bought gives up the lead');assert.doesNotMatch(luxuryPanel(poor,{now:Date.parse('2026-12-26T00:00:01+09:00')}),/まもなく発売/);
});
test('the large cards leave out what the board already opens on',()=>{
 const race={id:1,start:Date.parse('2026-12-25T12:15:00+09:00'),name:'x',horses:[]},fund={...demoFunds(now)[0],startedAt:now-3600000};
 assert.equal(leadScreen({...createInitialState(now),serverWallet:true},now-0,[],race,[fund]),'fund');
});
test('every casino game keeps its stake and button in the bar, with the rules after it',()=>{
 const s={...createInitialState(),members:[]};
 for(const [html,action] of [[chinchiroView(s),'chinchiro'],[blackjackView(s),'bj-start'],[minesView(s),'mines-start'],[slotView(s),'slot'],[videoPokerView(s),'vp-deal'],[baccaratView(s),'baccarat']])assert.match(html,new RegExp('class="play-bar[^"]*">(?=[\\s\\S]*<div class="field">)[\\s\\S]*data-action="'+action+'"'));
});
test('duel games run from the strongest down, and only a real best is called 得意',()=>{
 const html=duelSkillBoard({live:true,now,progress:{skills:[s('pve','trio',40,4,2),s('pvp','poker',300,9,9)]}});
 assert.deepEqual([...html.matchAll(/class="skill-card" data-duel-skill="(\w+)"/g)].map(m=>m[1]).slice(0,2),['poker','trio']);assert.equal((html.match(/得意/g)??[]).length,1);
 assert.doesNotMatch(duelSkillBoard({live:true,now,progress:{skills:[]}}),/得意/);
});
