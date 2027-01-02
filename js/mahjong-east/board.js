import {tileSoundOn,announce,announceResult,scoreText,connectTable,startClock,timeoutIndex,voiceOn} from './table-controls.js?v=web-92ff2d919d33f628';
import {taunt,endTaunt,clipOf} from './taunts.js?v=web-92ff2d919d33f628';
import {goalText} from './goal.js?v=web-92ff2d919d33f628';
import {prefs} from './prefs.js?v=web-92ff2d919d33f628';
import {boardStyle} from './board-style.js?v=web-92ff2d919d33f628';
// Adapted from altepop/m-league-manager Mode B (views/modeb.js and assets/style.css).
import { kindOf, isRed, isHonor, toCounts, doraFromIndicator } from './vendor/src/modeb/tiles.js?v=web-92ff2d919d33f628';
import { waits as waitsOf } from './vendor/src/modeb/shanten.js?v=web-92ff2d919d33f628';
import { scoreHand } from './vendor/src/modeb/score.js?v=web-92ff2d919d33f628';
// 牌の顔。FluffyStuff「riichi-mahjong-tiles」（CC0 1.0・パブリックドメイン）のSVGを軽量化して assets/tiles/ に収録。
// 牌の土台（白い面・厚み）はCSSで描き、その上に牌面の画像を重ねる。
const NAMES = ['Man', 'Pin', 'Sou'];
const HONORS = ['Ton', 'Nan', 'Shaa', 'Pei', 'Haku', 'Hatsu', 'Chun'];
const cache = new Map();

/** 種類（0〜33）と赤かどうかから、牌面の画像 */
export function tileFace(kind, red = false) {
  const key = `${kind}${red ? 'r' : ''}`;
  if (cache.has(key)) return cache.get(key);
  const file = kind >= 27 ? HONORS[kind - 27] : `${NAMES[Math.floor(kind / 9)]}${(kind % 9) + 1}${red ? '-Dora' : ''}`;
  const html = `<img src="${new URL(`./tiles/${file}.svg`,import.meta.url).href}" alt="" draggable="false" loading="eager">`;
  cache.set(key, html);
  return html;
}
const WIND = ['東', '南', '西', '北'];
const NUM = '一二三四五六七八九';
const SUIT = ['萬', '筒', '索'];
const HONOR = ['東', '南', '西', '北', '白', '發', '中'];
const STAGE_W = 1280, STAGE_H = 720;
const RIVER_ROT = [0, -90, 180, 90]; // 自分から見た位置（自分・下家・対面・上家）ごとの河の回転
const POS = ['self', 'right', 'top', 'left'];
export function tileHtml(id, { cls = '', attrs = '' } = {}) {
  const k = kindOf(id);
  const red = isRed(id);
  const label = isHonor(k) ? HONOR[k - 27] : `${red ? '赤' : ''}${NUM[k % 9]}${SUIT[Math.floor(k / 9)]}`;
  return `<span class="tile${red ? ' red' : ''} ${cls}" data-k="${k}" ${attrs} aria-label="${label}">${tileFace(k, red)}</span>`;
}
// 種類だけ分かる牌（待ちの表示など）。5は赤でない牌で描く
const kindTile = (k, cls = '') => tileHtml(k * 4 + (k < 27 && k % 9 === 4 ? 1 : 0), { cls });
const kindName = (k) => (isHonor(k) ? HONOR[k - 27] : `${NUM[k % 9]}${SUIT[Math.floor(k / 9)]}`);
function autoAnswer(req,S) {
  const o = req.options;
  if (S.auto.win && o.ron) return { type: 'ron' };
  if (S.auto.win && o.tsumo) return { type: 'tsumo' };
  if (req.type === 'call' && S.auto.noCall && !o.ron) return { type: 'pass' };
  if (req.type !== 'turn' || o.tsumo || req.drawn == null) return null;
  // リーチ後はツモ切りだけ（暗槓ができるときは止めて選ばせる）。1手ずつゆっくり切る
  if (req.view.riichi[req.seat] && o.discard.length === 1 && !o.ankan.length) return { type: 'discard', id: req.drawn };
  if (S.auto.tsumogiri && !o.riichi.length && !o.ankan.length && !o.kakan.length && o.discard.includes(req.drawn) && !S.riichiMode) return { type: 'discard', id: req.drawn };
  return null;
}
function ranksOf(scores) {
  return scores.map((sc, s) => 1 + scores.filter((o, t) => o > sc || (o === sc && t < s)).length);
}

