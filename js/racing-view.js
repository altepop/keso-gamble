import {stockPrice} from './stock-view.js?v=web-6c74319167296876';
import { BET_TYPES, BOXES, CLASSES, COURSE_M, CONDITIONS, DAILY_EXCHANGES, GOINGS, MAX_OWNED, MIN_BET, BET_STEP, MAX_RACE_BET, PRIZES, OWNED_PRIZE_MULTIPLIERS, RETIRE_RACES, RUN_MS, STYLES, WEEKLY_LIMIT, FORM_REFORM_FROM, runningNotes, raceBrief, distanceAt, exchangeRemaining, payoutFor, placeSlots, trifectaOdds, festivalRace, FESTIVAL_PRICE, festivalOdds10, festivalExpanded, festivalRumor } from './racing.js?v=web-6c74319167296876';
import {homeIcon} from './home-icons.js?v=web-6c74319167296876';
import {pageBoard} from './page-board.js?v=web-6c74319167296876';
const RESULT_NOTE=`結果は発走の約${Math.round(RUN_MS/60000)||1}分後`;
import { ICHIGEKI_SALE_START, LUXURY, TITLES } from './luxury.js?v=web-6c74319167296876';
import { escapeHTML } from './progression-views.js?v=web-6c74319167296876';
const kp=n=>n.toLocaleString('ja-JP')+' KP';
const odd=v=>(v/10).toFixed(1)+'倍';
export const SILKS=[['#f5f5f5','#111'],['#1f1f1f','#fff'],['#e03131','#fff'],['#1864ab','#fff'],['#fcc419','#111'],['#237032','#fff'],['#f76707','#111'],['#f783ac','#111'],['#845ef7','#fff'],['#20c997','#111'],['#6c757d','#fff'],['#ff922b','#111'],['#ae3ec9','#fff'],['#15aabf','#111'],['#d9480f','#fff'],['#e64980','#fff']];
const clock=time=>new Date(time).toLocaleTimeString('ja-JP',{timeZone:'Asia/Tokyo',hour:'2-digit',minute:'2-digit'});
const badge=n=>`<span class="race-no" style="background:${SILKS[n-1][0]};color:${SILKS[n-1][1]}">${n}</span>`;

function stage(watch,state){
 const {card,result,runs,odds}=watch;
 const head=`<div class="race-stage-head"><strong>${escapeHTML(card.name)} · ${clock(card.start)}発走</strong><span id="race-clock" class="helper"></span></div>`;
 if(watch.loading)return `<section class="race-stage">${head}<p class="helper">レース情報を読み込んでいます…</p></section>`;
 if(!runs)return `<section class="race-stage">${head}<p class="race-void">投票がなかったため不成立</p><p class="helper">このゲームでは、誰も馬券を買っていないレースは行いません（大きなレースは別）。次のレースで馬券を買うと、発走後にここで観戦できます。</p></section>`;
 const done=watch.finished;
 const mine=(state.raceBets??[]).filter(b=>b.raceId===card.id);
 const table=done?`<table class="race-table race-result"><caption>着順</caption><thead><tr><th>着</th><th>馬</th><th>1着当て</th></tr></thead><tbody>${result.order.map((n,i)=>`<tr><td>${i+1}</td><td>${badge(n)} ${escapeHTML(card.horses[n-1].name)}</td><td>${festivalRace(card.start)?watch.festival?.factor?odd(festivalOdds10(odds.win[n],watch.festival.factor)):'公開待ち':odd(odds.win[n])}</td></tr>`).join('')}</tbody></table>`:'';
 const tickets=mine.length?`<p class="helper">あなたの馬券: ${mine.map(b=>`${Array.isArray(b.horse)?b.horse.join('→')+' 3連単':b.horse+'番 '+BET_TYPES[b.type].label} ${kp(b.amount)}${b.status==='won'?` → 的中 ${kp(b.payout)}`:b.status==='lost'?' → 外れ':done?' → 精算中（1分ほどで反映）':''}`).join(' / ')}</p>`:'';
 const festivalReveal=watch.festival?.seed?`<div class="race-festival-banner">🎆 秘蔵倍率 ×${watch.festival.factor.toLocaleString('ja-JP')} 解禁！<p>的中馬券の払戻しに適用（馬券の最大払戻し1億KP）。</p><details><summary>配当抽選を確認</summary><p>${watch.festivalVerified===true?'✓ 事前のハッシュ・抽選倍率と一致':watch.festivalVerified===false?'⚠ 配当抽選の照合不一致':'照合中…'}</p><code style="overflow-wrap:anywhere">${escapeHTML(watch.festival.seed)}</code></details></div>`:'';
 const proof=watch.hash?`<p class="helper race-proof">${watch.verified===true?'✓ 締切前に公開したハッシュとシード値が一致（結果は後から変えられていません）':watch.verified===false?'⚠ シード値がハッシュと一致しません。管理者に知らせてください':'シード値を確認しています…'}<br><span class="mono">${watch.hash.slice(0,16)}…</span></p>`:'';
 return `<section class="race-stage ${festivalRace(card.start)?'race-festival':''}">${head}${festivalRace(card.start)&&!done?'<div class="race-festival-banner">🎆 一枚勝負、いよいよ決着 🎆<p>追加はもうできへん。配当の桁が分かるんはゴール後や！</p></div>':''}<canvas id="race-canvas" class="race-canvas" ${card.size>10?'style="height:360px"':''} role="img" aria-label="${escapeHTML(card.name)}の映像。実況と着順は下に文字で表示します"></canvas><ol id="race-commentary" class="race-commentary"></ol>${festivalReveal}${tickets}${table}${proof}</section>`;
}

