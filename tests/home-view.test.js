import test from 'node:test';
import assert from 'node:assert/strict';
import {countdownText,heroesOf,mixedWins,homeBody,newsOf,tickerView,todayTask,topMover,winsOf} from '../js/home-view.js';
import {homeIcon} from '../js/home-icons.js';
import {homeView} from '../js/progression-views.js';
import {createInitialState,MARKET} from '../js/engine.js';
import {openRaceStart,raceCard} from '../js/racing.js';
import {ICHIGEKI_SALE_START} from '../js/luxury.js';

const heroOf=(...args)=>heroesOf(...args)[0];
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

test('every entrance line has its own picture, drawn on a full 14x14 grid',()=>{
 const names=['race','duels','market','play','directives','stable','shop','relics'],art=names.map(homeIcon);
 assert.equal(new Set(art).size,names.length);
 for(const svg of art)assert.ok((svg.match(/<rect/g)??[]).length>50);
 assert.equal((homeBody(createInitialState(),{now:far,race:card}).match(/class="line-icon"/g)??[]).length,names.length);
});

test('the board keeps several pages after the shop news is over, most urgent first',()=>{
 const kinds=(...args)=>heroesOf(...args).map(h=>h.kind);
 assert.deepEqual(kinds(far,[],card),['duel','race'],'never fewer than two pages');
 assert.deepEqual(kinds(far,[win(9000,0,'a'),win(8000,0,'b','決闘'),win(7000,0,'c','競馬')],card,{jackpot:50000,mover:{name:'株',pct:2}}),['win','win','duel','race','jackpot','stock']);
 assert.equal(kinds(near,[win(9000,0)],card)[0],'race');
 assert.equal(kinds(far,[],card,{mover:{name:'株',pct:.4}}).includes('stock'),false);
 const html=homeBody(createInitialState(far),{now:far,wins:[win(9000,0)],race:card});
 assert.equal((html.match(/class="hero-slide /g)??[]).length,(html.match(/data-action="home-hero"/g)??[]).length);
 assert.equal((html.match(/aria-current="true"/g)??[]).length,1);
});

test('one member at the slot machine does not push the others off the news line',()=>{
 const slots=Array.from({length:30},(_,i)=>({id:'s'+i,name:'乙',label:'スロット',net:1000+i,time:far-i})),match={...win(3000,60000,'m'),name:'丙'};
 assert.deepEqual(mixedWins([...slots,match]).map(w=>w.id),['s28','s29','m']);
 assert.match(tickerView([...slots,match]),/丙/);
 assert.deepEqual(heroesOf(far,slots.map(s=>({...s,net:9000+s.net})),card).filter(h=>h.kind==='win').length,1);
});