// ---------- 待ち・残り枚数 ----------
function visibleCounts(v) {
  const c = toCounts(v.hand.map(kindOf));
  for (const ds of v.discards) for (const d of ds) if(!d.called)c[kindOf(d.id)]++;
  for (const ms of v.melds) for (const m of ms) for (const id of m.tiles) c[kindOf(id)]++;
  for (const id of v.doraIndicators) c[kindOf(id)]++;
  return c;
}
/** 待ちごとに、ロン・ツモで役があるか（ドラは役に数えない）。リーチ中はリーチが役になる */
function yakuOf(v, counts, k) {
  const melds = v.melds[v.seat].map((m) => ({ type: m.type === 'kakan' ? 'minkan' : m.type, kind: Math.min(...m.tiles.map(kindOf)) }));
  const c = counts.slice();
  c[k]++;
  const base = { counts: c, melds, winTile: k, seatWind: (v.seat - v.dealer + 4) % 4, roundWind: v.round < 4 ? 0 : 1, flags: { riichi: v.riichi[v.seat] } };
  return { ron: !!scoreHand({ ...base, tsumo: false }), tsumo: !!scoreHand({ ...base, tsumo: true }) };
}
// 自分の手牌と副露で4枚とも使い切った牌は待ちに数えない（流局時もテンパイにならない）
const ownWaits = (counts, melds, v) => {
  const own = toCounts(v.melds[v.seat].flatMap((m) => m.tiles.map(kindOf)));
  return waitsOf(counts, melds).filter((k) => counts[k] + own[k] < 4);
};
const waitInfo = (counts, melds, vis, v) => (v ? ownWaits(counts, melds, v) : waitsOf(counts, melds)).map((k) => ({ k, left: Math.max(0, 4 - vis[k]), ...(v ? yakuOf(v, counts, k) : { ron: true, tsumo: true }) }));

const FURITEN_JA = { temp: 'フリテン　アガリ牌が通った。次に自分が捨てるまでロン不可（役なしで見送った時も）', riichi: 'フリテン　リーチ後にアガリ牌を見逃した。この局はツモのみ', discard: 'フリテン　待ちの牌を自分で捨てている。どの待ちもロン不可' };
// Names the player's own discards that cause it: the tile may have been called away or lie far back in the river.
function furitenText(v, list, reason, cut) {
  if (reason !== 'discard') return FURITEN_JA[reason] || 'フリテン';
  const river = v.discards[v.seat];
  const own = list.filter((w) => w.k === cut || river.some((d) => kindOf(d.id) === w.k)).map((w) => kindName(w.k));
  if (!own.length) return FURITEN_JA.discard;
  return `フリテン　${own.join('・')}を自分で捨てている。${list.length > own.length ? list.filter((w) => !own.includes(kindName(w.k))).map((w) => kindName(w.k)).join('・') + 'も' : ''}ロン不可`;
}
// Include called-away discards and the proposed discard, even on a no-yaku wait.
export function discardFuriten(v,list,cut){
  if(v.furiten==='riichi')return 'riichi';
  if(cut==null&&v.furiten==='temp')return 'temp';
  const river=v.discards[v.seat];
  return list.some(w=>w.k===cut||river.some(d=>kindOf(d.id)===w.k))?'discard':null;
}
function waitsHtml(list, { v, cut = null, furiten = null, title = '待ち' } = {}) {
  const total = list.reduce((s, w) => s + w.left, 0);
  const noYaku = list.every((w) => !w.ron && !w.tsumo);
  const ronNone = !noYaku && list.every((w) => !w.ron);
  const yakuTag = noYaku ? '<em class="mb-noyaku">役なし</em>' : ronNone ? '<em class="mb-noyaku soft">ロンは役なし（ツモのみ）</em>' : '';
  const note = (w) => (!w.ron && !w.tsumo ? '<i class="mb-wait-ny">役なし</i>' : !w.ron && !ronNone ? '<i class="mb-wait-ny soft">ツモのみ</i>' : '');
  return `<div class="mb-waits${noYaku ? ' noyaku' : ''}"><div class="mb-waits-head"><b>${title}</b><span>残り<em>${total}</em>枚</span>${yakuTag}${furiten ? `<em class="mb-furiten">${furitenText(v, list, furiten, cut)}</em>` : ''}</div>
    <div class="mb-waits-tiles">${list.map((w) => `<span class="mb-wait">${kindTile(w.k, 'mini')}<small class="${w.left ? '' : 'zero'}">${w.left}</small>${note(w)}</span>`).join('')}</div></div>`;
}

