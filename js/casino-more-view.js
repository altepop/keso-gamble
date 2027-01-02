import {homeIcon} from './home-icons.js?v=web-92ff2d919d33f628';
import { CASINO_MIN, CASINO_MAX, RANKS, SUITS } from './casino.js?v=web-92ff2d919d33f628';
import {templeRespinScene,templeWinBackdrop} from './slot-temple-view.js?v=web-92ff2d919d33f628';
import { MINES_CELLS, MINES_CHOICES, MINES_CAP, minesMultiplier, SLOT_SYMBOLS, slotWinTier, JACKPOT_PERCENT, JACKPOT_FULL_BET, VP_PAYS, VP_NAMES, BACCARAT_SIDES } from './casino-more.js?v=web-92ff2d919d33f628';
// Screens for マインズ・スロット・ビデオポーカー・バカラ. They only show what the wallet already holds; every draw and
// payout is decided by casino-more.js (the server's for live wallets).
const kp=n=>Math.abs(n).toLocaleString('ja-JP')+' KP';
const signed=n=>(n>0?'+':n<0?'−':'±')+kp(n);
const stakeField=(id,value=500)=>`<div class="field"><label for="${id}">賭け金</label><input id="${id}" class="input" type="number" min="${CASINO_MIN}" max="${CASINO_MAX}" step="100" value="${value}" inputmode="numeric"></div>`;
const STAKE_RANGE=`賭け金は${CASINO_MIN}〜${CASINO_MAX.toLocaleString('ja-JP')} KP。`;
const status=text=>text?`<div class="casino-stage-status" role="status">${text}</div>`:'';
const hidden='<span class="playing-card back" aria-label="まだ配られていないカード"><span>K</span></span>';
const verdict=(label,net)=>`<div role="status" class="casino-verdict ${net>0?'won':net<0?'lost':'draw'}"><span class="verdict-label">${label}</span><strong class="casino-net">${signed(net)}</strong></div>`;
const card=(c,made=false)=>`<span class="playing-card ${c.s===1||c.s===2?'red':''} ${made?'made':''}" aria-label="${SUITS[c.s]} ${RANKS[c.r-1]}"><span class="card-corner">${RANKS[c.r-1]}<small>${SUITS[c.s]}</small></span><b class="card-suit">${SUITS[c.s]}</b><span class="card-corner bottom" aria-hidden="true">${RANKS[c.r-1]}<small>${SUITS[c.s]}</small></span></span>`;
const recentList=(rows,line,after=false)=>rows.length?`<div class="asset-card"><h2 class="panel-title">${after?'ひとつ前までの勝負':'最近の勝負'}</h2>${rows.map(r=>`<div class="history-entry"><div>${line(r)}</div><div class="helper">${signed(r.net)}</div></div>`).join('')}</div>`:'';
const draft=(drafts,id,value)=>drafts?.[id]??value;

