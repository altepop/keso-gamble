// ホーム: what is going on now. Everything is computed from the state the screen already has and the shared feed; opening
// the home adds no request. Ticking values are left as placeholders ([data-home-countdown]) so a redraw never resets them.
import {CASINO_GAMES} from './casino-view.js?v=web-92ff2d919d33f628';
import {ARCADE_NEW,arcadeNews,arenaPitch} from './arcade-view.js?v=web-92ff2d919d33f628';
import {homeIcon} from './home-icons.js?v=web-92ff2d919d33f628';
import {fundBar,fundLeft,fundPercent,fundRate,fundUntil} from './fund-view.js?v=web-92ff2d919d33f628';
import {MARKET} from './engine.js?v=web-92ff2d919d33f628';
import {CLOSE_BEFORE,festivalRace,openRaceStart,raceCard,raceOdds} from './racing.js?v=web-92ff2d919d33f628';
import {stockTradeRestriction} from './vdk-bankruptcy.js?v=web-92ff2d919d33f628';
import {ICHIGEKI_SALE_START} from './luxury.js?v=web-92ff2d919d33f628';
import {ORDERS} from './progression.js?v=web-92ff2d919d33f628';
import {DUEL_BONUS_MAX,DUEL_GAME_NAMES,DUEL_PICKUP_MULTIPLE,duelCpuLeft,duelPickupGame} from './duel-bonus.js?v=web-92ff2d919d33f628';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const kp=n=>Math.round(n).toLocaleString('ja-JP')+' KP';
const HOUR=3600000;
/** The race takes the big frame only when betting closes soon; it runs every 15 minutes and would otherwise never leave. */
export const RACE_HERO_MS=5*60000,BIG_WIN=5000,BIG_WIN_MS=6*HOUR,NEWS_BEFORE=36*HOUR,NEWS_AFTER=48*HOUR;
/** Wins worth showing, newest first: games from the server's list, casino results from the public feed. */
const results=entries=>entries.map(e=>({id:e.id,name:e.name,label:e.label,time:e.time,net:e.net??(e.payout!==undefined?e.payout-e.amount:0)}));
export function winsOf(entries=[],wins=[]){
 return [...wins,...results(entries)].filter(w=>w.net>0).sort((a,b)=>b.time-a.time);
}
/** Losses for the ticker only, never the board: 1,000 KP or more, newest first. */
export function lossesOf(entries=[],losses=[]){
 return [...losses,...results(entries)].filter(w=>w.net<=-1000).sort((a,b)=>b.time-a.time);
}
/** Newest first, but one member's long run at one game keeps only its two biggest wins, so everyone else stays visible. */
export function mixedWins(wins,keep=2){
 const kept=new Map();
 for(const w of [...wins].sort((a,b)=>Math.abs(b.net)-Math.abs(a.net))){const key=w.name+' '+w.label;if((kept.get(key)??[]).length<keep)kept.set(key,[...(kept.get(key)??[]),w]);}
 const ids=new Set([...kept.values()].flat());return wins.filter(w=>ids.has(w));
}
/** The shop's next (or just opened) release. */
export function newsOf(now){
 const at=ICHIGEKI_SALE_START;
 if(now<at&&at-now<=NEWS_BEFORE)return {kind:'soon',title:'一撃札 3種、まもなく発売',at};
 if(now>=at&&now-at<=NEWS_AFTER)return {kind:'open',title:'一撃札 3種、発売中',at};
 return null;
}
/** The board's pages, most urgent first; members swipe through them. A key changes exactly when its page has to be redrawn. */
export function heroesOf(now,wins,race,{arena=null,jackpot=0,mover=null,funds=[],sample=false}={}){
 const closeAt=openRaceStart(now)-CLOSE_BEFORE,news=newsOf(now),game=duelPickupGame(now),closing=closeAt-now<=RACE_HERO_MS;
 const big=mixedWins(wins.filter(w=>w.net>=BIG_WIN&&now-w.time<=BIG_WIN_MS),1).sort((a,b)=>(now-b.time<=HOUR)-(now-a.time<=HOUR)||b.net-a.net||b.time-a.time).slice(0,2)
  .map(win=>({kind:'win',key:'win:'+win.id,win}));
 const fresh=big.filter(h=>now-h.win.time<=HOUR),racing={kind:'race',key:'race:'+race.id,card:race,closeAt};
 // A project leads on its first and last day; in between it follows the latest wins.
 const pages=funds.slice(0,3).map(p=>({kind:'fund',key:`fund:${p.id}:${p.raised}:${p.backers}:${fundUntil(p,now)}`,fund:p})),hotFund=pages.filter(h=>now-h.fund.startedAt<24*HOUR||h.fund.endsAt-now<24*HOUR);
 const arcade=arcadeNews(now)&&{kind:'arcade',key:'arcade:'+arenaPitch(arena).value,pitch:arenaPitch(arena)};
 // The demo's wins are made up: what can really be done comes before them.
 if(sample)return [closing&&racing,news&&{kind:'news',key:'news:'+news.kind,news},arcade,{kind:'duel',key:'duel:'+game,game},!closing&&racing,...pages,...big,mover?.pct>=1&&{kind:'stock',key:'stock',mover}].filter(Boolean);
 return [closing&&racing,...hotFund,...fresh,...pages.filter(h=>!hotFund.includes(h)),news&&{kind:'news',key:'news:'+news.kind,news},arcade,...big.filter(h=>!fresh.includes(h)),{kind:'duel',key:'duel:'+game,game},
  !closing&&racing,jackpot>0&&{kind:'jackpot',key:'jackpot',amount:jackpot},mover?.pct>=1&&{kind:'stock',key:'stock',mover}].filter(Boolean);
}
/** The page the board opens on, so the large cards below it can show something else. */
export const leadScreen=(state,now,wins,race,funds=[])=>{const h=heroesOf(now,wins,race,{...heroExtras(state),funds})[0];return {race:'race',news:'shop',arcade:'arcade',fund:'fund',jackpot:'casino',stock:'market',duel:'duels'}[h.kind]??screenOf(h.win.label);};
export const heroExtras=state=>({arena:state.arena,jackpot:state.jackpot?.amount??0,mover:topMover(state),sample:!state.serverWallet});
const HERO_NAMES={race:'次のレース',win:'大当たり',news:'新商品',arcade:'新しい遊び',duel:'今週の決闘',jackpot:'ジャックポット',stock:'値上がり株',fund:'クラウドファンディング'};
const frame=(kind,body,screen,cta)=>`<div class="board">${body}</div><button type="button" class="hero-cta" data-screen="${screen}">${cta}</button>`;
function boardView(heroes,sample){
 const many=heroes.length>1;
 return `<section class="home-hero" aria-label="今起きていること" aria-roledescription="横に送れる掲示板"><div class="hero-track" data-home-hero>${heroes.map((h,i)=>`<div class="hero-slide hero-${h.kind}" role="group" aria-label="${i+1}/${heroes.length} ${HERO_NAMES[h.kind]}" data-hero-key="${esc(h.key)}">${heroView(h,sample)}</div>`).join('')}</div>${many?`<div class="hero-dots">${heroes.map((h,i)=>`<button type="button" data-action="home-hero" data-hero="${i}" aria-label="${HERO_NAMES[h.kind]}を見る" ${i?'':'aria-current="true"'}><i></i></button>`).join('')}</div>`:''}</section>`;
}
const clock=(label,at)=>`<p class="board-clock"><span>${label}</span><strong class="led amber" data-home-countdown="${at}">--:--</strong></p>`;
const picture=screen=>`<div class="hero-art" aria-hidden="true">${homeIcon(screen)}</div>`;
function heroView(hero,sample){
 if(hero.kind==='race'){
  // The tote board: the shortest odds first.
  const start=hero.card.start,festival=!!festivalRace(start),odds=raceOdds(hero.card).win;
  const top=hero.card.horses.map(h=>({...h,odds:odds[h.number]})).sort((a,b)=>a.odds-b.odds).slice(0,3);
  return frame('race',`<div class="board-top"><b>次のレース</b></div><h2>${esc(hero.card.name)}</h2>${clock('締切まで',hero.closeAt)}<ol class="hero-horses">${top.map(h=>`<li><i>${h.number}</i><span>${esc(h.name)}</span><b class="led amber">${festival?'秘密':(h.odds/10).toFixed(1)}</b></li>`).join('')}</ol>`,'race','馬券を買いに行く');
 }
 if(hero.kind==='win')return frame('win',`<div class="board-top"><b>大当たり${sample?'<em class="sample">見本</em>':''}</b><span>${esc(hero.win.label)}</span></div>${picture(screenOf(hero.win.label))}<h2>${esc(hero.win.name)}</h2><strong class="hero-amount led amber">+${kp(hero.win.net)}</strong>`,screenOf(hero.win.label),`自分も${esc(hero.win.label)}をやる`);
 if(hero.kind==='news')return frame('news',`<div class="board-top"><b>新商品</b><span>高級品</span></div>${picture('shop')}<h2>${esc(hero.news.title)}</h2>${hero.news.kind==='soon'?clock('発売まで',hero.news.at):''}<p class="hero-text">試合で稼いだKPを丁半で倍にする札や。負けたら没収やで。</p>`,'shop','高級品を見る');
 if(hero.kind==='arcade')return frame('arcade',`<div class="board-top"><b>新作</b><span>遊技場</span></div><img class="hero-key" src="./assets/arcade/arena.webp" width="1200" height="600" alt=""><h2>${ARCADE_NEW.title}</h2><strong class="hero-amount led amber">${hero.pitch.value}</strong><p class="hero-text">${hero.pitch.note}</p>`,'arcade','遊技場へ行く');
 if(hero.kind==='fund')return frame('fund',`<div class="board-top"><b>クラウドファンディング${sample?'<em class="sample">見本</em>':''}</b><span>${fundUntil(hero.fund,Date.now())}</span></div>${picture('fund')}<h2>${esc(hero.fund.title)}</h2><div class="hero-fund"><p><strong class="hero-amount led amber">${fundRate(hero.fund)}</strong><span>${fundLeft(hero.fund)}</span></p>${fundBar(hero.fund)}</div>`,'fund',hero.fund.mine?'自分の募集を見る':'支援する');
 if(hero.kind==='jackpot')return frame('jackpot',`<div class="board-top"><b>ジャックポット</b><span>スロットで💎3つ</span></div>${picture('casino')}<h2>いま貯まってる額</h2><strong class="hero-amount led amber">${kp(hero.amount)}</strong>`,'casino','カジノで狙う');
 if(hero.kind==='stock')return frame('stock',`<div class="board-top"><b>値上がり株</b><span>前の更新から</span></div>${picture('market')}<h2>${esc(hero.mover.name)}</h2><strong class="hero-amount led up">+${hero.mover.pct.toFixed(1)}%</strong>`,'market','株を見に行く');
 return frame('duel',`<div class="board-top"><b>今週の決闘</b><span>勝てば最大 +${kp(DUEL_BONUS_MAX*DUEL_PICKUP_MULTIPLE)}</span></div>${picture('duels')}<h2>${DUEL_GAME_NAMES[hero.game]}</h2><strong class="hero-amount led amber">ボーナス${DUEL_PICKUP_MULTIPLE}倍</strong>`,'duels','決闘の相手を選ぶ');
}
const screenOf=label=>/競馬/.test(label)?'race':/決闘/.test(label)?'duels':/株/.test(label)?'market':/チンチロ|ルーレット|ブラックジャック|マインズ|スロット|ポーカー|バカラ|パチンコ|鬼神卓/.test(label)?'casino':'play';
const lineOf=w=>w.text?`<b>${esc(w.name)}</b>、${esc(w.text)}`:`<b>${esc(w.name)}</b>、${esc(w.label)}で<em${w.net<0?' class="down"':''}>${w.net<0?'−':'+'}${kp(Math.abs(w.net))}</em>`;
/** 速報: one large line of wins across the page, with up to four losses among them. The second copy only makes the loop seamless. */
export function tickerView(wins,{losses=[],news=[],paused=false,sample=false}={}){
 const down=mixedWins(losses,1).slice(0,4),items=[...mixedWins(wins).slice(0,12-down.length-Math.min(3,news.length)),...down,...news.slice(0,3)].sort((a,b)=>b.time-a.time);if(!items.length)return '';
 const line=items.map(w=>`<span>${lineOf(w)}</span>`).join('');
 return `<div class="home-ticker ${paused?'paused':''}" role="group" aria-label="仲間の勝ち負け"><strong class="ticker-stamp">速報${sample?'<small>見本</small>':''}</strong><div class="ticker-window led"><div class="ticker-track" data-home-ticker style="--ticker:${items.length*7}s"><div>${line}</div><div aria-hidden="true">${line}</div></div></div><button type="button" data-action="home-ticker" aria-pressed="${paused}" aria-label="${paused?'流れを再開':'流れを止める'}">${paused?'▶︎':'❚❚'}</button></div>`;
}
/** One thing to do today: a directive aimed at the member, else what can still be collected. */
export function todayTask(state){
 const mine=(state.directives??[]).find(d=>d.status==='active'&&d.target===state.selfUserId);
 if(mine){const from=(state.members??[]).find(m=>m.id===mine.issuer)?.name;return {title:ORDERS.find(o=>o.id===mine.task)?.name.replace('を1試合プレイさせる','を1試合プレイする').replace('解除させる','解除する')??mine.task,sub:from?`${from} からの指名`:'あなたへの指名',screen:'directives'};}
 const quiz=Object.entries(state.quizRates??{}).reduce((n,[mode,amount])=>n+amount*Math.max(0,(state.quizLimits?.[mode]??1)-(state.quizCounts?.[mode]??0)),0);
 const cpu=state.duelCpu?duelCpuLeft(state.duelCpu):null,owed=state.debt?.amount>0;
 // Whichever has more left. 借KP blocks spending, not CPU戦.
 if(cpu?.total&&(owed||cpu.total>=quiz))return {title:owed?'CPU戦に勝って借KPを返す':'CPU戦に勝つ',sub:`参加費なし・${cpu.cleared}/${cpu.count}種目 達成`,value:`最大 +${kp(cpu.total)}`,screen:'duels'};
 if(quiz)return {title:'VCT QUIZに答える',sub:'今日の残り',value:`最大 +${kp(quiz)}`,screen:'play'};
 const v=state.voiceRewards,voice=v?.enabled?Math.max(0,(v.dailyCap??0)-(v.earned??0)):0;
 if(voice)return {title:'通話に入る',sub:'今日の残り',value:`+${kp(voice)}`,screen:'play'};
 return state.serverWallet?{title:'今日の分は全部受け取った',sub:'あとは試合で稼ぐだけ',screen:'play'}:{title:'チンチロを1回振ってみる',sub:'デモのKPで遊べる',screen:'casino'};
}
/** Biggest riser since the last price update, or null when nothing rose. */
export function topMover(state){
 return MARKET.filter(s=>!stockTradeRestriction(s.id,'buy',Date.now())).map(s=>{const h=state.history?.[s.id]??[],was=h.at(-2);return {name:s.name,pct:was>0?(state.prices[s.id]-was)*100/was:0};}).filter(m=>m.pct>=.05).sort((a,b)=>b.pct-a.pct)[0]??null;
}
const ENTRANCES={casino:'カジノ',race:'競馬',duels:'決闘',market:'株',arcade:'遊技場',play:'稼ぐ',directives:'指名',stable:'馬主',shop:'高級品',relics:'遺物',fund:'支援'};
/** How hot each entrance is right now, with the reason shown on its card. Only what the home already has: no request, no guess. */
export function hotOf(state,{now,wins=[],race,funds=[]}){
 const closing=openRaceStart(now)-CLOSE_BEFORE-now<=RACE_HERO_MS,news=newsOf(now),mover=topMover(state),jackpot=state.jackpot?.amount??0;
 const mine=(state.directives??[]).filter(d=>d.status==='active'&&d.target===state.selfUserId).length,own=race?.horses?.some(h=>h.owner&&h.owner===state.selfUserId);
 const heat={casino:{score:3},duels:{score:2},race:{score:1}};
 const add=(screen,score,why)=>{const h=heat[screen]??={score:0};h.score+=score;if(why&&!(h.best>=score))Object.assign(h,{won:false,clock:0,value:'',lit:'amber'},why,{best:score});};
 for(const screen of Object.keys(ENTRANCES)){
  const won=wins.filter(w=>w.time<=now&&now-w.time<=BIG_WIN_MS&&screenOf(w.label)===screen);if(!won.length)continue;
  const hour=won.filter(w=>now-w.time<=HOUR),shown=hour.length?hour:won,people=new Set(shown.map(w=>w.name)).size,best=shown.reduce((a,b)=>b.net>a.net?b:a);
  add(screen,Math.min(75,people*(hour.length?25:8))+Math.min(20,best.net/2000),{won:true,why:people>1?`${hour.length?'1':'6'}時間で${people}人が勝ち、最高`:`${best.name}が勝ち`,value:`+${Math.round(best.net).toLocaleString('ja-JP')}`,lit:'amber'});
 }
 if(closing)add('race',55,{why:'まもなく締切',clock:openRaceStart(now)-CLOSE_BEFORE});
 if(own)add('race',30,{why:'自分の馬が出る',clock:openRaceStart(now)-CLOSE_BEFORE});
 if(mover?.pct>=1)add('market',Math.min(60,mover.pct*6),{why:mover.name,value:`+${mover.pct.toFixed(1)}%`,lit:'up'});
 if(news)add('shop',45,{why:news.title,...(news.kind==='soon'?{clock:news.at}:{})});
 if(arcadeNews(now))add('arcade',40,{why:'新作・'+arenaPitch(state.arena).why,value:arenaPitch(state.arena).value,lit:'amber'});
 if(mine)add('directives',80,{why:'あなた宛て',value:`${mine}件`,lit:'amber'});
 for(const p of funds)add('fund',35+Math.min(100,fundPercent(p))*.35+(p.endsAt-now<24*HOUR||now-p.startedAt<24*HOUR?30:0),{won:true,why:`『${p.title}』`,value:fundRate(p)});
 if(jackpot>0)add('casino',Math.min(40,jackpot/10000),{why:'ジャックポット',value:Math.round(jackpot).toLocaleString('ja-JP'),lit:'amber'});
 return Object.entries(heat).map(([screen,h])=>({screen,...h})).sort((a,b)=>b.score-a.score);
}
/** The three large entrances. They hold their places while the member looks, so a card never moves under a finger. */
export const HOT_HOLD_MS=5*60000;
export function holdHot(held,ranked,now,wins){
 if(held&&now-held.at<HOT_HOLD_MS&&(held.wins||!wins.length))return held;
 return {screens:ranked.slice(0,3).map(h=>h.screen),at:now,wins:wins.length>0};
}
/** The entrances: what is hot in large, then one line each on the board (KESO COACH adds its own line). */
function cards(state,{now,wins,race,hot,sample,funds}){
 const active=(state.directives??[]).filter(d=>d.status==='active'),mine=active.filter(d=>d.target===state.selfUserId).length;
 const mover=topMover(state),news=newsOf(now),horses=(state.horses??[]).filter(h=>!h.retired_at).length;
 const until=at=>`<span data-home-countdown="${at}">--:--</span>`,clock=until(openRaceStart(now)-CLOSE_BEFORE),ranked=hotOf(state,{now,wins,race,funds}),big=hot??ranked.slice(0,3).map(h=>h.screen);
 const LINES={casino:[`チンチロなど${CASINO_GAMES.length}種類`],race:['締切まで',clock,'amber'],duels:[`今週は${DUEL_GAME_NAMES[duelPickupGame(now)]}`,`${DUEL_PICKUP_MULTIPLE}倍`,'amber'],
  market:[mover?mover.name:'売買',mover?`+${mover.pct.toFixed(1)}%`:'','up'],arcade:['KESO ARENA・'+arenaPitch(state.arena).why,arenaPitch(state.arena).value,'amber'],play:['試合・通話・QUIZ'],directives:[mine?'あなた宛て':active.length?'発令中':'仲間に試合をさせる',mine||active.length?`${mine||active.length}件`:'','amber'],
  stable:[horses?`愛馬 ${horses}頭`:'自分の馬を持つ'],shop:[news?news.title:'称号・冠レース・一撃札'],relics:['200 KPで1回召喚'],fund:[funds.length?`『${funds[0].title}』`:'クラウドファンディング',funds.length?fundRate(funds[0]):'','amber']};
 const value=(text,lit='')=>text?`<b class="led ${lit}">${text}</b>`:'';
 const large=big.map((screen,i)=>{
  const h=ranked.find(x=>x.screen===screen),[sub,number,lit]=h?.why?[h.why,h.clock?until(h.clock):h.value,h.lit??'amber']:LINES[screen];
  return `<button type="button" class="shortcut hot-card hot-${screen}" data-screen="${screen}">${i===0&&h?.why?`<i class="hot-tag">今熱い${sample?'（見本）':''}</i>`:''}${homeIcon(screen)}<strong>${ENTRANCES[screen]}</strong><small>${esc(sub)}</small>${value(number,lit)}</button>`;
 }).join('');
 return `<div class="hot-cards" role="group" aria-label="今熱いもの">${large}</div>`+Object.keys(ENTRANCES).filter(s=>!big.includes(s)).map(screen=>{const [sub,number,lit]=LINES[screen];
  return `<button type="button" class="shortcut board-line" data-screen="${screen}">${homeIcon(screen)}<strong>${ENTRANCES[screen]}</strong><small>${esc(sub)}</small>${value(number,lit)}</button>`;}).join('');
}
/** race: the open race's card (with entries of members' horses when live). */
export function homeBody(state,{now=Date.now(),wins=[],losses=[],news=[],funds=[],race=raceCard(openRaceStart(now)),paused=false,sample=false,hot=null}={}){
 const heroes=heroesOf(now,wins,race,{...heroExtras(state),funds}),task=todayTask(state),debt=state.debt?.amount??0;
 return `<div class="home-music" role="group" aria-label="音楽"><button type="button" class="music-now" data-action="home-music" data-music="open" aria-label="音楽プレイヤーを開く"><i class="music-disc" aria-hidden="true"></i><span><small data-home-music-state>音楽</small><strong data-home-music>KESO MUSIC</strong></span></button><button type="button" class="music-key" data-action="home-music" data-music="play" aria-label="再生">▶︎</button><button type="button" class="music-key" data-action="home-music" data-music="next" aria-label="次の曲">▶︎▶︎</button></div>${tickerView(wins,{losses,news,paused,sample})}${boardView(heroes,sample)}<div class="home-summary"><button type="button" class="home-task" data-screen="${task.screen}"><span><small>今日やること</small><strong>${esc(task.title)}</strong><small>${esc(task.sub)}</small></span>${task.value?`<b>${task.value}</b>`:''}${homeIcon(task.screen)}</button>${debt>0?`<div class="owed"><small>借KP</small><strong>${kp(debt)}</strong></div>`:''}</div><nav class="shortcut-grid" aria-label="メニュー">${cards(state,{now,wins,race,hot,sample,funds})}</nav>`;
}
export const countdownText=ms=>{const s=Math.max(0,Math.ceil(ms/1000)),h=Math.floor(s/3600);return (h?h+':'+String(Math.floor(s/60)%60).padStart(2,'0'):String(Math.floor(s/60)).padStart(2,'0'))+':'+String(s%60).padStart(2,'0');};