// ---------- 卓の描画（対局と牌譜で共通） ----------
// 画面は手番ごとに描き直すので、演出は経過時間ぶん先から再生する（同じ演出が2回出ないように）
function riverHtml(rel, discards, last, taken = null) {
  const tiles = discards.map((d) => tileHtml(d.id, { cls: `${d.riichi ? 'sideways' : ''}${d.id === taken ? ' taken' : d.called ? ' called' : ''}${d.id === last && !d.called ? ' last' : ''}${d.tsumogiri ? ' tsumogiri' : ''}`, }));
  // Always three rows, six tiles wide. A row that needs more room (a sideways riichi tile, a 19th discard) overlaps its tiles a
  // little, so nothing is ever hidden under the hand, a name plate or the edge of the screen.
  const rows = [[0, 6], [6, 12], [12]].filter(([from]) => from < tiles.length).map(([from, to]) => {
    const row = tiles.slice(from, to), wide = row.length + (discards.slice(from, to).some((d) => d.riichi) ? 1 / 3 : 0);
    return `<div class="mb-river-row" style="--squeeze:${wide > 6 ? ((wide - 6) / (row.length - 1)).toFixed(3) : 0}">${row.join('')}</div>`;
  }).join('');
  return `<div class="mb-river pos-${POS[rel]}" style="--rot:${RIVER_ROT[rel]}deg">${rows}</div>`;
}
// 鳴いた牌は、もらった相手の方向に合わせて横向きに置く（上家＝左、対面＝中、下家＝右）。加槓は横向きの牌に重ね、暗槓は両端を伏せる。
export function meldHtml(m, seat, discards) {
  const back = '<span class="tile back"></span>';
  if (m.type === 'ankan') {
    const ids = m.tiles.slice().sort((a, b) => Number(isRed(b)) - Number(isRed(a)));
    return `<span class="meld" aria-label="暗槓">${back}${tileHtml(ids[0])}${tileHtml(ids[1])}${back}</span>`;
  }
  const taken = m.tiles.find((id) => discards?.[m.from]?.some((d) => d.id === id && d.called));
  if (taken == null) return `<span class="meld">${m.tiles.map((id) => tileHtml(id)).join('')}</span>`;
  // 加槓はポンの3枚（鳴いた牌が3枚目）の後ろに1枚足される
  const added = m.tiles.length === 4 && m.tiles.indexOf(taken) === 2 ? m.tiles[3] : null;
  const rest = m.tiles.filter((id) => id !== taken && id !== added).sort((a, b) => a - b).map((id) => tileHtml(id));
  const side = added == null ? tileHtml(taken, { cls: 'sideways' }) : `<span class="mb-stack">${tileHtml(added, { cls: 'sideways' })}${tileHtml(taken, { cls: 'sideways' })}</span>`;
  const at = [, rest.length, 1, 0][(m.from - seat + 4) % 4];
  rest.splice(at, 0, side);
  return `<span class="meld">${rest.join('')}</span>`;
}
const meldsHtml = (melds, seat, discards) => melds.map((m) => meldHtml(m, seat, discards)).join('');

function backsHtml(n, { drawn = false, gapAt = null, tag = null } = {}) {
  const tiles = Array.from({ length: n }, (_, i) => `${i === gapAt ? '<span class="mb-gap"></span>' : ''}<span class="tile back"></span>`).join('');
  return `<div class="mb-mini-backs" aria-label="手牌${n + (drawn ? 1 : 0)}枚">${tiles}${drawn ? '<span class="tile back mb-drawn-back"></span>' : ''}${tag ? `<em class="mb-dtag ${tag.tsumogiri ? 'tg' : 'td'}">${tag.tsumogiri ? 'ツモ切り' : '手出し'}</em>` : ''}</div>`;
}

function centerHtml({ meSeat, dealer, scores, riichi, acting, roundName, wallLeft, showDiff }) {
  const sides = [0, 1, 2, 3].map((r) => {
    const seat = (meSeat + r) % 4;
    const wind = WIND[(seat - dealer + 4) % 4];
    const val = showDiff && r ? `${scores[seat] - scores[meSeat] > 0 ? '+' : ''}${(scores[seat] - scores[meSeat]).toLocaleString()}` : scores[seat];
    return `<div class="mb-cs pos-${POS[r]}${seat === dealer ? ' dealer' : ''}${seat === acting ? ' active' : ''}"><span class="mb-cw">${wind}</span><b class="${showDiff && r ? 'diff' : ''}">${val}</b>${riichi[seat] ? '<i class="mb-stick" aria-label="リーチ"></i>' : ''}</div>`;
  }).join('');
  const turnBar = acting != null ? `<div class="mb-turnbar pos-${POS[(acting - meSeat + 4) % 4]}"></div>` : '';
  return `<button type="button" class="mb-center" data-diff aria-label="点差の表示を切り替える">${turnBar}<span class="mb-round"><b>${roundName}</b><span class="mb-left">残<em>${wallLeft}</em></span></span>${sides}</button>`;
}

function infoHtml(roundName, honba, kyotaku, dora) {
  const d = [0, 1, 2, 3, 4].map((i) => (dora[i] != null ? tileHtml(dora[i], { cls: 'mini' }) : '<span class="tile back mini"></span>')).join('');
  return `<div class="mb-info"><div class="mb-info-top"><b>${roundName}</b><button type="button" class="mb-dora" data-wall aria-label="ドラ表示・牌山コード">${d}<b>牌山</b></button></div><div class="mb-info-sub"><span><i class="mb-honba-stick"></i>×${honba}</span><span><i class="mb-kyotaku-stick"></i>×${kyotaku}</span></div></div>`;
}

