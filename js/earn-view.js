// 稼ぐ and 資産: what the member's own ledger says. Pure functions and markup; every number comes from the server's rows.
import {pageBoard} from './page-board.js?v=web-92ff2d919d33f628';
import {DUEL_BONUS_MAX,DUEL_CPU_KP,DUEL_CPU_TODAY_MULTIPLE,DUEL_CPU_TRIO_KP,DUEL_GAME_NAMES,DUEL_PICKUP_MULTIPLE,duelCpuLeft,duelCpuTodayGame,duelPickupGame} from './duel-bonus.js?v=web-92ff2d919d33f628';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const kp=n=>Math.round(n).toLocaleString('ja-JP')+' KP';
export const signedKp=n=>n>0?'+'+kp(n):n<0?'−'+kp(-n):'±0 KP';
const DAY=86400000,JST=32400000;
const dayStart=now=>Math.floor((now+JST)/DAY)*DAY-JST;
/** One game is several ledger rows (stake, payout, bonus, relics). Returns the game a row belongs to, or null. */
export function gameOf(row,known){
 const id=String(row.id);
 if(row.kind==='relic'){
  const receipt=id.replace(/^relic:/,'');
  if(known.has(receipt))return known.get(receipt);
  return gameOf({id:receipt,kind:receipt.startsWith('mahjong-east:')?'mahjong-east':receipt.startsWith('duel-bonus:')?'duel-bonus':''},known);
 }
 if(['match','unite','mahjong','skirmish'].includes(row.kind))return {key:id,label:row.label};
 if(row.kind==='duel')return {key:'duel:'+id.split(':').at(-1),label:'決闘'};
 if(row.kind==='duel-bonus')return {key:'duel:'+id.split(':')[1],label:'決闘'};
 if(row.kind==='duel-pve')return {key:id,label:id.startsWith('duel-pve-all:')?'CPU戦・7種目制覇':'CPU戦'};
 if(String(row.kind).startsWith('mahjong-east'))return {key:id.split(':').slice(0,2).join(':'),label:'鬼神卓'};
 return null;
}
/** Per mode: games, average and best net KP, relics included. Best average first. */
export function earnStats(ledger=[]){
 const known=new Map(),games=new Map();
 for(const r of ledger)if(r.kind!=='relic'){const g=gameOf(r,known);if(g)known.set(String(r.id),g);}
 for(const r of ledger){
  const g=gameOf(r,known);if(!g||g.key.startsWith('duel-pve-all:'))continue; // the seven-game prize is not a match
  const x=games.get(g.key)??{label:g.label,delta:0};x.delta+=Number(r.delta);games.set(g.key,x);
 }
 const modes=new Map();
 for(const g of games.values()){const m=modes.get(g.label)??{label:g.label,games:0,total:0,best:-Infinity};m.games++;m.total+=g.delta;m.best=Math.max(m.best,g.delta);modes.set(g.label,m);}
 return [...modes.values()].map(m=>({...m,average:Math.round(m.total/m.games)})).sort((a,b)=>b.average-a.average||b.games-a.games);
}
export function earnStatsPanel(state){
 const rows=earnStats(state.ledger),best=rows[0]?.average>0?rows[0]:null;
 return `${best?pageBoard({icon:/決闘/.test(best.label)?'duels':/鬼神卓|麻雀|雀魂/.test(best.label)?'mahjong':'play',label:'いちばん稼げてるモード',aside:'1戦の平均',title:esc(best.label.replace(/^VALORANT /,'')),value:signedKp(best.average),note:`${best.games}戦・最高 ${signedKp(best.best)}`}):''}<div class="panel earn-stats"><div class="card-body"><h2 class="panel-title">📊 あなたは何で稼げてる？</h2>${rows.length?`${rows.map((m,i)=>`<div class="asset-line"><span>${i===0&&m.average>0?'👑 ':''}<b>${esc(m.label.replace(/^VALORANT /,''))}</b><br><small>${m.games}戦・最高 ${signedKp(m.best)}</small></span><strong class="${m.average>0?'earn-up':m.average<0?'earn-down':''}">${signedKp(m.average)}<br><small>1戦の平均</small></strong></div>`).join('')}<p class="helper">直近${state.ledger.length}件の入出金から計算。遺物の増減も含む。</p>`:'<p class="helper">試合の記録が入ると、モードごとの平均が出ます。</p>'}</div></div>`;
}
const go=(screen,label)=>`<button type="button" class="action-btn" data-screen="${screen}">${label}</button>`;
/** 1回でいくら: the plain amounts, largest first, so the page answers "what do I do for how much" at the top. */
export function earnGuide(state){
 const r=state.rewardRates??{},v=state.voiceRewards,quiz=Object.values(state.quizRates??{});
 const rows=[r.unrated&&['アンレに勝つ','1,000〜100,000 KP',1000],r.competitive&&['コンペに勝つ（最下位で負けると −'+kp(-r.competitive.bottom)+'）','+'+kp(r.competitive.win),r.competitive.win],r.swiftplay&&['スイフトに勝つ（5対0なら +'+kp(5000+r.swiftplay.win)+'）','+'+kp(r.swiftplay.win),r.swiftplay.win],r.escalation&&['エスカのランクが1段動く','±10,000 KP',10000],r.unrated&&['スカーミッシュで5連勝','+8,000 KP',8000],state.serverWallet&&['デスマの一発勝負に成功','+5,000 KP',5000],r.teamdeathmatch&&['チーデスに勝つ（40キル・KD2なら +'+kp(6000+r.teamdeathmatch.win)+'）','+'+kp(r.teamdeathmatch.win),r.teamdeathmatch.win],
  state.unite&&['ユナイトのランクマに勝つ','5,000〜13,000 KP',5000],
  state.serverWallet&&['CPU戦に勝つ',kp(DUEL_CPU_TRIO_KP.easy).replace(' KP','')+'〜'+kp(DUEL_CPU_KP.strong*DUEL_CPU_TODAY_MULTIPLE),DUEL_CPU_KP.strong],
  quiz.length&&['VCT QUIZを最後まで','最大 +'+kp(Math.max(...quiz)),Math.max(...quiz)],v?.enabled&&['通話に5分いる','+'+kp(v.amount??15),v.amount??15]].filter(Boolean).sort((a,b)=>b[2]-a[2]);
 return rows.length?`<div class="panel earn-guide"><div class="card-body"><h2 class="panel-title">1回でいくら</h2>${rows.map(([what,value])=>`<div class="asset-line"><span>${what}</span><strong>${value}</strong></div>`).join('')}<p class="helper">試合は負けると減る。遺物を装備すると増える。</p></div></div>`:'';
}
/** What can still be collected today, and this week's reasons to play something else. */
export function earnTodayPanel(state,now=Date.now()){
 const v=state.voiceRewards,voiceLeft=v?.enabled?Math.max(0,(v.dailyCap??720)-(v.earned??0)):0;
 const quiz=Object.entries(state.quizRates??{}).map(([mode,amount])=>amount*Math.max(0,(state.quizLimits?.[mode]??1)-(state.quizCounts?.[mode]??0))).reduce((a,b)=>a+b,0);
 const row=(icon,name,sub,value,button='')=>`<div class="asset-line earn-row"><span>${icon} <b>${name}</b><br><small>${sub}</small></span>${value?`<strong>${value}</strong>`:''}${button}</div>`;
 const pickup=duelPickupGame(now),cpu=duelCpuLeft(state.duelCpu,now),owed=state.debt?.amount>0;
 return `<div class="panel earn-today"><div class="card-body"><h2 class="panel-title">🎯 今日まだ取れるKP</h2>${
  state.duelCpu?row('🤖','CPU戦',`${cpu.total?`<strong>最大 ${kp(cpu.total)}</strong>`:'✅ 今日の分は受取済み'}<br>${owed?'借KPがあっても遊べる':'参加費なし'}・${cpu.cleared}/${cpu.count}種目 達成<br>今日は${DUEL_GAME_NAMES[duelCpuTodayGame(now)]}が${DUEL_CPU_TODAY_MULTIPLE}倍`,'',go('duels','CPU戦へ')):''}${
  state.arena?row('🎮','KESO ARENA',`${state.arena.first?`<strong>最大 ${kp(state.arena.first+state.arena.debut)}</strong>`:'✅ 今日の初勝利は受取済み'}<br>${state.arena.debut?`最初の1勝で +${kp(state.arena.debut)}（1人1回）<br>`:''}キャラごとの初勝利。あと${state.arena.wins}人`,'',go('arcade','遊技場へ')):''}${
  row('🎧','通話',voiceLeft?'VCにいるだけ。朝9時に更新':'今日の分は受取済み',voiceLeft?'あと '+kp(voiceLeft):'✅')}${
  state.quizRates?row('🧠','VCT QUIZ',quiz?'朝9時に更新':'今日の分は受取済み',quiz?'最大 '+kp(quiz):'✅'):''}${
  row('⚔️',`決闘（今週は${DUEL_GAME_NAMES[pickup]}が熱い）`,`勝ちボーナス ${DUEL_PICKUP_MULTIPLE}倍・最大 +${kp(DUEL_BONUS_MAX*DUEL_PICKUP_MULTIPLE)}`,'',go('duels','決闘へ'))}${
  row('🀄','鬼神卓','1位で参加費の3倍。遺物でさらに増える','',go('casino','カジノへ'))}${
  row('🔮','遺物','装備すると試合のKPが増える','',go('relics','遺物へ'))}</div></div>`;
}
const SOURCES=[['VALORANT',r=>r.kind==='match'||r.kind==='skirmish'||r.kind==='pvp'],['遺物',r=>r.kind==='relic'],['麻雀',r=>r.kind==='mahjong'||String(r.kind).startsWith('mahjong-east')],['ユナイト',r=>r.kind==='unite'],['決闘',r=>r.kind==='duel'||r.kind==='duel-bonus'||r.kind==='duel-pve'],['アリーナ',r=>String(r.kind).startsWith('arena')],['KESOMINION',r=>String(r.kind).startsWith('deck')],['一撃札',r=>r.kind==='ichigeki'],['通話・QUIZ',r=>r.kind==='voice'||r.kind==='quiz'],['借KPの返済',r=>r.kind==='debt'],['株・競馬・カジノ・買い物',r=>['game','dividend','prize','pachinko-start','pachinko-settle'].includes(r.kind)]];
/** Today's net KP (JST) and where it came from. partial: the oldest row we have is already from today. */
export function todayFlow(ledger=[],now=Date.now()){
 const from=dayStart(now),rows=ledger.filter(r=>r.time>=from),sums=new Map();
 for(const r of rows){const name=SOURCES.find(([,is])=>is(r))?.[0]??'その他';sums.set(name,(sums.get(name)??0)+Number(r.delta));}
 return {net:rows.reduce((n,r)=>n+Number(r.delta),0),partial:rows.length>0&&rows.length===ledger.length&&ledger.length>=100,sources:[...sums].map(([name,delta])=>({name,delta})).filter(x=>x.delta).sort((a,b)=>Math.abs(b.delta)-Math.abs(a.delta))};
}
/** 資産, first card: net worth, today's change, and what it is made of. */
export function netWorthCard(state,stocks,now=Date.now()){
 const debt=state.debt?.amount??0,net=state.cash+stocks-debt,flow=todayFlow(state.ledger,now),whole=Math.max(1,state.cash+stocks+debt);
 const part=(cls,n)=>n>0?`<i class="${cls}" style="width:${(n*100/whole).toFixed(2)}%"></i>`:'';
 const line=(cls,label,n)=>`<span><i class="${cls}"></i>${label} <b>${n}</b></span>`;
 return `<section class="networth" aria-label="純資産"><small>純資産</small><strong class="led amber">${net<0?'−':''}${kp(Math.abs(net))}</strong>${Array.isArray(state.ledger)?`<p class="${flow.net>0?'earn-up':flow.net<0?'earn-down':''}">今日 ${signedKp(flow.net)}${flow.partial?'（直近100件ぶん）':''}</p>`:''}
 <div class="networth-bar" aria-hidden="true">${part('nw-cash',state.cash)}${part('nw-stock',stocks)}${part('nw-debt',debt)}</div>
 <div class="networth-key">${line('nw-cash','保有KP',kp(state.cash))}${line('nw-stock','株',kp(stocks))}${debt>0?line('nw-debt','借KP','−'+kp(debt)):''}</div>${debt>0?`<p class="helper">💸 ${state.debt.intervalMinutes}分ごとに利子${state.debt.interestPercent}%。入ったKPから自動で返済します。</p>`:''}</section>`;
}
export function flowCard(state,now=Date.now()){
 const {sources,partial}=todayFlow(state.ledger,now),max=Math.max(1,...sources.map(s=>Math.abs(s.delta)));
 return `<div class="asset-card flow-card"><h2 class="panel-title">今日のKPの動き</h2>${sources.length?sources.map(s=>`<div class="flow-row"><span>${esc(s.name)}</span><div class="flow-track" aria-hidden="true"><i class="${s.delta>0?'up':'down'}" style="width:${Math.max(2,Math.abs(s.delta)*100/max).toFixed(1)}%"></i></div><strong class="${s.delta>0?'earn-up':'earn-down'}">${signedKp(s.delta)}</strong></div>`).join('')+(partial?'<p class="helper">動きが多いため、直近100件ぶんです。</p>':''):'<p class="helper">今日はまだ動きがありません。</p>'}</div>`;
}
/** Cost of the shares held now, by average price. Null when the kept trades (50 at most) do not explain the holding. */
export function stockCost(trades=[],symbol,held){
 let quantity=0,cost=0;
 for(const t of [...trades].reverse()){
  if(t.symbol!==symbol)continue;
  if(t.side==='buy'){quantity+=t.quantity;cost+=(t.gross??t.quantity*t.price)+t.fee;}
  else{if(t.quantity>quantity)return null;cost-=cost*t.quantity/quantity;quantity-=t.quantity;}
 }
 return quantity===held?Math.round(cost):null;
}
/** Only what is held, with the profit against the average purchase price. */
export function holdingsCard(state,market){
 const rows=market.filter(s=>state.holdings[s.id]>0);
 return `<div class="asset-card"><h2 class="panel-title">持っている株</h2>${rows.length?rows.map(s=>{const q=state.holdings[s.id],value=q*state.prices[s.id],cost=stockCost(state.trades,s.id,q),gain=cost===null?null:value-cost;return `<div class="asset-line"><span>${esc(s.name)}<br><small>${q.toLocaleString('ja-JP')}株 × ${kp(state.prices[s.id])}</small></span><strong>${kp(value)}${gain===null?'':`<br><small class="${gain>0?'earn-up':gain<0?'earn-down':''}">${signedKp(gain)}</small>`}</strong></div>`;}).join(''):'<p class="helper">いまは持っていません。</p>'}<div class="action-row"><button class="action-btn" data-screen="market">株を売買する</button></div></div>`;
}
const until=t=>new Date(t).toLocaleString('ja-JP',{timeZone:'Asia/Tokyo',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'});
/** 持ち物: the same list as /item. It is read here and used in Discord, where the choices are. */
export function itemsCard(items,{loading=false,error=''}={}){
 const head='<h2 class="panel-title">🎒 持ち物</h2>',list=(title,rows)=>rows.length?`<h3 class="items-title">${title}</h3>${rows.join('')}`:'';
 const line=(i,right)=>`<div class="asset-line"><span>${esc(i.emoji)} ${esc(i.name)}<br><small>${esc(i.detail)}</small></span><strong>${right}</strong></div>`;
 const body=!items?`<p class="helper">${error?'⚠️ '+esc(error):loading?'読み込み中…':''}</p>`:[
  list('⏳ 使用中',items.running.map(i=>line(i,i.until?until(i.until)+'まで':'継続中'))),
  list('📦 受け取る・使う',items.box.map(i=>line(i,'×'+i.count+(i.expires?`<br><small>${until(i.expires)}まで</small>`:'')))),
  list('🎴 一撃札',items.tickets.map(i=>line({...i,detail:'試合で稼いだ後15分以内に /ichigeki'},esc(i.detail)))),
  list('🔮 遺物の道具',items.relic.map(i=>line(i,'×'+Number(i.count).toLocaleString('ja-JP'))))].join('')||'<p class="helper">いまは空っぽです。クラウドファンディングのリターンや高級品がここに並びます。</p>';
 return `<div class="asset-card items-card">${head}${body}<p class="helper">使う時は、Discordで <b>/item</b> と打ってください。</p><div class="action-row"><button type="button" class="action-btn" data-action="load-items" ${loading?'disabled':''}>更新</button>${go('shop','高級品を見る')}</div></div>`;
}
