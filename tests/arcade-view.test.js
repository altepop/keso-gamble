import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {ARCADE_NEW,arcadeNews,arcadeScreen} from '../js/arcade-view.js';
import {heroesOf,homeBody,hotOf,leadScreen} from '../js/home-view.js';
import {createInitialState} from '../js/engine.js';
import {openRaceStart,raceCard} from '../js/racing.js';
import {earnTodayPanel} from '../js/earn-view.js';
import {playView} from '../js/progression-views.js';
import {MODES} from '../arena/shared/config.js';

const during=ARCADE_NEW.from+3*86400000,after=ARCADE_NEW.until;

test('遊技場 shows KESO ARENA with its real mode names, opens it, and says where the KP goes',()=>{
 const html=arcadeScreen({cash:'1 KP',tabs:'<i>tabs</i>',nav:'<i>nav</i>',now:during});
 for(const mode of Object.values(MODES))assert.ok(html.includes(mode.name),mode.name);
 assert.equal((html.match(/data-companion="arena"/g)??[]).length,2);
 assert.match(html,/KPはこの口座に入ります/);assert.doesNotMatch(html,/テスト版|練習用/);assert.match(html,/tabs.*nav/);
 assert.ok(existsSync(new URL('../'+html.match(/src="\.\/([^"]+)"/)[1],import.meta.url)));
});
test('遊技場 also opens the card game, without promising KP',()=>{
 const html=arcadeScreen({cash:'1 KP',now:during}),deck=html.slice(html.indexOf('deck-name'));
 assert.equal((html.match(/data-companion="deck"/g)??[]).length,2);for(const n of ['5,000','2,000','1,000','200'])assert.ok(deck.includes(`+${n} KP`),n);
 for(const [,src] of html.matchAll(/src="\.\/([^"]+)"/g))assert.ok(existsSync(new URL('../'+src,import.meta.url)),src);
});
test('the home calls it new only for its first month; the entrance stays',()=>{
 const state=createInitialState(during),kinds=now=>heroesOf(now,[],raceCard(openRaceStart(now))).map(h=>h.kind);
 assert.ok(kinds(during).includes('arcade'));assert.ok(!kinds(after).includes('arcade'));
 assert.equal(arcadeNews(ARCADE_NEW.from-1),null);assert.doesNotMatch(arcadeScreen({cash:'',now:after}),/新作/);
 const hot=now=>hotOf(state,{now,race:raceCard(openRaceStart(now))}).find(h=>h.screen==='arcade');
 assert.equal(hot(during).why,'新作・最初の1勝');assert.equal(hot(after),undefined);
 assert.match(homeBody(createInitialState(after),{now:after}),/board-line" data-screen="arcade"/);
 const first=ARCADE_NEW.from+Array.from({length:1440},(_,i)=>i*60000).find(t=>kinds(ARCADE_NEW.from+t)[0]==='arcade');
 assert.equal(leadScreen({...state,serverWallet:true},first,[],raceCard(openRaceStart(first))),'arcade');
});
test('a real wallet lists KESO ARENA among the ways to earn, with the amounts the Worker pays',()=>{
 const html=playView({...createInitialState(1),serverWallet:true},{},'');
 assert.match(html,/KESO ARENAで稼ぐ/);assert.match(html,/data-companion="arena"/);assert.match(html,/\+200 KP/);assert.match(html,/\+100 KP/);assert.match(html,/\+1,000 KP/);
});
test('the entrances show what this member can still collect, and a demo or an older Worker shows the newcomer amounts',()=>{
 const arena={debut:0,first:2000,wins:2,prize:1962000},html=arcadeScreen({cash:'',arena,now:during});
 assert.match(html,/あと \+2,000 KP/);assert.match(html,/最大 \+1,962,000 KP/);assert.match(html,/\+200 KP/);
 assert.match(arcadeScreen({cash:'',now:during}),/あと \+3,000 KP/);assert.doesNotMatch(arcadeScreen({cash:'',now:during}),/トロフィーのごほうび/);
 assert.match(arcadeScreen({cash:'',arena:{debut:0,first:0,wins:0,prize:0},now:during}),/受取済み/);
 const live=a=>({...createInitialState(during),serverWallet:true,arena:a}),home=a=>homeBody(live(a),{now:during});
 assert.match(home(arena),/hero-arcade[\s\S]*?\+2,000 KP/);assert.match(home({debut:0,first:0,wins:0,prize:50000}),/\+50,000 KP/);assert.match(home({debut:0,first:0,wins:0,prize:0}),/1勝ごと/);
 assert.match(home({...arena,debut:5000}),/hero-arcade[\s\S]*?\+5,000 KP[\s\S]*?1人1回/);assert.match(arcadeScreen({cash:'',now:during}),/最初の1勝[\s\S]*?\+5,000 KP/);assert.doesNotMatch(html,/最初の1勝/);
 assert.match(homeBody(live(arena),{now:after}),/初勝利[\s\S]{0,80}\+2,000 KP/);
 assert.match(earnTodayPanel(live(arena),during),/KESO ARENA[\s\S]*?最大 2,000 KP/);assert.doesNotMatch(earnTodayPanel(live(null),during),/ARENA/);
});