function myHandHtml(v, req,S) {
  const turn = req?.type === 'turn' ? req : null;
  const allowed = new Set(turn ? (S.riichiMode ? turn.options.riichi : turn.options.discard) : []);
  const melds = v.melds[v.seat].length;
  const vis = visibleCounts(v);
  // 自分の番：切るとテンパイになる牌に印を付け、待ちを用意しておく（選ぶ・触れると表示）
  const candWaits = {};
  if (turn) {
    const counts = toCounts(v.hand.map(kindOf));
    for (const id of allowed) {
      const k = kindOf(id);
      if (candWaits[k] !== undefined) continue;
      counts[k]--;
      const w = waitInfo(counts, melds, vis, S.riichiMode ? {...v,riichi:v.riichi.map((x,i)=>i===v.seat||x)} : v);
      counts[k]++;
      candWaits[k] = w.length ? w : null;
    }
  }
  const lastDrawn = turn?.drawn ?? null;
  const doras = new Set(v.doraIndicators.map((id) => doraFromIndicator(kindOf(id))));
  const one = (id) => {
    const k = kindOf(id);
    const can = allowed.has(id);
    // ツモ和了できる場面ではほぼ全ての牌に印が付いて見づらいので、印は出さない
    return tileHtml(id, { cls: `${can ? 'pick' : turn ? 'off' : ''}${can && candWaits[k] && !turn.options.tsumo ? ' tenpai-cand' : ''}${doras.has(k) || isRed(id) ? ' dora' : ''}${S.selected === id ? ' selected' : ''}`, attrs: can ? `role="button" tabindex="0" data-tile="${id}"` : '' });
  };
  const sorted = v.hand.filter((id) => id !== lastDrawn).sort((a, b) => a - b);
  const drawn = lastDrawn != null && v.hand.includes(lastDrawn) ? `<span class="mb-drawn">${one(lastDrawn)}</span>` : '';
  const selK = S.selected != null ? kindOf(S.selected) : null;
  const waitPanels = Object.entries(candWaits).filter(([, w]) => w).map(([k, w]) => `<div class="mb-cand-waits" data-for="${k}" ${Number(k) === selK ? '' : 'hidden'}>${waitsHtml(w, { v, cut: Number(k), furiten: discardFuriten(v,w,Number(k)), title: `${kindName(Number(k))}を切ると` })}</div>`).join('');
  // 相手の番：今の手がテンパイなら待ちと残り枚数を出す
  let now = '';
  if (turn && selK == null && lastDrawn != null) {
    const w = candWaits[kindOf(lastDrawn)];
    if (w && !S.riichiMode) {
      const reason = discardFuriten(v,w);
      if (reason) now = waitsHtml(w,{v,furiten:reason,title:'ツモ前'});
    }
  }
  if (!turn && v.hand.length % 3 === 1) {
    const w = waitInfo(toCounts(v.hand.map(kindOf)), melds, vis, v);
    if (w.length) now = waitsHtml(w, { v, furiten: v.furiten || discardFuriten(v,w), title: 'テンパイ' });
  }
  return `<div class="mb-hand-wrap"><div class="mb-hand">${sorted.map(one).join('')}${drawn}</div></div>
    <div class="mb-my-melds">${meldsHtml(v.melds[v.seat],v.seat,v.discards)}</div>
    <div class="mb-waits-slot">${now}${waitPanels}</div>`;
}

export function newControls(){
 const delay=prefs().delay;
 return {codes:{},alerts:{},frames:[],delay:[700,1800].includes(delay)?delay:1200,auto:{win:false,noCall:false,tsumogiri:false},selected:null,riichiMode:false,diff:false,closed:false};
}

export function autoIndex(req,choices,state){
 const move=autoAnswer(req,state);
 return move?choices.findIndex(a=>a.type===move.type&&a.id===move.id&&!a.riichi):-1;
}

