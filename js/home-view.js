// ホーム: what is going on now. Everything is computed from the state the screen already has and the shared feed; opening
// the home adds no request. Ticking values are left as placeholders ([data-home-countdown]) so a redraw never resets them.
import {MARKET} from './engine.js?v=web-9f06b063dbd32831';
import {CLOSE_BEFORE,festivalRace,openRaceStart,raceCard,raceOdds} from './racing.js?v=web-9f06b063dbd32831';
import {ICHIGEKI_SALE_START} from './luxury.js?v=web-9f06b063dbd32831';
import {ORDERS} from './progression.js?v=web-9f06b063dbd32831';
import {DUEL_BONUS_MAX,DUEL_GAME_NAMES,DUEL_PICKUP_MULTIPLE,duelPickupGame} from './duel-bonus.js?v=web-9f06b063dbd32831';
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
const frame=(kind,badge,title,body,screen,cta)=>`<section class="home-hero hero-${kind}" aria-label="今起きていること"><span class="hero-badge">${badge}</span><h2>${title}</h2>${body}<button type="button" class="hero-cta" data-screen="${screen}">${cta}</button></section>`;
function heroView(hero){
 if(hero.kind==='race'){
  const festival=!!festivalRace(hero.card.start),odds=raceOdds(hero.card).win;
  const top=hero.card.horses.map(h=>({...h,odds:odds[h.number]})).sort((a,b)=>a.odds-b.odds).slice(0,3);
  return frame('race','<i></i>LIVE',esc(hero.card.name),`<p class="hero-label">馬券の締切まで</p><strong class="hero-clock" data-home-countdown="${hero.closeAt}">--:--</strong><ul class="hero-horses">${top.map(h=>`<li><span>${h.number}番 ${esc(h.name)}</span>${festival?'':`<b>${(h.odds/10).toFixed(1)}倍</b>`}</li>`).join('')}</ul>`,'race','馬券を買う');
 }
 if(hero.kind==='win')return frame('win','🎉 大勝ち',`${esc(hero.win.name)} が ${esc(hero.win.label)}で`,`<strong class="hero-amount">+${kp(hero.win.net)}</strong>`,screenOf(hero.win.label),'自分もやる');
 if(hero.kind==='news')return frame('news','💎 高級品',esc(hero.news.title),hero.news.kind==='soon'?`<p class="hero-label">発売まで</p><strong class="hero-clock" data-home-countdown="${hero.news.at}">--:--</strong>`:'<p class="hero-text">試合で稼いだKPを、丁半で2倍にできる札。</p>','shop','見に行く');
 return frame('duel','⚔️ 今週の決闘',`${DUEL_GAME_NAMES[hero.game]}の勝ちボーナスが${DUEL_PICKUP_MULTIPLE}倍`,`<strong class="hero-amount">最大 +${kp(DUEL_BONUS_MAX*DUEL_PICKUP_MULTIPLE)}</strong>`,'duels','相手を探す');
}
const screenOf=label=>/競馬/.test(label)?'race':/決闘/.test(label)?'duels':/株/.test(label)?'market':/チンチロ|ルーレット|ブラックジャック|マインズ|スロット|ポーカー|バカラ|パチンコ|鬼神卓/.test(label)?'casino':'play';
/** One line of wins. The second copy only makes the loop seamless. */
export function tickerView(wins,{paused=false,sample=false}={}){
 const items=wins.slice(0,10);if(!items.length)return '';
 const line=items.map(w=>`<span>🎉 <b>${esc(w.name)}</b> ${esc(w.label)} <em>+${kp(w.net)}</em></span>`).join('');
 return `<div class="home-ticker ${paused?'paused':''}" role="group" aria-label="仲間の勝ち">${sample?'<small class="ticker-sample">見本</small>':''}<div class="ticker-window"><div class="ticker-track" data-home-ticker style="--ticker:${items.length*6}s"><div>${line}</div><div aria-hidden="true">${line}</div></div></div><button type="button" data-action="home-ticker" aria-pressed="${paused}" aria-label="${paused?'流れを再開':'流れを止める'}">${paused?'▶':'❚❚'}</button></div>`;
}
/** One thing to do today: a directive aimed at the member, else what can still be collected. */
export function todayTask(state){
 const mine=(state.directives??[]).find(d=>d.status==='active'&&d.target===state.selfUserId);
 if(mine){const from=(state.members??[]).find(m=>m.id===mine.issuer)?.name;return {icon:'⚑',title:ORDERS.find(o=>o.id===mine.task)?.name.replace('を1試合プレイさせる','を1試合プレイする').replace('解除させる','解除する')??mine.task,sub:from?`${from} からの指名`:'あなたへの指名',screen:'directives'};}
 const quiz=Object.entries(state.quizRates??{}).reduce((n,[mode,amount])=>n+amount*Math.max(0,(state.quizLimits?.[mode]??1)-(state.quizCounts?.[mode]??0)),0);
 if(quiz)return {icon:'🧠',title:'VCT QUIZに答える',sub:'今日の残り',value:`最大 +${kp(quiz)}`,screen:'play'};
 const v=state.voiceRewards,voice=v?.enabled?Math.max(0,(v.dailyCap??0)-(v.earned??0)):0;
 if(voice)return {icon:'🎧',title:'通話に入る',sub:'今日の残り',value:`+${kp(voice)}`,screen:'play'};
 return state.serverWallet?{icon:'✅',title:'今日の分は全部受け取った',sub:'あとは試合で稼ぐだけ',screen:'play'}:{icon:'🎲',title:'チンチロを1回振ってみる',sub:'デモのKPで遊べる',screen:'casino'};
}
/** Biggest riser since the last price update, or null when nothing rose. */
export function topMover(state){
 return MARKET.map(s=>{const h=state.history?.[s.id]??[],was=h.at(-2);return {name:s.name,pct:was>0?(state.prices[s.id]-was)*100/was:0};}).filter(m=>m.pct>=.05).sort((a,b)=>b.pct-a.pct)[0]??null;
}
function cards(state,now,wins){
 const active=(state.directives??[]).filter(d=>d.status==='active'),mine=active.filter(d=>d.target===state.selfUserId).length;
 const casino=wins.find(w=>screenOf(w.label)==='casino'),mover=topMover(state),news=newsOf(now),horses=(state.horses??[]).filter(h=>!h.retired_at).length;
 return [
  ['casino','casino','🎲','カジノ',casino?`${esc(casino.name)} が +${kp(casino.net)}`:'チンチロ・スロット・BJ'],
  ['race','race','🏇','競馬',`締切まで <b data-home-countdown="${openRaceStart(now)-CLOSE_BEFORE}">--:--</b>`],
  ['duels','duel','⚔️','決闘',`今週は${DUEL_GAME_NAMES[duelPickupGame(now)]}が${DUEL_PICKUP_MULTIPLE}倍`],
  ['market','stock','📈','株',mover?`${esc(mover.name)} ↑${mover.pct.toFixed(1)}%`:'KESO銘柄の売買'],
  ['play','earn','💰','稼ぐ','試合・通話・QUIZ'],
  ['directives','plain','⚑','指名',mine?`あなた宛て ${mine}件`:active.length?`発令中 ${active.length}件`:'仲間をコンペへ'],
  ['stable','plain','🐴','馬主',horses?`愛馬 ${horses}頭`:'自分の馬を持つ'],
  ['shop','wide shop','💎','高級品',news?esc(news.title):'称号・冠レース・一撃札'],
  ['relics','wide relic','🔮','遺物','200 KPで1回召喚'],
 ].map(([screen,cls,ico,label,sub])=>`<button type="button" class="shortcut card-${cls.replace(' ',' card-')}" data-screen="${screen}"><span class="ico" aria-hidden="true">${ico}</span><strong>${label}</strong><small>${sub}</small></button>`).join('');
}
/** race: the open race's card (with entries of members' horses when live). */
export function homeBody(state,{now=Date.now(),wins=[],race=raceCard(openRaceStart(now)),paused=false,sample=false}={}){
 const hero=heroOf(now,wins,race),task=todayTask(state),debt=state.debt?.amount??0;
 return `<button type="button" class="home-music" data-action="home-music"><span class="music-bars" aria-hidden="true"><i></i><i></i><i></i></span><span data-home-music>♫ 音楽を流す</span></button>${heroView(hero)}${tickerView(wins,{paused,sample})}<div class="home-summary"><button type="button" class="home-task" data-screen="${task.screen}"><span class="ico" aria-hidden="true">${task.icon}</span><span><small>今日やること</small><strong>${esc(task.title)}</strong><small>${esc(task.sub)}</small></span>${task.value?`<b>${task.value}</b>`:''}</button>${debt>0?`<div class="owed"><small>借KP</small><strong>${kp(debt)}</strong></div>`:''}</div><nav class="shortcut-grid" aria-label="メニュー">${cards(state,now,wins)}</nav>`;
}
export const countdownText=ms=>{const s=Math.max(0,Math.ceil(ms/1000)),h=Math.floor(s/3600);return (h?h+':'+String(Math.floor(s/60)%60).padStart(2,'0'):String(Math.floor(s/60)).padStart(2,'0'))+':'+String(s%60).padStart(2,'0');};