/** played: this game was played since the casino was opened. Before that the board starts clean and old results stay in the list. */
export function minesView(state,{busy=false,picking=false,queue=[],count=3,drafts={},played=true}={}){
 const g=state.mines,last=!g&&played?state.minesHistory?.[0]:null;
 const opened=new Set(g?.opened??last?.opened??[]),bombs=new Set(last?.bombs??[]);
 const cells=Array.from({length:MINES_CELLS},(_,i)=>{
  const isOpen=opened.has(i),isBomb=bombs.has(i);
  const face=isOpen?'💎':isBomb?'💣':'';
  return g&&!isOpen?`<button class="mines-cell ${queue.includes(i)?'queued':''}" data-action="mines-pick" data-cell="${i}" aria-label="${i+1}番のマスを開ける" ${busy&&!picking||queue.includes(i)?'disabled':''}></button>`
   :`<span class="mines-cell ${isOpen?'safe':''} ${isBomb?'bomb':''}" role="img" aria-label="${isOpen?'安全':isBomb?'地雷':'未開封'}">${face}</span>`;
 }).join('');
 const now=g?minesMultiplier(g.mines,g.opened.length):0,next=g?minesMultiplier(g.mines,g.opened.length+1):0;
 const info=g?`<div class="mines-info"><span>賭け金 ${kp(g.bet)}・地雷 ${g.mines}個・${g.opened.length}マス開けた</span><strong>${g.opened.length?`${now}倍 = ${kp(Math.floor(g.bet*now))}`:`次は ${next}倍`}</strong></div>`:'';
 const arena=`<section class="casino-arena mines-arena ${last?(last.net>0?'win':'lose'):''}" aria-label="マインズ">${info}${status(g?'マスをタップして開ける':last?'':'地雷の数を選んで「はじめる」。25マスのどこかに地雷が隠れる')}<div class="mines-grid ${g?'':'closed'}">${cells}</div>${last?verdict(last.net>0?`${last.multiplier}倍で降りた`:'地雷を踏んだ',last.net):''}</section>`;
 if(g)return `${arena}<div class="trade-box casino-controls"><p class="helper">開けるほど倍率が上がる。地雷を踏むと賭け金を失う。最大${MINES_CAP}倍で自動的に降ります。</p><div class="play-bar"><div class="action-row"><button class="action-btn primary" data-action="mines-cashout" ${busy&&!picking||queue.includes('cashout')||!g.opened.length?'disabled':''}>${g.opened.length?`${kp(Math.floor(g.bet*now))} で降りる`:'まず1マス開ける'}</button></div></div></div>`;
 const choice=`<div class="segment mines-count" role="radiogroup" aria-label="地雷の数"><span aria-hidden="true">地雷</span>${MINES_CHOICES.map(n=>`<button role="radio" data-mines-count="${n}" class="${n===count?'active':''}" aria-checked="${n===count}">${n}個</button>`).join('')}</div>`;
 return `${arena}<div class="trade-box casino-controls"><div class="play-bar">${choice}${stakeField('mines-amount',draft(drafts,'mines-amount',500))}<div class="action-row"><button class="action-btn primary casino-play" data-action="mines-start" ${busy?'disabled':''}>${last?'もう一度はじめる':'はじめる'}</button></div></div><p class="helper">${STAKE_RANGE}5×5のマスに地雷。安全なマスを開けるほど倍率が上がり、いつでも降りられる。地雷が多いほど一気に増える。</p></div>${recentList((state.minesHistory??[]).slice(last?1:0,6),r=>`地雷${r.mines}個 · ${r.net>0?`${r.multiplier}倍で降りた`:`${r.opened.length}マス目で爆発`}`,!!last)}`;
}