export function boardHtml(q,choices,state,names,title,formal,locked){
 const v=q.view,ranks=ranksOf(v.scores);
 const command=formal?'formal-move':'choose';
 const control=(action,value,text,cls='')=>`<button type="button" class="mb-btn ${cls}" data-cmd="${action}" data-n="${value}">${text}</button>`;
 const options=choices.map((a,i)=>{
  if(a.type==='discard'||state.riichiMode)return '';
  const text={chi:'チー',pon:'ポン',minkan:'明槓',ankan:'暗槓',kakan:'加槓',ron:'ロン',tsumo:'ツモ',pass:state.letGo?'見送る':'パス',tenpai:'テンパイ',noten:'ノーテン'}[a.type];
  const tiles=a.use?.map(id=>tileHtml(id,{cls:'mini'})).join('')??(a.kind!=null?kindTile(a.kind,'mini'):'');
  return control(command,i,text+tiles,['tsumo','ron'].includes(a.type)?'ron big':a.type==='pass'?'skip':'chi');
 }).join('');
 const reach=choices.some(a=>a.riichi)?control('board-reach','',state.riichiMode?'取消':'リーチ','riichi'):'';
 const watching=q.type==='watch',actor=watching||q.type==='call'?q.from:0;
 const auto=watching?-1:autoIndex(q,choices,state);
 const event=watching&&q.tile!=null?v.discards[actor].at(-1):null;
 const number=q.number??state.number;
 const wallCode=state.codes[number];
 const act=q.act??(event?.riichi?'リーチ':null);
 const said=act==='リーチ'&&event?.riichi&&actor?taunt(state,actor,'riichi',number*7+event.id):'';
 if(!locked)announce(state,q,number,clipOf(actor,said));
 // The voice starts with the call itself and runs on into the result.
 if(!locked&&q.end&&state.announced!==q.end.number){state.announced=q.end.number;void announceResult(q.end,endTaunt(state,q.end));}
 // 手出しは一拍、ツモ切りは早め、リーチと和了は間を取る
 const beat=!watching?0:q.end?Math.max(1500,state.delay*1.3):act==='リーチ'?state.delay*1.3:q.act?Math.max(900,state.delay*.9):!event?state.delay*.65:event.tsumogiri?state.delay*.8:state.delay;
 const spent=state.onstage===q&&watching?performance.now()-state.stagedAt:0;
 const pace=Math.round(spent>50?Math.max(50,beat-spent):beat);
 const clock=watching||locked?null:startClock(state,number);
 const countdown=clock?`<div class="decision" data-start="${clock.start}" data-bank="${clock.bank}" data-fallback="${timeoutIndex(q,choices)}" aria-label="持ち時間"><b>5</b><span>＋</span><em>${Math.ceil(clock.bank/1000)}</em></div>`:'';
 const hint=q.act?`<span class="throw-label">${q.act==='流局'?'流局':names[actor]+'　'+q.act+(q.target!=null?tileHtml(q.target,{cls:'mini'})+'（'+names[q.source]+'から）':'')}</span>`:locked&&(watching||state.retrying)?`<span class="throw-label waiting" role="status">${state.retrying?'AIの応答を待っています。自動で再確認中…':'相手が考えています…'}</span>`:watching?`<span class="throw-label">${names[actor]}　${event?(event.riichi?'リーチ・':'')+(event.tsumogiri?'ツモ切り':'手出し')+tileHtml(event.id,{cls:'mini'}):'思考中…'}</span>`:locked?'確認中…':state.letGo?'アガリを見送る？　もう一度押すと見送り':state.riichiMode?'リーチする牌を選択':q.type==='call'?tileHtml(q.tile,{cls:'mini'}):state.selected!=null?'もう一度タップ（か上へスワイプ）で切る':choices.some(a=>a.type==='discard')?'あなたの番。切る牌をタップ':'あなたの番';
 const toggles=Object.entries({win:'自動和了',noCall:'鳴きなし',tsumogiri:'ツモ切り'}).map(([key,name])=>
  `<button class="mb-auto ${state.auto[key]?'on':''}" data-cmd="board-auto" data-n="${key}" aria-pressed="${state.auto[key]}"><i></i>${name}</button>`).join('');
 const roundName=WIND[Math.floor(v.round/4)] + NUM[v.round%4]+'局';
 const hands=myHandHtml(v,q,state).replace('class="mb-hand"','class="mb-hand mahjong-hand"').replace(/data-tile="(\d+)"/g,(_,id)=>{
  const i=choices.findIndex(a=>a.type==='discard'&&a.id===Number(id)&&!!a.riichi===state.riichiMode);
  if(i<0)return 'aria-disabled="true"';
  return `data-tile="${id}" data-cmd="${formal?'formal-tile':'board-tile'}" data-n="${i}" aria-pressed="${state.selected===Number(id)}"`;
 });
 // 選んだ牌と同じ牌を、河・副露・ドラ表示で示す
 const same=state.selected!=null&&!watching?`<style>${['.mb-river','.mb-opp-melds','.mb-my-melds','.mb-dora'].map(x=>x+' .tile[data-k="'+kindOf(state.selected)+'"]').join(',')}{opacity:1;box-shadow:0 0 0 4px #4fd1ff}</style>`:'';
 return `<east-board data-pace="${locked?0:pace}" data-move="${command}" data-auto="${locked?-1:auto}" ${locked?'data-locked':''}>
 <div class="frame" style="visibility:hidden"><section class="mb-stage" aria-label="鬼神卓">
 ${same}<div class="mb-felt"></div>${infoHtml(roundName,+v.honba,+v.kyotaku,v.doraIndicators)}
 <div class="mb-exit"><button type="button" data-tile-sound aria-pressed="${tileSoundOn()}">牌音 ${tileSoundOn()?'ON':'OFF'}</button><button type="button" data-voice aria-pressed="${voiceOn()}">声 ${voiceOn()?'ON':'OFF'}</button><button data-cmd="board-speed" aria-label="打牌速度を変更">${state.delay===1800?'ゆっくり':state.delay===700?'速め':'標準'} ${state.delay/1000}秒</button><button data-cmd="board-close">中断</button></div>
 ${centerHtml({meSeat:0,dealer:v.dealer,scores:v.scores.map(Number),riichi:v.riichi,acting:locked&&watching&&!q.act?(actor+1)%4:actor,roundName,wallLeft:+v.wallLeft,showDiff:state.diff})}
 ${v.discards.map((ds,i)=>riverHtml(i,ds,(watching||q.type==='call')&&q.from===i?q.tile:q.end&&q.source===i?q.target:null,q.act&&!q.end&&q.source===i?q.target:null)).join('')}
 ${act&&!(locked&&q.act)?`<div class="mb-shout pos-${POS[act==='流局'?0:actor]}${q.end?' end':''}" aria-hidden="true">${act}${said?`<small>${said}</small>`:''}</div>`:''}
 ${[1,2,3].map(i=>`<div class="mb-opp pos-${POS[i]}"><div class="mb-plate"><span class="mb-plate-name"><b>${names[i]}</b>${v.discards[i].length?`<small class="origin ${v.discards[i].at(-1).tsumogiri?'drawn':''}">${v.discards[i].at(-1).tsumogiri?'ツモ切り':'手出し'}</small>`:''}</span><span class="mb-plate-rank r${ranks[i]}">${ranks[i]}位</span>${v.riichi[i]?'<i class="mb-plate-riichi">リーチ</i>':''}</div>${backsHtml(13-3*v.melds[i].length)}<div class="mb-opp-melds${v.melds[i].length>2?' many':''}">${meldsHtml(v.melds[i],i,v.discards)}</div></div>`).join('')}
 <div class="mb-my-rank r${ranks[0]}">${ranks[0]}位</div><div class="mb-autos">${toggles}</div>
 ${state.finalRound!=null&&v.round===state.finalRound?`<div class="mb-goal"><b>オーラス</b>${goalText(v).split('　').map(x=>`<span>${x}</span>`).join('')}</div>`:''}
 ${countdown}<small class="table-name">${title}</small><div class="mb-me ${watching?'':'active'}">${hands}</div>
 <div class="mb-actions">${hint?`<div class="mb-hint">${hint}</div>`:''}<div class="mb-btns">${options}${reach}</div></div>
 </section></div>${wallDialog(wallCode,state.alerts[number])}</east-board>`;
}