export function racePreview(card,odds,{type,horse,amount,order=[]}){
 const value=Number(amount),festival=festivalRace(card.start);
 if(type==='trifecta'){
  const picks=order.map(Number);
  const multiplier=trifectaOdds(card,picks);
  if(!multiplier)return '<p class="helper">3連単は1着・2着・3着をそれぞれ異なる馬から指定してください。</p>';
  if(festival)return '<p class="helper">3連単 '+picks.join(' → ')+'。1,000 KPで1枚。倍率はゴールまで内緒や。</p>';
  return '<p class="helper">3連単 '+picks.join(' → ')+' ／ '+odd(multiplier)+'。'+
   (Number.isSafeInteger(value)&&value>=MIN_BET?'当たれば '+kp(payoutFor(value,multiplier)):'金額を入れてください')+'</p>';
 }
 const chosen=horse&&card.horses[horse-1];
 if(!chosen)return '<p class="helper">上の馬の名前を押すと選べる。</p>';
 if(festival)return `<p class="helper">${horse}番 ${escapeHTML(chosen.name)}。1,000 KPで1枚。倍率はゴールまで内緒や。</p>`;
 const label=`${horse}番 ${escapeHTML(chosen.name)}の${BET_TYPES[type]?.label??''}・${odd(odds[type][horse])}`;
 return `<p class="helper">${label}。${Number.isSafeInteger(value)&&value>=MIN_BET?`当たれば ${kp(payoutFor(value,odds[type][horse]))}`:'金額を入れてください'}</p>`;
}
export const RACE_DEFAULT_AMOUNT='500';
export const RACE_QUICK_AMOUNTS=[100,500,1000,5000,10000];
function betPanel(open,odds,draft,state,weeklyLeft){
 const {card,hash}=open,type=draft.type,horse=draft.horse,festival=festivalRace(card.start),bought=festival&&(state.raceBets??[]).some(b=>b.raceId===card.id);

 const rows=card.horses.map(h=>{
  const notes=card.start>=FORM_REFORM_FROM?runningNotes(card,h):null,rumor=festivalExpanded(card.start)?festivalRumor(card,h):null;
  // Keep the existing horse-selection button. Native details have no purchase action.
  const history=notes?.form?`<div>通算 ${notes.form.races}戦${notes.form.wins}勝 ／ 近${notes.recentRanks.length}走：${notes.recentRanks.length?notes.recentRanks.map(n=>escapeHTML(String(n))+'着').join(' → '):'出走なし'}</div>`:'';
  const details=notes?(rumor?`<details class="race-horse-detail"><summary aria-label="${escapeHTML(h.name)}の現地評を詳しく見る">現地評：${escapeHTML(rumor.training)}<span class="race-chevron" aria-hidden="true">⌄</span></summary><div class="race-horse-detail-body"><div>調教班の噂：${escapeHTML(rumor.training)}</div><div>今日の気配：${escapeHTML(rumor.condition)}</div><div>馬場への評判：${escapeHTML(rumor.ground)}</div>${history}</div></details>`:`<details class="race-horse-detail"><summary aria-label="${escapeHTML(h.name)}の調教・適性・成績を詳しく見る">調教${escapeHTML(notes.training)} · 馬場${escapeHTML(notes.trackFit)}<span class="race-chevron" aria-hidden="true">⌄</span></summary><div class="race-horse-detail-body"><div>馬場適性：${escapeHTML(notes.aptitude)}（${escapeHTML(notes.trackFit)}）</div><div>脚質：${escapeHTML(STYLES[h.style].label)} ／ 調子：${escapeHTML(CONDITIONS[h.condition].label)}</div>${history}</div></details>`):'';
  return `<tr class="${horse===h.number?'selected':''}"><td><button class="race-pick" data-race-horse="${h.number}" aria-pressed="${horse===h.number}">${badge(h.number)}<span>${escapeHTML(h.name)}${h.ownerName?`<small class="race-owner">${h.person?'本人の名前の馬（見舞金つき）':`馬主 ${escapeHTML(h.ownerName)}`}${h.nickname?` ·「${escapeHTML(h.nickname)}」`:''}</small>`:''}</span></button><small class="race-meta">${STYLES[h.style].label}・${rumor?'気配は噂のみ':CONDITIONS[h.condition].label}</small>${details}</td><td>${festival?'???':odd(odds.win[h.number])}</td><td>${festival?'???':odd(odds.place[h.number])}</td></tr>`;
 }).join('');
 const brief=card.start>=FORM_REFORM_FROM?raceBrief(card):null;
 const forecast=brief&&!festival?`<details class="race-intelligence"><summary><span class="race-intelligence-head">🧠 ${escapeHTML(brief.pace)} · ${escapeHTML(brief.bias)}</span><span class="race-intelligence-toggle">詳しく</span></summary><div class="race-intelligence-body"><div>🏇 逃げ・先行 ${brief.front}/${card.size}頭</div><div>🛤️ ${escapeHTML(brief.bias)}｜馬場 ${GOINGS[card.going].label}</div><p>${escapeHTML(brief.hint)} 調教評価・馬場適性・近走成績を見比べて狙い馬を探そう。</p></div></details>`:'';
 const preview=racePreview(card,odds,draft);
 const favorites=festival?'':`<ol class="race-favs" aria-label="人気の馬">${[...card.horses].sort((a,b)=>odds.win[a.number]-odds.win[b.number]).slice(0,3).map((h,i)=>`<li><button type="button" data-race-fav="${h.number}" aria-pressed="${horse===h.number}"><small>${i+1}番人気</small>${badge(h.number)}<span>${escapeHTML(h.name)}</span><b class="led amber">${odd(odds.win[h.number])}</b></button></li>`).join('')}</ol>`;
 const picks=Array.isArray(draft.order)?draft.order:[];
 const tri=type==='trifecta'?'<div class="race-trifecta-grid">'+['1着','2着','3着'].map((name,i)=>'<div class="field"><label for="race-order-'+i+'">'+name+'</label><select class="select" id="race-order-'+i+'" data-race-order="'+i+'"><option value="">馬を選択</option>'+card.horses.map(h=>'<option value="'+h.number+'" '+(picks[i]===h.number?'selected':'')+'>'+h.number+'番 '+escapeHTML(h.name)+'</option>').join('')+'</select></div>').join('')+'</div><p class="helper">順序が完全に一致した場合のみ的中。高倍率だが難易度が高い。週の購入上限は他の券種と共通。</p>':'';
 const named=n=>n&&card.horses[n-1]?`${n} ${escapeHTML(card.horses[n-1].name)}`:'',picked=type==='trifecta'?(picks.filter(Boolean).length===3?`3連単 ${picks.join('→')}`:''):named(horse)&&`${named(horse)}・${BET_TYPES[type].formal}`;
 const form=`<div class="segment race-type-segment">${Object.entries(BET_TYPES).map(([id,t])=>`<button data-race-type="${id}" class="${type===id?'active':''}">${t.formal}<small>${t.label}</small></button>`).join('')}</div>${tri}<div class="play-bar race-bar ${picked?'':'idle'}">${picked?`<p class="bar-line"><span>${picked}</span></p>`:''}<div class="amount-chips" role="group" aria-label="金額をすばやく入れる">${(festival?[]:RACE_QUICK_AMOUNTS).map(n=>`<button type="button" data-race-amount="${n}">${n.toLocaleString('ja-JP')}</button>`).join('')}</div><div class="field"><label for="race-amount">${festival?'馬券代（1人1枚）':'金額'}</label><input id="race-amount" class="input" type="number" min="${MIN_BET}" step="${BET_STEP}" max="${MAX_RACE_BET}" inputmode="numeric" value="${festival?'1000" readonly aria-readonly="true':escapeHTML(draft.amount??RACE_DEFAULT_AMOUNT)}"></div><div class="action-row"><button class="action-btn primary" data-action="race-bet" data-race-id="${card.id}" ${bought||!picked?'disabled':''}>${bought?'祭りの1枚は購入済み':!picked?(type==='trifecta'?'3頭を選ぶと買える':'馬を選ぶと買える'):festival?'1,000 KPで一発勝負':'馬券を買う'}</button></div></div><div id="race-preview">${preview}</div><p class="helper">今週あと ${kp(weeklyLeft)} 買えます（1週間 ${kp(WEEKLY_LIMIT)} まで・月曜0時に戻ります）。</p>${hash?`<p class="helper">結果のハッシュ（締切前に公開）: <span class="mono">${hash.slice(0,16)}…</span></p>`:''}`;
 return `<section class="trade-box race-card ${festival?'race-festival':''}">${festival?`<div class="race-festival-banner">🎆 一枚で億り人杯 🎆<p>倍率？ ゴールまで内緒や。持てる馬券はたった1枚。${festivalExpanded(card.start)?' 16頭立て。事前情報は不確かな噂やで。':''}</p><strong>最大100,000,000 KP</strong></div>`:''}<h3>${escapeHTML(card.name)} · ${clock(card.start)}発走</h3><p class="race-clock"><span>締切まで</span><strong class="led amber" id="race-countdown">--:--</strong></p><p class="race-when">${RESULT_NOTE}</p>${favorites}<details class="rules more race-words"><summary>言葉の説明</summary><dl><dt>単勝・複勝</dt><dd>単勝は1着になる馬を当てる。複勝は${placeSlots(card.size)}着までに入れば当たり。当たりやすいぶん、もらえる額は少ない。</dd><dt>3連単</dt><dd>1着・2着・3着を順番どおりに当てる。</dd><dt>倍率（オッズ）</dt><dd>当たった時に、賭け金の何倍が戻るか。3.1倍に500 KPなら1,550 KP。</dd><dt>人気</dt><dd>勝ちそうと見られている順。1番人気がいちばん倍率が低い。</dd>${festivalExpanded(card.start)?'':'<dt>調子</dt><dd>絶好調・好調・普通・不調・絶不調の順に走りが良い。</dd>'}</dl></details><p class="helper">${CLASSES[card.raceClass].label}（通常1着の賞金 ${kp(PRIZES[0]*CLASSES[card.raceClass].mult)}${OWNED_PRIZE_MULTIPLIERS[card.raceClass]>1?`・馬主馬は ${kp(PRIZES[0]*CLASSES[card.raceClass].mult*OWNED_PRIZE_MULTIPLIERS[card.raceClass])}`:''}） · ${card.size}頭 · コース ${GOINGS[card.going].label} · ${COURSE_M}m</p>${card.event?`<details class="race-event-note"><summary>🌪️ ${escapeHTML(card.event.name)}：${escapeHTML(card.event.effect)}<span class="race-event-toggle">詳しく</span></summary><p class="helper">${escapeHTML(card.event.desc)}<br>${festival?'確定した秘蔵倍率はゴール後に公開します。':'市場オッズは特別ルールの補正を完全には織り込まない。'}</p></details>`:''}${festival&&open.festival?.hash?`<details><summary>配当抽選は購入前に確定しています</summary><code style="overflow-wrap:anywhere">${escapeHTML(open.festival.hash)}</code></details>`:''}${forecast}<table class="race-table"><caption>出る馬一覧と倍率</caption><thead><tr><th>馬（走り方・調子）</th><th>単勝<small>1着</small></th><th>複勝<small>${placeSlots(card.size)}着内</small></th></tr></thead><tbody>${rows}</tbody></table>${form}</section>`;
}

