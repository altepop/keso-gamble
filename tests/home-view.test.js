import test from 'node:test';
import assert from 'node:assert/strict';
import {countdownText,heroesOf,holdHot,hotOf,HOT_HOLD_MS,mixedWins,homeBody,lossesOf,newsOf,tickerView,todayTask,topMover,winsOf} from '../js/home-view.js';
import {homeIcon} from '../js/home-icons.js';
import {homeView} from '../js/progression-views.js';
import {createInitialState,MARKET} from '../js/engine.js';
import {openRaceStart,raceCard} from '../js/racing.js';
import {ARCADE_NEW} from '../js/arcade-view.js';
import {ICHIGEKI_SALE_START} from '../js/luxury.js';

const heroOf=(...args)=>heroesOf(...args)[0];
const LATER=Math.max(ICHIGEKI_SALE_START,ARCADE_NEW.until)+10*86400000,slot=openRaceStart(LATER); // no shop or 遊技場 news then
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
 for(const s of ['casino','race','duels','market','arcade','play','directives','stable','shop','relics','fund'])assert.match(html,new RegExp(`class="shortcut[^"]*" data-screen="${s}"`));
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
 const names=['fund','casino','race','duels','market','arcade','play','directives','stable','shop','relics'],art=names.map(homeIcon);
 assert.equal(new Set(art).size,names.length);
 for(const svg of art)assert.ok((svg.match(/<rect/g)??[]).length>50);
 const page=homeBody(createInitialState(),{now:far,race:card}),menu=page.slice(page.indexOf('shortcut-grid'));
 assert.equal((menu.match(/class="line-icon"/g)??[]).length,names.length);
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

test('the large entrances are what is hot now, each with its reason',()=>{
 const top=(wins=[],now=far,state=createInitialState(far),race=card)=>hotOf(state,{now,wins,race}).map(h=>h.screen);
 const people=['甲','乙','丙'].map((name,i)=>({...win(3000,60000*(i+1),name),name}));
 assert.deepEqual(top().slice(0,3),['casino','duels','race'],'a quiet hour');
 assert.equal(top(people)[0],'play');assert.equal(hotOf(createInitialState(far),{now:far,wins:people,race:card})[0].why,'1時間で3人が勝ち、最高');
 assert.equal(top([],near)[0],'race');
 assert.equal(top([],far,{...createInitialState(far),selfUserId:'me',directives:[{status:'active',target:'me',task:'unrated'}]})[0],'directives');
 const one=Array.from({length:30},(_,i)=>({id:'s'+i,name:'乙',label:'スロット',net:900,time:far-i}));
 assert.equal(top([...people,...one])[0],'play','one person playing a lot is not more people');
 assert.doesNotMatch(homeBody(createInitialState(far),{now:near,wins:[{...win(9000,0),label:'競馬の的中'}],race:card,sample:true}),/見本・まもなく締切/);
 const html=homeBody(createInitialState(far),{now:far,wins:people,race:card});
 assert.equal((html.match(/shortcut hot-card/g)??[]).length,3);assert.equal((html.match(/shortcut board-line/g)??[]).length,8);assert.match(html,/hot-play" data-screen="play"><i class="hot-tag">今熱い/);
 assert.doesNotMatch(homeBody(createInitialState(far),{now:far,race:card}),/hot-tag/,'nothing is called hot without a reason');
});
test('the large cards keep their places while the member looks',()=>{
 const a=[{screen:'casino'},{screen:'race'},{screen:'duels'}],b=[{screen:'play'},...a],first=holdHot(null,a,0,[]);
 assert.deepEqual(holdHot(first,b,1000,[]),first);assert.equal(holdHot(first,b,1000,[win(1,0)]).screens[0],'play','the first wins to arrive count');
 const held=holdHot(first,b,1000,[win(1,0)]);assert.equal(holdHot(held,a,1000+HOT_HOLD_MS-1,[win(1,0)]),held);assert.equal(holdHot(held,a,1000+HOT_HOLD_MS,[win(1,0)]).screens[0],'casino');
});

test('the ticker mixes in a few losses; the board and the large cards stay about wins',()=>{
 const lose=(net,minutes,name='丁')=>({id:'l'+name+minutes,name,label:'アンレ',net,time:far-minutes*60000});
 assert.deepEqual(lossesOf([{id:'c',name:'乙',label:'スロット',amount:5000,payout:0,time:2},{id:'b',name:'乙',label:'競馬にベット',amount:9000,time:3},{id:'s',name:'乙',label:'スロット',amount:100,payout:0,time:4}],[lose(-2000,0)]).map(w=>w.net),[-2000,-5000],'an open bet is not a loss');
 const losses=['A','B','C','D','E','F'].map((n,i)=>lose(-1000*(i+1),i,n)),html=tickerView([win(3000,60000)],{losses}).split('aria-hidden')[0];
 assert.equal((html.match(/class="down">−/g)??[]).length,4);assert.match(html,/<em>\+3,000 KP/);
 assert.equal((tickerView([],{losses:[lose(-2000,1),lose(-9000,2)]}).split('aria-hidden')[0].match(/−/g)??[]).length,1,'one per member and game');
 assert.doesNotMatch(homeBody(createInitialState(far),{now:far,losses,race:card}).split('home-hero')[1],/−/);
});

test('an open crowdfunding project is on the board, the entrances and the large cards',()=>{
 const p={id:'p1',title:'馬<b>',owner:'甲',mine:false,goal:50000,raised:36000,backers:2,need:1,funded:false,startedAt:far-3*86400000,endsAt:far+3*86400000};
 const kinds=(extra,wins=[])=>heroesOf(far,wins,card,{funds:[{...p,...extra}]}).map(h=>h.kind);
 assert.equal(kinds({},[win(9000,60000)]).indexOf('fund'),1,'after the latest big win');assert.equal(kinds({startedAt:far-1000},[win(9000,60000)])[0],'fund','first on its first day');assert.equal(kinds({endsAt:far+1000},[win(9000,60000)])[0],'fund','and on its last');
 const html=homeBody(createInitialState(far),{now:far,race:card,funds:[p]});
 assert.match(html,/72%/);assert.match(html,/あと14,000 KPで達成/);assert.doesNotMatch(html,/馬<b>/);assert.match(html,/hot-fund" data-screen="fund"/);
 assert.match(homeBody(createInitialState(far),{now:far,race:card}),/data-screen="fund">.*クラウドファンディング/);
});