// Switches that never play a tile. They act on the press itself: the table is redrawn every moment, and a redraw between
// press and release would swallow the click.
const SETTINGS=['board-auto','board-speed','board-diff'];
if(globalThis.customElements&&!customElements.get('east-board')){
 customElements.define('east-board',class extends HTMLElement{
  connectedCallback(){
   queueMicrotask(()=>{
    if(!this.isConnected||this.shadowRoot)return;
    const root=this.attachShadow({mode:'open'});
    const style=document.createElement('style');
    style.textContent=boardStyle;
    root.append(style,...this.childNodes);
    const frame=root.querySelector('.frame'),stage=root.querySelector('.mb-stage');
    if(!stage)return;
    if(this.showPopover){this.popover='manual';this.showPopover();}
    const fit=()=>{
     const w=frame.clientWidth,h=frame.clientHeight;
     if(!w||!h)return;
     const portrait=h>w,sw=portrait?900:STAGE_W,sh=portrait?Math.max(1200,h/w*900):STAGE_H;
     const scale=Math.min(w/sw,h/sh);
     frame.classList.toggle('mb-portrait',portrait);frame.classList.toggle('mb-tall',portrait&&sh>=1600);
     stage.style.cssText=`width:${sw}px;height:${sh}px;left:${(w-sw*scale)/2}px;top:${(h-sh*scale)/2}px;transform:scale(${scale});--mb-center-top:${portrait?Math.max(440,(sh-288)/2-40):186}px`;
     frame.style.visibility='visible';
    };
    fit();
    this.observer=new ResizeObserver(()=>{cancelAnimationFrame(this.frame);this.frame=requestAnimationFrame(fit);});this.observer.observe(frame);
    const send=(cmd,n='')=>{
     if(!this.isConnected||(this.hasAttribute('data-locked')&&!['board-close',...SETTINGS].includes(cmd)))return;
     clearTimeout(this.timer);
     // Preserve casino routing, including its screen and account checks.
     const b=document.createElement('button');b.type='button';b.hidden=true;
     b.dataset.action='mahjong-'+cmd;b.dataset.mahjongChoice=n;
     this.append(b);b.click();b.remove();
    };
    root.addEventListener('click',e=>{
     e.stopPropagation();
     const b=e.target.closest('[data-cmd],[data-diff]'),cmd=b&&(b.dataset.cmd||'board-diff');
     // detail 0 is the keyboard; a pointer already switched it on the press.
     if(b&&!(SETTINGS.includes(cmd)&&e.detail))send(cmd,b.dataset.n);
    });
    root.addEventListener('pointerdown',e=>{
     const b=e.target.closest('[data-cmd],[data-diff]'),cmd=b&&(b.dataset.cmd||'board-diff');
     if(b&&e.isPrimary&&!e.button&&SETTINGS.includes(cmd))send(cmd,b.dataset.n);
    });
    root.addEventListener('keydown',e=>{
     if(e.target.matches('[data-tile]')&&['Enter',' '].includes(e.key)){e.preventDefault();e.target.click();}
    });
    let drag;
    root.addEventListener('pointerdown',e=>{
     const el=e.target.closest('[data-tile]');
     if(!el||!e.isPrimary)return;
     drag={el,x:e.clientX,y:e.clientY,id:e.pointerId};el.setPointerCapture(e.pointerId);
    });
    root.addEventListener('pointermove',e=>{
     if(drag?.id!==e.pointerId)return;
     const up=drag.y-e.clientY;
     if(up>8)drag.el.style.transform='translateY(-'+Math.min(160,up*stage.offsetWidth/stage.getBoundingClientRect().width)+'px)';
    });
    const end=e=>{
     if(drag?.id!==e.pointerId)return;
     const {el,x,y}=drag;drag=null;el.style.transform='';
     if(e.type==='pointerup'&&y-e.clientY>45&&Math.abs(e.clientX-x)<y-e.clientY)send(this.dataset.move,el.dataset.n);
    };
    root.addEventListener('pointerup',end);root.addEventListener('pointercancel',end);
    // A short press also holds the redraw back, or the click on e.g. 中断 would be lost.
    let pressed=0;
    root.addEventListener('pointerdown',()=>{pressed=performance.now();});
    for(const type of ['pointerup','pointercancel'])root.addEventListener(type,()=>{pressed=0;});
    connectTable(this,root,send,()=>!!drag||(pressed>0&&performance.now()-pressed<1500));
   });
  }
  disconnectedCallback(){clearInterval(this.clockTimer);cancelAnimationFrame(this.frame);clearTimeout(this.timer);this.observer?.disconnect();}
 });
}