export function ownerPanel(state,now,pendingHorseSale=null,{sample=false,box='normal'}={}){
 const horses=state.horses??[],active=horses.filter(h=>!h.retired_at),retired=horses.filter(h=>h.retired_at);
 const left=exchangeRemaining(state,now,'horse');
 const record=h=>`${h.races}戦 ${h.wins}勝・2着${h.seconds}・3着${h.thirds} · 賞金 ${kp(h.earnings)}`;
 const mine=active.length?active.map(h=>`<div class="history-entry horse-card">${homeIcon('race')}<div><strong>${escapeHTML(h.name)}</strong>${h.nickname?`「${escapeHTML(h.nickname)}」`:''}（${h.gradeLabel} · ${STYLES[h.style].label}）</div><div class="helper">${record(h)} · 引退まであと${h.racesLeft}走</div>${pendingHorseSale===h.id
   ?`<div class="trade-box horse-sale-confirmation" role="group" aria-label="馬の売却確認"><strong>「${escapeHTML(h.name)}」を${kp(h.sellValue)}で売却しますか？</strong><p class="helper">売却すると取り消せません。受け取るKPは確定時の競走成績で計算されます。</p><div class="action-row"><button type="button" class="action-btn" data-action="horse-sell-cancel">キャンセル</button><button type="button" class="action-btn primary" data-action="horse-sell-approve" data-horse="${escapeHTML(h.id)}">売却を確定する（+${kp(h.sellValue)}）</button></div></div>`
   :`<div class="horse-sell-row"><button type="button" class="quiet-btn" data-action="horse-sell" data-horse="${escapeHTML(h.id)}" ${sample?'disabled':''}>売る（${kp(h.sellValue)}）</button></div>`}</div>`).join(''):'';
 const chosen=BOXES.find(b=>b.id===box)??BOXES[0];
 const boxes=`<fieldset class="orders horse-boxes"><legend>箱を選ぶ（出る等級の確率）</legend>${BOXES.map(b=>`<label class="${b===chosen?'on':''}"><input type="radio" name="horse-box" value="${b.id}" ${b===chosen?'checked':''}><i class="box-${b.id}">${homeIcon('race')}</i><span>${b.label}</span><b>${kp(b.price)}</b><small>${b.odds.map((p,i)=>p?`<span>${CLASSES[i].grade} ${p}%</span>`:'').filter(Boolean).join(' ')}</small></label>`).join('')}</fieldset>`;
 const hall=retired.length?`<h3>殿堂</h3>${retired.map(h=>`<div class="history-entry"><div>${h.statue?'🗿 ':''}${escapeHTML(h.name)}${h.nickname?`「${escapeHTML(h.nickname)}」`:''}（${h.gradeLabel}）</div><div class="helper">${record(h)}</div></div>`).join('')}`:'';
 const prize=horses.reduce((n,h)=>n+Number(h.earnings||0),0),wins=horses.reduce((n,h)=>n+Number(h.wins||0),0),best=[...active].sort((a,b)=>b.earnings-a.earnings)[0];
 const board=horses.length===1?'':horses.length?pageBoard({icon:'race',label:'愛馬が稼いだ賞金',aside:`${horses.length}頭の合計`,title:`通算 ${wins}勝`,value:kp(prize),note:best?`いまの稼ぎ頭は${escapeHTML(best.name)}（${kp(best.earnings)}）`:'みんな引退して殿堂入り'}):pageBoard({icon:'race',label:'馬主',title:'自分の馬を持つ',value:kp(BOXES[0].price)+'から',note:'馬は勝手にレースへ出て、3着までに入ると賞金が届く。'});
 return `${board}<div class="asset-card luxury-list"><h2 class="panel-title">馬主${sample?'<em class="sample">見本</em>':''}</h2><p class="helper">持てるのは${MAX_OWNED}頭まで（いま${active.length}頭）。</p>${mine}<h3>新しい馬を迎える</h3>${boxes}<div class="field"><label for="horse-name">馬の名前（1〜12文字）</label><input id="horse-name" class="input" maxlength="12" autocomplete="off"></div><div class="action-row"><button class="action-btn primary" data-action="horse-buy" data-box="${chosen.id}" ${sample?'disabled':''}>${sample?'本番の口座をつなぐと開けられる':`${chosen.label}を${kp(chosen.price)}で開ける`}</button></div><p class="helper">今日あと${left}回（1日${DAILY_EXCHANGES}回、午前0時に戻る）。友人の名前を使う時は、本人の許可を取ってから。</p>${hall}<details class="rules more"><summary>馬主のくわしいルール</summary><p class="helper">通常のボックスは開封まで等級がわかりません。頂上級確定ボックスは頂上級が100%出ます（能力値・脚質・レースの勝敗は保証されません）。馬は自分と同じ等級のレースにランダムに出走し、3着までに入ると賞金が入ります。馬主馬はエリート戦で賞金2倍、頂上決戦で3.5倍（無料の本人名馬は対象外）。20走で必ず元が取れるとは限りません。旧価格で購入した馬の差額は、台帳で重複なく返金します。調子はあなたの直近の遊び（試合・クイズ・通話、どれも同じ）で決まります。${RETIRE_RACES}走で引退して殿堂入り。</p></details></div>`;
}
/** 「…（月1回購入・持てるのは1枚）」: the conditions go on their own small line. */
const detailOf=text=>{const m=/^(.*)（([^（）]{4,})）$/.exec(text);return m?`${m[1]}<small class="terms">${m[2]}</small>`:text;};
const ITEM_ART={title:'fame','ichigeki-goka':'ichigeki','ichigeki-book':'ichigeki','ichigeki-license':'chinchiro','crown-name':'race','roast-post':'joke',convict:'joke','crown-target':'race',statue:'fame',billboard:'race'};
export function luxuryPanel(state,{readonly=false,confirmation=null,now=Date.now()}={}){
 const members=(state.members??[]).filter(m=>m.id!==state.selfUserId),horses=(state.horses??[]);
 const field=(id,label,control)=>`<div class="field"><label for="${id}">${label}</label>${control}</div>`;
 const select=(id,options)=>`<select id="${id}" class="select">${options.map(([v,l])=>`<option value="${escapeHTML(v)}">${escapeHTML(l)}</option>`).join('')}</select>`;
 const groups=[
  ['none','すぐ使える品',''],
  ['title','称号',field('lux-title','付ける称号',select('lux-title',TITLES.map(t=>[t,t])))],
  ['text','冠レース',field('lux-text','レース名','<input id="lux-text" class="input" maxlength="16" autocomplete="off">')],
  ['target','相手を選ぶ品','<p class="helper">相手が煽りレベルを「控えめ」にしていると使えない。</p>'+field('lux-target','相手',select('lux-target',members.map(m=>[m.id,m.name])))],
  ['horse','愛馬の品',field('lux-horse','馬',select('lux-horse',horses.map(h=>[h.id,`${h.name}${h.retired_at?'（引退）':''}`])))],
 ];
 const press=(i,cls)=>{const blocked=!readonly&&state.luxury?.ichigeki?.[i.id]?.blocked;return `<button type="button" class="${cls}" data-action="luxury" data-item="${i.id}" ${readonly?'disabled title="本番KP口座への接続が必要"':blocked?'disabled':''}>${readonly?'本番口座で購入':blocked?escapeHTML(blocked):'買う'}</button>`;};
 const item=i=>{const ticket=state.luxury?.ichigeki?.[i.id];return `<div class="history-entry buy-line with-icon">${homeIcon(ITEM_ART[i.id]??'shop')}<div><strong>${i.label.replace('（','<wbr>（')}</strong> <span class="price">${kp(stockPrice(i.price,state.stockBenefits))}</span>${state.stockBenefits?.percent?' <small>株主優待</small>':''}</div><div class="helper">${detailOf(i.detail)}${ticket?.held?`<br>いま持っている数：${escapeHTML(ticket.held)}`:''}</div>${readonly?'':`<div class="action-row">${press(i,'action-btn')}</div>`}</div>`;};
 const kind=i=>i.needs==='retired'?'horse':groups.some(([id])=>id===i.needs)?i.needs:'none';
 const selected=LUXURY.find(i=>i.id===confirmation?.item);
 let detail=null;
 if(selected&&confirmation?.args){
  if(selected.needs==='target')detail=members.find(m=>m.id===confirmation.args.target)?.name??'未選択';
  else if(selected.needs==='text')detail=confirmation.args.text;
  else if(selected.needs==='title')detail=confirmation.args.title;
  else if(['horse','retired'].includes(selected.needs))detail=horses.find(h=>String(h.id)===String(confirmation.args.horseId))?.name??'未選択';
 }
 const approval=selected&&!readonly?`<div class="luxury-confirmation stock-shock-confirmation" role="group" aria-label="高級品の購入確認">
 <h3>購入の最終確認</h3><p><strong>${escapeHTML(selected.label)}</strong>を <strong>${kp(confirmation.price)}</strong> で購入します。</p>
 ${detail!==null?`<p class="helper">指定内容：${escapeHTML(detail)}</p>`:''}
 <p class="helper">確定すると本番口座からKPが減る。入力内容を変更した場合は、もう一度確認してください。</p>
 <div class="action-row"><button type="button" class="action-btn primary" data-action="luxury-approve">この内容で購入を確定</button><button type="button" class="action-btn" data-action="luxury-cancel">キャンセル</button></div></div>`:'';
 const cards=LUXURY.filter(i=>i.id.startsWith('ichigeki-')),feature=cards.find(i=>!state.luxury?.ichigeki?.[i.id]?.blocked)??cards[0],soon=now<ICHIGEKI_SALE_START,held=state.luxury?.ichigeki?.[feature.id]?.held;
 const board=pageBoard({icon:ITEM_ART[feature.id],label:soon?'まもなく発売':'次の試合で勝負',aside:soon?'12月26日(土) 0:00から':'',title:escapeHTML(feature.label),value:kp(stockPrice(feature.price,state.stockBenefits)),note:detailOf(feature.detail)+(held?`<br>いま持っている数：${escapeHTML(held)}`:''),extra:press(feature,'hero-cta')})+(selected?.id===feature.id?approval:'');
 const items=groups.map(([id,label,input])=>{const goods=LUXURY.filter(i=>kind(i)===id&&i!==feature);return goods.length?`<h3 class="shop-group">${label}</h3>${input}${goods.map(i=>item(i)+(i.id===selected?.id?approval:'')).join('')}`:'';}).join('');
 return `${board}<div class="asset-card luxury-list"><details class="rules more"><summary>一撃札の使い方</summary><ol class="how"><li>ここで札を買う</li><li>VALORANTやユナイトの試合に勝って、KPが入る</li><li>15分以内に、Discordの文字を打つ欄で <b>/ichigeki</b> と打って送る</li><li>出てきた画面で札を選び、丁か半に賭ける。勝てば入ったKPが2倍、負けたら没収</li></ol></details><h2 class="panel-title">ほかの品</h2>${readonly?'<p class="market-disclaimer">商品一覧のプレビューです。本番KP口座に接続すると購入できます。デモKPでは購入できません。</p>':''}<p class="helper">${state.luxury?.title?`あなたの称号:「${escapeHTML(state.luxury.title)}」 · `:''}今日あと${exchangeRemaining(state,Date.now(),'luxury')}回買える（1日${DAILY_EXCHANGES}回、午前0時に戻る）。</p>${items}</div>`;
}
function history(state){
 const bets=(state.raceBets??[]).slice(0,10);
 return `<div class="asset-card"><h2 class="panel-title">自分の馬券</h2>${bets.length?bets.map(b=>`<div class="history-entry"><div>${clock(b.raceId)}発走 · ${Array.isArray(b.horse)?b.horse.join('→')+' 3連単':b.horse+'番 '+BET_TYPES[b.type].label} ${kp(b.amount)}（${b.festival&&b.odds===null?'倍率非公開':odd(b.odds)}）</div><div class="helper">${b.status==='pending'?'結果待ち':b.status==='won'?`的中 +${kp(b.payout)}`:'外れ'}</div></div>`).join(''):'<p class="helper">まだ馬券を買っていません。</p>'}</div>`;
}