const SYMBOL=Object.fromEntries(SLOT_SYMBOLS.map(([id,face])=>[id,face]));
const slotMultiplier=r=>r?.bet>0?Math.floor(r.payout/r.bet*10)/10:0;
const slotDust=Array.from({length:38},(_,i)=>`<i style="--i:${i};--x:${(i*47)%100}%;--d:${(i*13)%22/10}s"></i>`).join('');
const slotPrize=amount=>Math.round(amount).toLocaleString('ja-JP');
export function slotCeremony(reveal){
 if(!reveal?.done)return '';
 const {done}=reveal,tier=slotWinTier(done)||(done.bonus?.mode==='respin'?'feature':'big');
 const stars=`<div class="slot-confetti" aria-hidden="true">${slotDust}</div>`;
 const close='<button class="slot-close" type="button" data-action="slot-close-reveal" aria-label="演出を閉じる">×</button>';
 if(reveal.type==='bonus'&&done.bonus?.mode==='respin')return templeRespinScene(reveal);
 if(reveal.type==='bonus'){
  const picks=reveal.picks??[],finished=picks.length>=3;
  const doors=[0,1,2].map(i=>{
   const pick=picks.find(p=>p.door===i);
   return `<button class="slot-altar ${pick?'opened':''}" data-action="slot-open-altar" data-altar="${i}" type="button" ${pick||finished?'disabled':''} aria-label="祭壇${i+1}${pick?' 解放済み':''}"><span class="slot-altar-crown">☀</span><span class="slot-altar-number">${pick?slotPrize(pick.award)+'×':'?'}</span><small>${pick?'DISCOVERED':'ALTAR '+(i+1)}</small></button>`;
  }).join('');
  const current=picks.reduce((sum,p)=>sum+p.award,0);
  return `<div class="slot-ceremony slot-temple-scene" role="dialog" aria-modal="true" aria-label="黄金神殿ボーナス">
    ${stars}${close}<div class="slot-sun" aria-hidden="true">☀</div>
    <div class="slot-temple-arch"><div class="slot-temple-kicker">KESO GOLDEN TEMPLE</div><div class="slot-temple-figure" aria-hidden="true">𓂀</div>
    <h2>${finished?'BONUS COMPLETE':'TEMPLE BONUS'}</h2><p>${finished?'すべての祭壇が解放された！':'神殿の祭壇をひとつずつ開けよう'}</p>
    <div class="slot-altar-grid">${doors}</div><div class="slot-temple-total"><small>DISCOVERED</small><strong>${slotPrize(current)}<em>×</em></strong><span>${picks.length} / 3 祭壇</span></div>
    ${finished?'<button type="button" class="slot-ritual-button" data-action="slot-finish-bonus">黄金の祝福を見る ✦</button>':'<p class="slot-temple-note">報酬はスピン時に確定済み。祭壇の選択は演出のみだ。</p>'}</div></div>`;
 }
 const gold=tier==='golden',mega=tier==='mega'||gold;
 const stages=`<div class="slot-win-stages ${tier}">
   ${tier==='feature'?'<div class="slot-win-stage stage-feature">FEATURE WIN</div>':'<div class="slot-win-stage stage-big">BIG WIN</div>'}
   ${mega?'<div class="slot-win-stage stage-mega">MEGA WIN</div>':''}
   ${gold?'<div class="slot-win-stage stage-golden">GOLDEN WIN</div>':''}
  </div>`;
 return `<div class="slot-ceremony slot-win-scene tier-${tier} ${done.bonus?.mode==='respin'?'from-temple':''}" role="dialog" aria-modal="true" aria-label="大当たり！${tier.toUpperCase()} WIN">
    ${templeWinBackdrop(done)}${stars}${close}<div class="slot-win-halo" aria-hidden="true"><div class="slot-win-crown">♛</div></div>
    <div class="slot-win-content"><div class="slot-win-eyebrow">✦ KESO GRAND CELEBRATION ✦</div>${stages}
    <div class="slot-win-amount"><span data-slot-countup="${done.payout}">${slotPrize(done.payout)}</span><small>KP</small></div>
    <p class="slot-win-multiple">${slotMultiplier(done)}× PAYOUT ${done.bonus?'· TEMPLE BONUS':''}${done.jackpot?' · JACKPOT':''}</p>
    <button type="button" class="slot-ritual-button" data-action="slot-close-reveal">次のスピンへ ›</button></div></div>`;
}
// Playback of a spin the server has already settled: one reel at a time, and a longer last reel once the first two match.
// The wait depends only on the pair on screen, never on the third reel, so it does not give the result away.
export const SLOT_FIRST_STOP=600,SLOT_STOP_GAP=320,SLOT_HOLD=Object.freeze({cherry:900,lemon:1000,bell:1200,star:1500,seven:1900,diamond:2200});
export const slotPair=reels=>reels?.[0]&&reels[0]===reels[1]?reels[0]:null;
export const slotLastGap=reels=>SLOT_HOLD[slotPair(reels)]??SLOT_STOP_GAP;
const slotPairText=id=>{const pay=SLOT_SYMBOLS.find(s=>s[0]===id)[3];
 return `${id==='diamond'?'黄金神殿ボーナス確定！':id==='cherry'?'1.5倍確定！':'リーチ！'} あと1つで${pay}倍`;};
