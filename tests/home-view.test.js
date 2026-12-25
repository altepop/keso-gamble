import test from 'node:test';
import assert from 'node:assert/strict';
import {countdownText,heroOf,homeBody,newsOf,tickerView,todayTask,topMover,winsOf,flashOf,flashView} from '../js/home-view.js';
import {homeView} from '../js/progression-views.js';
import {createInitialState,MARKET} from '../js/engine.js';
import {openRaceStart,raceCard} from '../js/racing.js';
import {ICHIGEKI_SALE_START} from '../js/luxury.js';

const LATER=ICHIGEKI_SALE_START+10*86400000,slot=openRaceStart(LATER); // no shop news then
const far=slot-60000-10*60000,near=slot-60000-60000,card=raceCard(slot);
const win=(net,ago,id='w',label='アンレ')=>({id,name:'甲',label,net,time:far-ago});
test('only wins are shown: losses, stakes and stock trades never are',()=>{
 const feed=[{id:'1',name:'甲',label:'チンチロ',amount:100,net:-500,time:1},{id:'2',name:'乙',label:'スロット',amount:100,payout:900,time:2},{id:'3',name:'丙',label:'競馬にベット',amount:500,time:3},{id:'4',name:'丁',label:'ルーレット',amount:500,payout:0,time:4}];
 assert.deepEqual(winsOf(feed,[win(3000,0)]).map(w=>[w.name,w.net]),[['甲',3000],['乙',800]]);
});
test('the big frame: closing race, then a fresh big win, shop news, an older win, and the weekly duel',()=>{
 assert.equal(heroOf(near,[win(90000,0)],card).kind,'race');
 assert.equal(heroOf(far,[win(6000,60000),win(20000,120000,'top')],card).key,'win:top');
 assert.equal(heroOf(far,[win(4999,0),win(90000,7*3600000)],card).kind,'duel');
 const release=ICHIGEKI_SALE_START-3*3600000-11*60000;
 assert.equal(heroOf(release,[{...win(9000,0),time:release-2*3600000}],raceCard(openRaceStart(release))).kind,'news');
 assert.equal(newsOf(ICHIGEKI_SALE_START-1).kind,'soon');assert.equal(newsOf(ICHIGEKI_SALE_START).kind,'open');assert.equal(newsOf(LATER),null);
});
test('today: a directive for me first, then what is left; nothing promises KP that does not exist',()=>{
 const base={selfUserId:'me',members:[{id:'x',name:'相手'}],quizRates:{A:100},quizLimits:{A:3},quizCounts:{A:1}};
 assert.equal(todayTask({...base,directives:[{status:'active',target:'me',issuer:'x',task:'unrated'}]}).title,'アンレを1試合プレイする');
 assert.equal(todayTask({...base,directives:[{status:'active',target:'other',issuer:'x',task:'unrated'}]}).value,'最大 +200 KP');
 assert.equal(todayTask({voiceRewards:{enabled:true,dailyCap:720,earned:700}}).value,'+20 KP');
 assert.equal(todayTask({serverWallet:true}).screen,'play');
});
test('the page escapes names, keeps every entrance, and leaves ticking numbers out of the markup',()=>{
 const state=createInitialState(far),wins=[{...win(50000,0),name:'<img src=x>'}];
 const html=homeView(state,'<nav class="bottom-nav"></nav>',{now:far,wins,race:card});
 assert.doesNotMatch(html,/<img/);
 for(const s of ['casino','race','duels','market','play','directives','stable','shop','relics'])assert.match(html,new RegExp(`class="shortcut[^"]*" data-screen="${s}"`));
 assert.match(html,/<nav class="shortcut-grid"/,'KESO COACH adds itself here');
 assert.equal(homeBody(state,{now:far,wins,race:card}),homeBody(state,{now:far+1000,wins,race:card}));
 assert.match(homeBody(state,{now:near,race:card}),/次のレース[\s\S]*馬券を買いに行く/);
 assert.match(tickerView(wins,{sample:true}),/見本/);assert.equal(tickerView([]),'');
});
test('countdowns and the rising stock',()=>{
 assert.equal(countdownText(61000),'01:01');assert.equal(countdownText(3600000*13+5000),'13:00:05');assert.equal(countdownText(-5),'00:00');
 const s=createInitialState(1),id=MARKET[1].id;s.history[id]=[100,100];s.prices[id]=110;
 for(const m of MARKET)if(m.id!==id){s.history[m.id]=[100,90];s.prices[m.id]=90;}
 assert.deepEqual(topMover(s),{name:MARKET[1].name,pct:10});s.prices[id]=100;assert.equal(topMover(s),null);
});

test('速報 crosses the screen once per big win of the last hour, never for small, old or seen ones',()=>{
 const now=1_800_000_000_000,win=(id,net,ago)=>({id,name:'<b>',label:'アンレ',net,time:now-ago});
 const big=win('a',9000,1000);
 assert.equal(flashOf([win('s',4999,0),win('o',9000,3_600_001),big],new Set(),now),big);
 assert.equal(flashOf([big],new Set(['a']),now),null);
 assert.match(flashView(big,true),/見本/);assert.doesNotMatch(flashView(big),/見本|<b><b>/);
});