const ROAST_LEVELS=[['mild','控えめ','名前のついたレースを作らず、Botの結果投稿もやさしい言葉'],['normal','標準','「◯◯おつかれレース」など、ゆるい冠レースといじり'],['full','全開','「◯◯戦犯レース」など容赦なし。ゲームの腕・負けっぷり・KPの溶かし方・夜ふかしだけが対象']];
export function roastPanel(state){
 const level=state.roastLevel??'mild';
 return `<div class="asset-card"><h2 class="panel-title">煽りレベル</h2><p class="helper">あなたの連敗などで組まれる冠レースの名前と、稼ぎchの結果投稿に使います。いつでも変えられます。</p><div class="segment roast-segment">${ROAST_LEVELS.map(([id,label])=>`<button data-action="roast-level" data-level="${id}" class="${level===id?'active':''}" aria-pressed="${level===id}">${label}</button>`).join('')}</div><p class="helper">${ROAST_LEVELS.find(([id])=>id===level)[2]}</p></div>`;
}
/** The race taking bets leads. The last one leads only while it runs, or when the member saw it or bet on it. */
export const raceStageFirst=(watch,state,seen=0)=>!!watch.runs&&(!watch.finished||seen===watch.card.id||(state.raceBets??[]).some(b=>b.raceId===watch.card.id));
export function raceScreen({state,live,watch,seen=0,open,openOdds,draft,weeklyLeft,tabs,nav}){
 const oddsNote=festivalRace(open?.card?.start)?'祭りは1人1枚、全員1,000 KP。確定倍率はゴール後に公開。':open?.card?.start>=FORM_REFORM_FROM?'オッズは市場の推定値で、真の勝率とは異なります（約5%の調整あり）。':live?'オッズは胴元の取り分なし。':'オッズは胴元の取り分なしで、当たる確率どおり。';
 const note=live?'本番口座のKPで遊ぶ競馬です。15分おきに発走し、発走1分前に締め切ります。着順はサーバーが決め、締切前に公開したハッシュで後から検証できます。'+oddsNote:'デモの競馬です。15分おきに発走し、発走1分前に締め切ります。'+oddsNote+'本番口座のKPは使いません。';
 const first=raceStageFirst(watch,state,seen);
 return `<div class="screen"><header class="topbar"><div class="toprow"><h1 class="title">競馬</h1><span class="badge">${kp(state.cash)}</span></div></header>${tabs}${first?stage(watch,state):''}${betPanel(open,openOdds,draft,state,weeklyLeft)}${first?'':stage(watch,state)}<div class="asset-list">${history(state)}</div><div class="market-disclaimer">${note}</div>${nav}</div>`;
}

