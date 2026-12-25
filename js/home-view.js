// ホーム: what is going on now. Everything is computed from the state the screen already has and the shared feed; opening
// the home adds no request. Ticking values are left as placeholders ([data-home-countdown]) so a redraw never resets them.
import {MARKET} from './engine.js?v=web-1c5ec8c0559c1c1e';
import {CLOSE_BEFORE,festivalRace,openRaceStart,raceCard,raceNumber,raceOdds} from './racing.js?v=web-1c5ec8c0559c1c1e';
import {ICHIGEKI_SALE_START} from './luxury.js?v=web-1c5ec8c0559c1c1e';
import {ORDERS} from './progression.js?v=web-1c5ec8c0559c1c1e';
import {DUEL_BONUS_MAX,DUEL_GAME_NAMES,DUEL_PICKUP_MULTIPLE,duelPickupGame} from './duel-bonus.js?v=web-1c5ec8c0559c1c1e';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const kp=n=>Math.round(n).toLocaleString('ja-JP')+' KP';
const HOUR=3600000;
/** The race takes the big frame only when betting closes soon; it runs every 15 minutes and would otherwise never leave. */
export const RACE_HERO_MS=5*60000,BIG_WIN=5000,BIG_WIN_MS=6*HOUR,NEWS_BEFORE=36*HOUR,NEWS_AFTER=48*HOUR;
/** Wins worth showing, newest first: games from the server's list, casino results from the public feed. Losses are never shown here. */
export function winsOf(entries=[],wins=[]){
 const casino=entries.map(e=>({id:e.id,name:e.name,label:e.label,time:e.time,net:e.net??(e.payout!==undefined?e.payout-e.amount:0)}));
 return [...wins,...casino].filter(w=>w.net>0).sort((a,b)=>b.time-a.time);
}
/** The shop's next (or just opened) release. */
export function newsOf(now){
 const at=ICHIGEKI_SALE_START;
 if(now<at&&at-now<=NEWS_BEFORE)return {kind:'soon',title:'一撃札 3種、まもなく発売',at};
 if(now>=at&&now-at<=NEWS_AFTER)return {kind:'open',title:'一撃札 3種、発売中',at};
 return null;
}
/** What the big frame shows. key changes exactly when the frame has to be redrawn. */
export function heroOf(now,wins,race){
 const closeAt=openRaceStart(now)-CLOSE_BEFORE,news=newsOf(now);
 if(closeAt-now<=RACE_HERO_MS)return {kind:'race',key:'race:'+race.id,card:race,closeAt};
 const big=wins.filter(w=>w.net>=BIG_WIN&&now-w.time<=BIG_WIN_MS).sort((a,b)=>b.net-a.net||b.time-a.time)[0];
 if(big&&now-big.time<=HOUR)return {kind:'win',key:'win:'+big.id,win:big};
 if(news)return {kind:'news',key:'news:'+news.kind,news};
 if(big)return {kind:'win',key:'win:'+big.id,win:big};
 return {kind:'duel',key:'duel:'+duelPickupGame(now),game:duelPickupGame(now)};
}
const frame=(kind,body,screen,cta)=>`<section class="home-hero hero-${kind}" aria-label="今起きていること"><div class="board">${body}</div><button type="button" class="hero-cta" data-screen="${screen}">${cta}</button></section>`;
const clock=(label,at)=>`<p class="board-clock"><span>${label}</span><strong class="led amber" data-home-countdown="${at}">--:--</strong></p>`;
function heroView(hero){
 if(hero.kind==='race'){
  // The tote board: the shortest odds first.
  const start=hero.card.start,festival=!!festivalRace(start),odds=raceOdds(hero.card).win;
  const top=hero.card.horses.map(h=>({...h,odds:odds[h.number]})).sort((a,b)=>a.odds-b.odds).slice(0,3);
  return frame('race',`<div class="board-top"><b>次のレース</b><span>第${raceNumber(start)}競走</span></div><h2>${esc(hero.card.name)}</h2>${clock('締切まで',hero.closeAt)}<ol class="hero-horses">${top.map(h=>`<li><i>${h.number}</i><span>${esc(h.name)}</span><b class="led amber">${festival?'秘密':(h.odds/10).toFixed(1)}</b></li>`).join('')}</ol>`,'race','馬券を買いに行く');
 }
 if(hero.kind==='win')return frame('win',`<div class="board-top"><b>大当たり</b><span>${esc(hero.win.label)}</span></div><h2>${esc(hero.win.name)}</h2><strong class="hero-amount led amber">+${kp(hero.win.net)}</strong>`,screenOf(hero.win.label),'ワイも乗る');
 if(hero.kind==='news')return frame('news',`<div class="board-top"><b>新商品</b><span>高級品</span></div><h2>${esc(hero.news.title)}</h2>${hero.news.kind==='soon'?clock('発売まで',hero.news.at):'<p class="hero-text">試合で稼いだKPを丁半で倍にする札や。負けたら没収やで。</p>'}`,'shop','店をのぞく');
 return frame('duel',`<div class="board-top"><b>今週の決闘</b><span>勝てば最大 +${kp(DUEL_BONUS_MAX*DUEL_PICKUP_MULTIPLE)}</span></div><h2>${DUEL_GAME_NAMES[hero.game]}</h2><strong class="hero-amount led amber">ボーナス${DUEL_PICKUP_MULTIPLE}倍</strong>`,'duels','受けて立つ');
}
const screenOf=label=>/競馬/.test(label)?'race':/決闘/.test(label)?'duels':/株/.test(label)?'market':/チンチロ|ルーレット|ブラックジャック|マインズ|スロット|ポーカー|バカラ|パチンコ|鬼神卓/.test(label)?'casino':'play';
const lineOf=w=>`<b>${esc(w.name)}</b>、${esc(w.label)}で<em>+${kp(w.net)}</em>`;
/** 速報: one large line of wins across the page. The second copy only makes the loop seamless. */
export function tickerView(wins,{paused=false,sample=false}={}){
 const items=wins.slice(0,10);if(!items.length)return '';
 const line=items.map(w=>`<span>${lineOf(w)}</span>`).join('');
 return `<div class="home-ticker ${paused?'paused':''}" role="group" aria-label="仲間の勝ち"><strong class="ticker-stamp">速報${sample?'<small>見本</small>':''}</strong><div class="ticker-window led"><div class="ticker-track" data-home-ticker style="--ticker:${items.length*7}s"><div>${line}</div><div aria-hidden="true">${line}</div></div></div><button type="button" data-action="home-ticker" aria-pressed="${paused}" aria-label="${paused?'流れを再開':'流れを止める'}">${paused?'▶︎':'❚❚'}</button></div>`;
}
/** One thing to do today: a directive aimed at the member, else what can still be collected. */
export function todayTask(state){
 const mine=(state.directives??[]).find(d=>d.status==='active'&&d.target===state.selfUserId);
 if(mine){const from=(state.members??[]).find(m=>m.id===mine.issuer)?.name;return {title:ORDERS.find(o=>o.id===mine.task)?.name.replace('を1試合プレイさせる','を1試合プレイする').replace('解除させる','解除する')??mine.task,sub:from?`${from} からの指名`:'あなたへの指名',screen:'directives'};}
 const quiz=Object.entries(state.quizRates??{}).reduce((n,[mode,amount])=>n+amount*Math.max(0,(state.quizLimits?.[mode]??1)-(state.quizCounts?.[mode]??0)),0);
 if(quiz)return {title:'VCT QUIZに答える',sub:'今日の残り',value:`最大 +${kp(quiz)}`,screen:'play'};
 const v=state.voiceRewards,voice=v?.enabled?Math.max(0,(v.dailyCap??0)-(v.earned??0)):0;
 if(voice)return {title:'通話に入る',sub:'今日の残り',value:`+${kp(voice)}`,screen:'play'};
 return state.serverWallet?{title:'今日の分は全部受け取った',sub:'あとは試合で稼ぐだけ',screen:'play'}:{title:'チンチロを1回振ってみる',sub:'デモのKPで遊べる',screen:'casino'};
}
/** Biggest riser since the last price update, or null when nothing rose. */
export function topMover(state){
 return MARKET.map(s=>{const h=state.history?.[s.id]??[],was=h.at(-2);return {name:s.name,pct:was>0?(state.prices[s.id]-was)*100/was:0};}).filter(m=>m.pct>=.05).sort((a,b)=>b.pct-a.pct)[0]??null;
}
// Two dice in lamps, the same dots as the board's letters.
const LAMPS=['.11111.','1000001','1000001','1001001','1000001','1000001','.11111.'],LAMPS2=['.11111.','1010101','1000001','1010101','1000001','1010101','.11111.'];
const lamps=(rows,left)=>rows.flatMap((row,y)=>[...row].map((c,x)=>c==='1'?`<circle cx="${left+x*8}" cy="${y*8+5}" r="3.1"/>`:'')).join('');
const DICE=`<svg class="lamp-dice" viewBox="0 0 122 58" aria-hidden="true"><g fill="#fff">${lamps(LAMPS,5)}</g><g fill="#ffd23e">${lamps(LAMPS2,69)}</g></svg>`;
/** The entrances: the casino sign, then one line each on the board (KESO COACH adds its own line). */
function cards(state,now,wins){
 const active=(state.directives??[]).filter(d=>d.status==='active'),mine=active.filter(d=>d.target===state.selfUserId).length;
 const casino=wins.find(w=>screenOf(w.label)==='casino'),mover=topMover(state),news=newsOf(now),horses=(state.horses??[]).filter(h=>!h.retired_at).length;
 const line=(screen,label,sub,value='',lit='')=>`<button type="button" class="shortcut board-line" data-screen="${screen}"><strong>${label}</strong><small>${sub}</small>${value?`<b class="led ${lit}">${value}</b>`:''}</button>`;
 return `<button type="button" class="shortcut casino-sign" data-screen="casino"><strong>カジノ</strong><small>${casino?`${esc(casino.name)}が <b>+${kp(casino.net)}</b>`:'チンチロ・スロット・ほか'}</small>${DICE}</button>`
  +line('race','競馬','締切まで',`<span data-home-countdown="${openRaceStart(now)-CLOSE_BEFORE}">--:--</span>`,'amber')
  +line('duels','決闘',`今週は${DUEL_GAME_NAMES[duelPickupGame(now)]}`,`${DUEL_PICKUP_MULTIPLE}倍`,'amber')
  +line('market','株',mover?esc(mover.name):'売買',mover?`+${mover.pct.toFixed(1)}%`:'','green')
  +line('play','稼ぐ','試合・通話・QUIZ')
  +line('directives','指名',mine?'あなた宛て':active.length?'発令中':'仲間に試合をさせる',mine||active.length?`${mine||active.length}件`:'',mine?'amber':'green')
  +line('stable','馬主',horses?'愛馬':'自分の馬を持つ',horses?`${horses}頭`:'','green')
  +line('shop','高級品',news?esc(news.title):'称号・冠レース・一撃札')
  +line('relics','遺物','1回','200 KP','green');
}
/** race: the open race's card (with entries of members' horses when live). */
export function homeBody(state,{now=Date.now(),wins=[],race=raceCard(openRaceStart(now)),paused=false,sample=false}={}){
 const hero=heroOf(now,wins,race),task=todayTask(state),debt=state.debt?.amount??0;
 return `<div class="home-music" role="group" aria-label="音楽"><button type="button" class="music-now" data-action="home-music" data-music="open" aria-label="音楽プレイヤーを開く"><i class="music-disc" aria-hidden="true"></i><span><small data-home-music-state>音楽</small><strong data-home-music>KESO MUSIC</strong></span></button><button type="button" class="music-key" data-action="home-music" data-music="play" aria-label="再生">▶︎</button><button type="button" class="music-key" data-action="home-music" data-music="next" aria-label="次の曲">▶︎▶︎</button></div>${tickerView(wins,{paused,sample})}${heroView(hero)}<div class="home-summary"><button type="button" class="home-task" data-screen="${task.screen}"><span><small>今日やること</small><strong>${esc(task.title)}</strong><small>${esc(task.sub)}</small></span>${task.value?`<b>${task.value}</b>`:''}</button>${debt>0?`<div class="owed"><small>借KP</small><strong>${kp(debt)}</strong></div>`:''}</div><nav class="shortcut-grid" aria-label="メニュー">${cards(state,now,wins)}</nav>`;
}
export const countdownText=ms=>{const s=Math.max(0,Math.ceil(ms/1000)),h=Math.floor(s/3600);return (h?h+':'+String(Math.floor(s/60)%60).padStart(2,'0'):String(Math.floor(s/60)).padStart(2,'0'))+':'+String(s%60).padStart(2,'0');};