const limitName=r=>r.yakuman?(r.yakuman>1?Number(r.yakuman)+'倍役満':'役満'):r.han>=11?'三倍満':r.han>=8?'倍満':r.han>=6?'跳満':r.han>=5||r.fu*2**(r.han+2)>=1920?'満貫':'';
// 流局：テンパイの手だけ開く。待ちは、自分で4枚使い切った牌を除く
function drawnHands(r,names,melds){
 if(!r.tenpai.some(Boolean))return '<p class="mb-noten">全員ノーテン</p>';
 return `<div class="mb-drawn-hands">${r.tenpai.map((t,i)=>{
  if(!t)return `<div class="mb-drawn-row"><b>${names[i]}</b><span>ノーテン</span></div>`;
  if(!r.hands?.[i])return `<div class="mb-drawn-row"><b>${names[i]}</b><span>テンパイ</span></div>`;
  const hand=toCounts(r.hands[i].map(kindOf)),open=toCounts(r.handMelds[i].flatMap(m=>m.tiles.map(kindOf)));
  const waits=waitsOf(hand,r.handMelds[i].length).filter(k=>hand[k]+open[k]<4);
  return `<div class="mb-drawn-row"><b>${names[i]}</b><div class="mb-drawn-tiles">${r.hands[i].map(id=>tileHtml(id)).join('')}${melds(r.handMelds[i])}</div><span class="mb-drawn-waits">待ち${waits.map(k=>kindTile(k,'mini')).join('')}</span></div>`;
 }).join('')}</div>`;
}
export function resultBoard(r,names,done,escape,state={}){
 const review=state.review,said=endTaunt(state,r);
 if(state.announced!==r.number){
  state.announced=r.number;
  void announceResult(r,said);
 }
 const spoken=scoreText(r);
 const title=r.tenpai?'流局':(r.tsumo?'ツモ':'ロン')+'　'+names[r.winner]+(r.tsumo?'':'　放銃 '+names[r.loser]);
 const plainMelds=ms=>ms.map((m)=>`<span class="meld">${m.tiles.map((id)=>tileHtml(id)).join('')}</span>`).join('');
 if(state.resultOf!==r.number){state.resultOf=r.number;state.resultAt=performance.now();}
 // A redraw goes on where the list was instead of counting the yaku again.
 const ago=((performance.now()-state.resultAt)/1000).toFixed(2);
 const row=(label,ids)=>ids?.length?`<span>${label}</span>${ids.map(id=>tileHtml(id,{cls:'mini'})).join('')}`:'';
 const body=r.tenpai?drawnHands(r,names,plainMelds):`<div class="mb-res-hand">${r.tiles.map(id=>tileHtml(id)).join('')}<span class="mb-drawn">${tileHtml(r.winTile,{cls:'focus'})}</span>${plainMelds(r.melds)}</div>
 ${r.dora?`<div class="mb-res-dora">${row('ドラ表示',r.dora)}${row('裏ドラ表示',r.ura)}</div>`:''}
 <div class="mb-res-body" style="--n:${r.yaku.length}"><ul class="mb-yaku">${r.yaku.map((y,i)=>`<li style="--i:${i}"><span>${escape(y)}</span>${r.worth?`<b>${r.yakuman?'役満':Number(r.worth[i])+'翻'}</b>`:''}</li>`).join('')}</ul>
 <div class="mb-res-score"><span class="mb-res-han">${r.yakuman?'':Number(r.han)+'翻 '+(r.fu?Number(r.fu)+'符':'')}</span>${limitName(r)?`<b class="mb-limit">${limitName(r)}</b>`:''}${r.total?`<span class="mb-res-pts">${Number(r.total).toLocaleString()}<small>点</small></span>`:''}</div></div>`;
 return `<east-board data-auto="-1"><div class="frame" style="visibility:hidden"><section class="mb-stage"><div class="mb-felt"></div>
 <div class="mb-result-bg"><div class="mb-result" style="--ago:${ago}s" role="dialog" aria-label="局の結果">
 <div class="mb-res-title me"><b>${title}</b></div><p class="mb-res-sub">${WIND[Math.floor(r.round/4)]}${NUM[r.round%4]}局　${+r.honba}本場${spoken?'　'+spoken:''}</p>
 ${body}
 <div class="mb-deltas">${r.delta.map((d,i)=>`<div class="mb-delta me"><span>${names[i]}</span><b class="${d>0?'plus':'minus'}">${d>0?'+':''}${Number(d).toLocaleString()}</b></div>`).join('')}</div>
 ${review?`<button class="mb-btn proof-result" data-wall>牌山を確認　${proofStatus(review)}</button>`:''}
 <div class="mb-res-foot">${said?`<p class="mb-taunt"><b>${names[said.seat]}</b><span>「${said.line}」</span></p>`:''}<button type="button" class="mb-btn ron mb-next" data-cmd="board-next">${done?'最終結果へ':'次の局へ'}</button></div>
 </div></div></section></div>${wallDialog(review?.code,state.alerts?.[r.number],review)}</east-board>`;
}