const reelArt=id=>homeIcon('reel-'+id);
const SLOT_STRIP=`<span class="slot-spin-strip">${[...SLOT_SYMBOLS,...SLOT_SYMBOLS].map(([id])=>`<i>${reelArt(id)}</i>`).join('')}</span>`;
function slotReels(last,busy,stage){
 if(!stage&&!busy)return (last?.reels??['star','seven','diamond']).map(r=>`<span class="slot-reel ${last?.reels.every(x=>x===r)?'slot-matched':''}" role="img" aria-label="${SYMBOL[r]}"><b>${reelArt(r)}</b></span>`).join('');
 const stopped=stage?.stopped??0,pair=stopped>=2?slotPair(stage.reels):null,all=stopped===3&&pair===stage.reels[2];
 return [0,1,2].map(i=>{
  if(i>=stopped)return `<span class="slot-reel spinning ${pair?'tension':''}" aria-hidden="true"><b>${SLOT_STRIP}</b></span>`;
  const r=stage.reels[i],lit=pair&&(all||stopped===2);
  return `<span class="slot-reel ${i===stopped-1?'landing':''} ${lit?'slot-matched':''}" role="img" aria-label="${SYMBOL[r]}"><b>${reelArt(r)}</b></span>`;
 }).join('');
}
/** `stage` = {reels,stopped} while a settled spin is being shown; without it the reels all spin (busy) or rest on the last result. */
export function slotView(state,{busy=false,jackpot=null,drafts={},reveal=null,stage=null,played=true}={}){
 const last=played?state.slots?.[0]:null,tier=!busy?slotWinTier(last):null;
 const reels=slotReels(last,busy,stage);
 const pool=jackpot?`<div class="slot-jackpot"><span>みんなで貯めたジャックポット</span><strong>${kp(jackpot.amount)}</strong><small>賭け金の${JACKPOT_PERCENT}%を積立 · 💎💎💎 で獲得（${JACKPOT_FULL_BET.toLocaleString('ja-JP')} KP以上の賭けで全額）</small></div>`:'';
 const label=last&&!busy?(last.bonus?`黄金神殿の祝福 +${kp(last.bonus.total)}`:last.jackpot?`ジャックポット ${kp(last.jackpot)}！`:last.payout?'当たり':'はずれ'):'';
 const arena=`<section class="casino-arena slot-arena slot-premium ${last&&!busy?(last.net>0?'win':'lose'):''}" aria-label="KESO黄金スロット">
 ${pool}<div class="slot-machine"><div class="slot-window">${reels}</div><div class="slot-machine-bottom"><span>✦</span><span>✦</span><span>✦</span><span>✦</span><span>✦</span></div></div>
 ${tier&&last&&!busy?`<div class="slot-tier-flag flag-${tier}">${tier.toUpperCase()} WIN <span>· ${slotMultiplier(last)}×</span></div>`:''}
 ${label?verdict(label,last.net):`<div class="casino-stage-status" role="status">${busy?(stage?.stopped===2&&slotPair(stage.reels)?slotPairText(stage.reels[0]):stage?.stopped===3?'':'リール回転中…'):'同じ絵が3つそろえば当たり。「回す」で始まる'}</div>`}
 ${slotCeremony(reveal)}</section>`;
 const table=`<div class="asset-card slot-paytable"><h2 class="panel-title">配当（賭け金込み）</h2>${SLOT_SYMBOLS.slice().reverse().map(([id,,,pay])=>`<div class="asset-line"><span class="pay-art" role="img" aria-label="${SYMBOL[id]}3つ">${reelArt(id).repeat(3)}</span><strong>${pay}倍${id==='diamond'?'＋ジャックポット':''}</strong></div>`).join('')}<div class="asset-line"><span class="pay-art">${reelArt('cherry').repeat(2)}<small>2つ</small></span><strong>1.5倍</strong></div><div class="slot-feature-card"><strong>${reelArt('diamond').repeat(2)}がどこかに2つで黄金神殿ボーナス</strong><span>5列×3段のマスにコインをためる。新しいコインが出るたび残り3回に戻り、0回で終わり。15マス全部埋まると、その回の払い戻しは200倍。</span></div><p class="helper">大当たりの呼び名：BIG WIN（5倍〜）／MEGA WIN（10倍〜）／GOLDEN WIN（40倍〜）</p>${jackpot?'':'<p class="slot-jackpot demo">ジャックポットは本番口座限定</p>'}<details class="rules"><summary>演出と抽選のしくみ</summary><p class="helper">払い戻しが賭け金の5倍からBIG WIN、10倍からMEGA WIN、40倍からGOLDEN WIN。黄金神殿の結果は最初に回した時に決まっていて、演出で増減はしない。</p></details></div>`;
 return `${arena}<div class="trade-box casino-controls"><div class="play-bar">${stakeField('slot-amount',draft(drafts,'slot-amount',500))}<div class="action-row"><button class="action-btn primary casino-play slot-pull" data-action="${busy&&!(stage?.stopped>=3)?'casino-skip':'slot'}" ${reveal?'disabled':''}>${busy?(stage?.stopped>=3?'続けてもう1回':'すぐ止める'):reveal?'演出を確認中…':last?'もう一度回す':'回す'}</button></div></div><p class="helper">${STAKE_RANGE}</p></div>${table}`;
}
/** The cards that make the hand: the matching ranks, or all five for straights and flushes. */
export function madeCards(cards,hand){
 if(!hand||!VP_PAYS[hand])return cards.map(()=>false);
 const same=cards.map(c=>cards.filter(d=>d.r===c.r).length>1);
 return same.some(Boolean)?same:cards.map(()=>true);
}
export function videoPokerView(state,{busy=false,hold=[],drafts={},played=true}={}){
 const h=state.vp,last=!h&&played?state.vpHistory?.[0]:null,made=madeCards(last?.cards??[],last?.hand),shown=h?.cards??last?.cards??[];
 const cards=shown.map((c,i)=>h?`<button class="vp-card ${hold[i]?'held':''}" data-vp-hold="${i}" aria-pressed="${!!hold[i]}" ${busy?'disabled':''}>${card(c)}<span>${hold[i]?'残す':'替える'}</span></button>`:`<span class="vp-card">${card(c,made[i])}</span>`).join(''),change=5-hold.filter(Boolean).length;
 const arena=`<section class="casino-arena vp-arena ${last?(last.net>0?'win':last.net<0?'lose':''):''}" aria-label="ビデオポーカー">${status(h?'残したいカードをタップ。残りは1回だけ引き直す':last?'':'「配る」で5枚。残すカードを選んで、1回だけ引き直す')}<div class="vp-hand">${cards||`<span class="vp-card">${hidden}</span>`.repeat(5)}</div>${last?verdict(VP_NAMES[last.hand],last.net):''}</section>`;
 const table=`<div class="asset-card"><h2 class="panel-title">配当（賭け金込み）</h2>${Object.entries(VP_PAYS).filter(([,p])=>p).map(([k,p])=>`<div class="asset-line ${last?.hand===k?'hit':''}"><span>${VP_NAMES[k]}</span><strong>${p===1?'1倍（賭け金が戻る）':p+'倍'}</strong></div>`).join('')}</div>`;
 if(h)return `${arena}<div class="trade-box casino-controls"><div class="play-bar"><div class="action-row"><button class="action-btn primary" data-action="vp-draw" ${busy?'disabled':''}>${change?`${change}枚を引き直す`:'このまま勝負'}</button></div></div></div>${table}`;
 return `${arena}<div class="trade-box casino-controls"><div class="play-bar">${stakeField('vp-amount',draft(drafts,'vp-amount',500))}<div class="action-row"><button class="action-btn primary casino-play" data-action="vp-deal" ${busy?'disabled':''}>${last?'もう一度配る':'配る'}</button></div></div><p class="helper">${STAKE_RANGE}ジャック以上のワンペアから払い戻し。</p></div>${table}`;
}

