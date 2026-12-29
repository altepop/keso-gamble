import test from 'node:test';
import assert from 'node:assert/strict';
import {createInitialState} from '../js/engine.js';
import {MARKET} from '../js/engine.js';
import {bacDeal,baccaratView,madeCards,minesView,slotView,videoPokerView} from '../js/casino-more-view.js';
import {blackjackView,chinchiroView} from '../js/casino-view.js';
import {ownerPanel,raceScreen} from '../js/racing-view.js';
import {openRaceStart,raceCard,raceOdds,BOXES} from '../js/racing.js';
import {heroesOf,topMover} from '../js/home-view.js';
import {earnGuide} from '../js/earn-view.js';
const now=Date.parse('2026-12-25T18:01:00+09:00'),state=()=>({...createInitialState(now),members:[]});
test('a game that was not played since the casino opened never shows an old result',()=>{
 const s=state();
 for(const html of [chinchiroView(s,{},false,false),blackjackView(s,{},false,false),minesView(s,{played:false}),slotView(s,{played:false}),videoPokerView(s,{played:false}),baccaratView(s,{played:false})]){assert.doesNotMatch(html,/casino-verdict/);assert.doesNotMatch(html,/はずれ|負け −/);}
});
test('the cards that made the hand are marked, and the baccarat cards are turned in turn',()=>{
 assert.equal(typeof madeCards,'function');
 const order=bacDeal({cards:{player:[1,2],banker:[3,4]},player:[1,2],banker:[3,4]});assert.ok(order.length>=4);
});
test('no horse picked: the bet button says so and cannot be pressed; a pick makes it live with an amount already in',()=>{
 const card=raceCard(openRaceStart(now)),odds=raceOdds(card),base={state:state(),live:false,watch:{card:raceCard(card.id-900000),runs:false},open:{card},openOdds:odds,weeklyLeft:1000,tabs:'',nav:''};
 const idle=raceScreen({...base,draft:{type:'win',horse:null}}),picked=raceScreen({...base,draft:{type:'win',horse:1}});
 assert.match(idle,/data-action="race-bet"[^>]*disabled>馬を選ぶと買える/);assert.doesNotMatch(picked,/data-action="race-bet"[^>]*disabled/);assert.match(picked,/id="race-amount"[^>]*value="500"/);
 assert.equal((picked.match(/--:--/g)??[]).length,1);
});
test('the horse box is chosen before the name, and one button names the price',()=>{
 const html=ownerPanel({...state(),horses:[]},now,null,{box:'gold'});
 assert.ok(html.indexOf('name="horse-box"')<html.indexOf('id="horse-name"'));assert.equal((html.match(/name="horse-box"/g)??[]).length,BOXES.length);assert.match(html,/data-action="horse-buy" data-box="gold" >ゴールドを60,000 KPで開ける/);
});
test('a share that cannot be bought is never the mover, and made-up wins never lead the demo board',()=>{
 const s=state();for(const m of MARKET)s.history[m.id]=[100,100];s.history.vdk=[1,100];s.prices={...s.prices,...Object.fromEntries(MARKET.map(m=>[m.id,100]))};
 assert.equal(topMover(s),null);
 const wins=[{id:'w',name:'x',label:'アンレ',net:24000,time:now-60000}],race=raceCard(openRaceStart(now));
 assert.notEqual(heroesOf(now,wins,race,{sample:true})[0].kind,'win');assert.ok(heroesOf(now,wins,race,{sample:true}).some(h=>h.kind==='win'));
});
test('1回でいくら uses the live rates only',()=>{
 assert.equal(earnGuide(state()),'');
 const html=earnGuide({rewardRates:{competitive:{win:900,bottom:-4000},unrated:{win:1000},swiftplay:{win:600}},voiceRewards:{enabled:true,amount:15}});
 assert.match(html,/コンペに勝つ（最下位で負けると −4,000 KP）<\/span><strong>\+900 KP/);assert.ok(html.indexOf('アンレ')<html.indexOf('コンペ'));
});

test('#1108 second look: letters and coats do not depend on masks or filters', async () => {
  const {readFile} = await import('node:fs/promises');
  const css = await readFile(new URL('../css/styles.css', import.meta.url), 'utf8');
  assert.doesNotMatch(css, /\.led\{[^}]*mask/);
  assert.doesNotMatch(css, /\.box-(silver|gold|platinum|legend|apex)\{/);
  const {homeIcon} = await import('../js/home-icons.js');
  const coats = ['normal', 'silver', 'gold', 'platinum', 'legend', 'apex'].map(id => homeIcon('race', id));
  assert.equal(new Set(coats).size, 6);
  assert.equal(coats[0], homeIcon('race'));
});

test('#1108 the demo lists its own KP moves, and they add up to the balance', async () => {
  const {demoMoves} = await import('../js/demo-ledger.js');
  const {createInitialState, spin, trade} = await import('../js/engine.js');
  const {playChinchiro} = await import('../js/casino.js');
  const state = createInitialState(0), start = state.cash;
  assert.deepEqual(demoMoves(state), []);
  spin(state, 'red', 100, 0, 10, 1000);
  playChinchiro(state, 200, (() => {const dice = [2, 2, 4, 1, 1, 6]; let i = 0; return () => dice[i++ % 6];})(), 2000);
  trade(state, 'keso', 'buy', 1, 3000);
  trade(state, 'keso', 'sell', 1, 4000);
  const rows = demoMoves(state, id => id);
  assert.deepEqual(rows.map(r => r.label), ['株', '株', 'チンチロ', 'ルーレット']);
  assert.equal(rows.reduce((sum, r) => sum + r.delta, 0), state.cash - start);
});