// ---- Canvas playback (side-scrolling, broadcast style) ----
const VIEW_M=90;
function horseShape(ctx,x,y,s,phase,[silk,ink],number){
 ctx.save();ctx.translate(x,y);
 ctx.strokeStyle='#3b2414';ctx.lineWidth=Math.max(1.5,s*.12);ctx.lineCap='round';
 const legs=[[.75,0],[.55,Math.PI],[-.55,Math.PI*.5],[-.75,Math.PI*1.5]];
 for(const [lx,off] of legs){const a=Math.sin(phase+off)*.6;ctx.beginPath();ctx.moveTo(lx*s,.15*s);ctx.lineTo(lx*s+Math.sin(a)*.55*s,.15*s+Math.cos(a)*.55*s);ctx.stroke();}
 ctx.fillStyle='#7a4a24';ctx.beginPath();ctx.ellipse(0,0,s*1.05,s*.42,0,0,Math.PI*2);ctx.fill();
 ctx.beginPath();ctx.moveTo(s*.8,-s*.1);ctx.lineTo(s*1.35,-s*.75);ctx.lineTo(s*1.6,-s*.6);ctx.lineTo(s*1.1,0);ctx.closePath();ctx.fill();
 ctx.beginPath();ctx.ellipse(s*1.55,-s*.68,s*.3,s*.16,.5,0,Math.PI*2);ctx.fill();
 ctx.strokeStyle='#2a170b';ctx.beginPath();ctx.moveTo(-s,-s*.05);ctx.quadraticCurveTo(-s*1.5,-s*.1+Math.sin(phase)*s*.15,-s*1.55,s*.35);ctx.stroke();
 ctx.fillStyle='#fff';ctx.fillRect(-s*.45,-s*.3,s*.6,s*.5);
 ctx.fillStyle='#111';ctx.font=`bold ${Math.round(s*.45)}px sans-serif`;ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(String(number),-s*.15,-s*.04);
 ctx.fillStyle=silk;ctx.fillRect(-s*.1,-s*.95,s*.45,s*.6);
 ctx.beginPath();ctx.arc(s*.25,-s*1.08,s*.2,0,Math.PI*2);ctx.fill();
 ctx.strokeStyle=ink==='#fff'?'rgba(255,255,255,.5)':'rgba(0,0,0,.35)';ctx.lineWidth=1;ctx.strokeRect(-s*.1,-s*.95,s*.45,s*.6);
 ctx.restore();
}
export function drawRace(canvas,card,timeline,t,highlight=new Set()){
 const dpr=Math.min(2,globalThis.devicePixelRatio||1),W=canvas.clientWidth||320,H=canvas.clientHeight||240;
 if(canvas.width!==Math.round(W*dpr)||canvas.height!==Math.round(H*dpr)){canvas.width=Math.round(W*dpr);canvas.height=Math.round(H*dpr);}
 const ctx=canvas.getContext('2d');if(!ctx)return;
 ctx.setTransform(dpr,0,0,dpr,0,0);
 const numbers=card.horses.map(h=>h.number),dist=Object.fromEntries(numbers.map(n=>[n,distanceAt(timeline,n,t)]));
 const lead=Math.max(...Object.values(dist));
 const camX=Math.max(-8,Math.min(lead-VIEW_M*.65,COURSE_M+22-VIEW_M*.85)),scale=W/VIEW_M,X=m=>(m-camX)*scale;
 // sky, stands and infield
 const sky=ctx.createLinearGradient(0,0,0,H*.35);sky.addColorStop(0,'#0d2a5c');sky.addColorStop(1,'#3d6fb3');ctx.fillStyle=sky;ctx.fillRect(0,0,W,H);
 ctx.fillStyle='#24456e';for(let i=-1;i<W/60+2;i++){const x=i*60-(camX*scale*.25)%60;ctx.fillRect(x,H*.2,52,H*.12);}
 ctx.fillStyle='#2f7d32';ctx.fillRect(0,H*.32,W,H*.06);
 const top=H*.38,bottom=H-6;
 ctx.fillStyle='#a8743f';ctx.fillRect(0,top,W,bottom-top);
 ctx.fillStyle='rgba(255,255,255,.06)';for(let m=Math.floor(camX/4)*4;m<camX+VIEW_M+4;m+=4)ctx.fillRect(X(m),top,1,bottom-top);
 // rail with posts every 10 m and boards every 200 m
 ctx.fillStyle='#f1f3f5';ctx.fillRect(0,top-5,W,3);
 for(let m=Math.floor(camX/10)*10;m<camX+VIEW_M+10;m+=10)ctx.fillRect(X(m)-1,top-12,2,10);
 ctx.font='bold 11px sans-serif';ctx.textAlign='center';ctx.textBaseline='bottom';
 for(let m=Math.floor(camX/200)*200;m<camX+VIEW_M+200;m+=200)if(m>0&&m<COURSE_M){ctx.fillStyle='#fff';ctx.fillRect(X(m)-24,top-30,48,16);ctx.fillStyle='#111';ctx.fillText(`残り${COURSE_M-m}m`,X(m),top-15);}
 // finish post and start gate
 const fx=X(COURSE_M);
 if(fx>-20&&fx<W+20){ctx.fillStyle='#fff';ctx.fillRect(fx-2,top,4,bottom-top);ctx.fillStyle='#e03131';ctx.fillRect(fx-2,top-40,4,40);ctx.fillStyle='#fff';ctx.fillRect(fx-22,top-56,44,16);ctx.fillStyle='#e03131';ctx.fillText('ゴール',fx,top-41);}
 if(t<2500&&X(0)>-40){ctx.fillStyle='rgba(30,30,40,.85)';ctx.fillRect(X(0)-6,top,10,bottom-top);}
 // horses, far lane first
 const laneH=(bottom-top-10)/card.size,s=Math.max(7,Math.min(16,laneH*.62));
 for(const n of numbers){
  const y=top+8+laneH*(n-.35),x=X(dist[n]);
  if(x<-60||x>W+60)continue;
  ctx.fillStyle='rgba(255,236,200,.35)';for(let k=1;k<=3;k++){if(t>0&&dist[n]<COURSE_M){ctx.beginPath();ctx.arc(x-s*(1.3+k*.6),y+s*.6,s*.18*k,0,Math.PI*2);ctx.fill();}}
  horseShape(ctx,x,y,s,dist[n]/1.1,SILKS[n-1],n);
  const h=timeline.horses[n];
  ctx.textAlign='center';ctx.textBaseline='bottom';ctx.font='bold 12px sans-serif';
  if(h.late&&t<6000){ctx.fillStyle='#ffd43b';ctx.fillText('!?',x,y-s*1.3);}
  else if(highlight.has(n)){ctx.fillStyle='#ffd43b';ctx.fillText('▼',x+s*.2,y-s*1.3);}
 }
 // course map: everyone's position on the whole course
 ctx.fillStyle='rgba(2,8,26,.82)';ctx.fillRect(0,0,W,26);
 ctx.fillStyle='#8b9ab8';ctx.fillRect(12,13,W-24,2);
 ctx.font='10px sans-serif';ctx.textBaseline='middle';ctx.textAlign='right';ctx.fillText('ゴール',W-14,6);
 for(const n of [...numbers].sort((a,b)=>dist[a]-dist[b])){const px=12+(W-24)*Math.min(1,dist[n]/COURSE_M);ctx.fillStyle=SILKS[n-1][0];ctx.beginPath();ctx.arc(px,14,5,0,Math.PI*2);ctx.fill();ctx.fillStyle=SILKS[n-1][1];ctx.font='bold 8px sans-serif';ctx.textAlign='center';ctx.fillText(String(n),px,14.5);}
}
export const raceElapsed=(card,now)=>Math.max(0,Math.min(RUN_MS,now-card.start));