const bacPoint=cards=>cards.reduce((n,c)=>n+(c.r>=10?0:c.r),0)%10;
const BACCARAT_PAY={player:'2倍',banker:'1.95倍',tie:'9倍'};
/** The order cards land: player, banker, player, banker, then the third cards. Playback of a settled round. */
export const bacDeal=done=>['player','banker','player','banker',...(done.player.length>2?['player']:[]),...(done.banker.length>2?['banker']:[])];
/** deal = {done,shown}: how many cards of a settled round are on the table so far. */
export function baccaratView(state,{busy=false,drafts={},played=true,deal=null}={}){
 const last=played?state.baccarat?.[0]:null,seen=deal?bacDeal(deal.done).slice(0,deal.shown):[];
 const onTable=who=>deal?deal.done[who].slice(0,seen.filter(s=>s===who).length):busy?[]:last?.[who]??[];
 const side=(who,cards,points,win)=>`<div class="bac-side ${win?'won':''}"><div class="bj-seat-label"><strong>${BACCARAT_SIDES[who]}</strong><span class="bj-total">${points??'—'}</span></div><div class="cards">${cards.length?cards.map(c=>card(c)).join(''):hidden+hidden}</div></div>`;
 const seat=who=>{const cards=onTable(who);return side(who,cards,cards.length?bacPoint(cards):null,!busy&&last?.winner===who);};
 const arena=`<section class="casino-arena baccarat-arena ${last&&!busy?(last.net>0?'win':last.net<0?'lose':''):''}" aria-label="バカラ">${status(busy?`${deal?BACCARAT_SIDES[deal.done.side]+'に賭けて勝負中…':'配っています…'}<button class="casino-skip" data-action="casino-skip">すぐ見る</button>`:last?`${BACCARAT_SIDES[last.side]}に ${kp(last.bet)} 賭けた`:'どちらの合計が9に近いかを当てる')}<div class="bac-table">${seat('player')}${seat('banker')}</div>${last&&!busy?verdict(`${last.points.player}対${last.points.banker}で${BACCARAT_SIDES[last.winner]}${last.winner==='tie'?'':'の勝ち'}`,last.net):''}</section>`;
 return `${arena}<div class="trade-box casino-controls"><div class="play-bar">${stakeField('baccarat-amount',draft(drafts,'baccarat-amount',500))}<div class="bj-actions">${Object.entries(BACCARAT_SIDES).map(([id,label])=>`<button class="action-btn bac-${id}" data-action="baccarat" data-side="${id}" aria-label="${label}に賭けて勝負" ${busy?'disabled':''}>${label}<small>${BACCARAT_PAY[id]}</small></button>`).join('')}</div><p class="bar-note">賭け先を押すと、すぐ勝負が始まる</p></div><p class="helper">${STAKE_RANGE}倍率は賭け金込み（引き分けのときプレイヤー・バンカーへの賭けは返金）。</p></div>${recentList((state.baccarat??[]).slice(last?1:0,6),r=>`${BACCARAT_SIDES[r.side]}に賭け · ${r.points.player}対${r.points.banker}`,!!last)}`;
}