function proofStatus(review){
 return !review.code?'事前記録なし':review.code===review.actual?'一致':'不一致';
}
function wallDialog(code,changed,review){
 const valid=value=>/^[a-f0-9]{64}$/.test(value);
 const show=(a,b)=>review.order.slice(a,b).map(id=>tileHtml(id,{cls:'mini'})).join('');
 return `<dialog class="wall-check" aria-label="牌山コード">
 <button type="button" data-dismiss>閉じる</button>
 <h2>牌山コード</h2>
 ${changed?'<strong>注意　局の途中でコードが変わりました</strong>':''}
 ${valid(code)?`<small>事前に記録した SHA-256</small><code>${code}</code><button data-copy>コードをコピー</button>`:'事前コードを取得できませんでした。'}
 ${review?`<h3>照合結果　${proofStatus(review)}</h3>
 <small>公開牌山から再計算した SHA-256</small><code>${valid(review.actual)?review.actual:'計算不可'}</code>
 <details><summary>牌山136枚を順に見る</summary>
 ${[[0,52,'配牌'],[52,122,'ツモ順（未使用分を含む）'],[122,126,'嶺上牌'],[126,131,'ドラ表示牌'],[131,136,'裏ドラ表示牌']].map(([a,b,label])=>`<h4>${label}</h4><div class="wall-tiles">${show(a,b)}</div>`).join('')}
 <p>牌IDを順に1バイトずつ並べた136バイトのSHA-256です。</p>
 <code>${review.order.map(n=>n.toString(16).padStart(2,'0')).join('')}</code></details>`:
 '<p>この局の牌山136枚の並びを記録したコードです。局終了後、結果画面で牌山を公開し、同じコードになるか照合します。</p>'}
 <p>一致は事前のコードと公開した並びが対応することを示します。抽選の偏りや配牌処理の正しさまでは判定できません。</p>
 <h3>鬼神卓ボイス試聴</h3>
 ${voiceOn()?`<p>2本場の発声を聴き比べる</p><select data-phrase aria-label="試聴する発声"><option value="tsumo1000to1200">親ツモ　1000オールは、1200オール</option><option value="child2">子ツモ　1000・2000は、1200・2200</option><option value="ron2">ロン　3900は、4500</option><option value="iro">Irodori 試作　1000オールは、1200オール</option></select><p>試聴中は対局が一時停止します。</p>
 <div class="voice-compare">${['あなた','松本等しい','元ダイヤVDK','ゆうやギー'].map((name,i)=>`<b>${name}</b><button type="button" aria-label="${name}の点数を試聴" data-sample="${i}">▶ 点数</button>${i===2?`<button type="button" aria-label="${name}の煽りを試聴" data-sample="${i}" data-kind="line">▶ 煽り</button>`:'<span></span>'}`).join('')}</div>`:'卓で声をONにしてください'}
 <p>合成音声　VOICEVOX Nemo（あなた 男声2・松本等しい 男声3・ゆうやギー 女声2）<br>元ダイヤVDKと比較用の親ツモ　Irodori-TTS v5 Small</p>
 </dialog>`;
}
