// 開発用mjai境界。Mortalの実装/モデルをimportせず、公開プロトコルだけを扱う。
import { kindOf, isRed } from '../../src/modeb/tiles.js';

const HONORS = ['E', 'S', 'W', 'N', 'P', 'F', 'C'];
const check = (ok, msg) => { if (!ok) throw new Error(msg); };
export function tileToMjai(id) {
  check(Number.isInteger(id) && id >= 0 && id < 136, 'invalid physical tile');
  const k = kindOf(id);
  return k >= 27 ? HONORS[k - 27] : `${k % 9 + 1}${'mps'[Math.floor(k / 9)]}${isRed(id) ? 'r' : ''}`;
}
const sameTiles = (a, b) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());

/** 完了局ではなく、判断直前までの履歴。自分の配牌/ツモ以外は必ずマスクする。 */
export function roundToMjai(start, history, seat) {
  check(Number.isInteger(seat) && seat >= 0 && seat < 4, 'invalid seat');
  check(start.hands?.length === 4 && start.hands.every(h => h.length === 13), 'invalid starting hands');
  check(start.round >= 0 && start.round < 8 && start.dealer === start.round % 4, 'unsupported round');
  const out = [{ type: 'start_game' }, {
    type: 'start_kyoku', bakaze: start.round < 4 ? 'E' : 'S', kyoku: start.round % 4 + 1,
    honba: start.honba, kyotaku: start.kyotaku, oya: start.dealer,
    scores: start.scores.slice(), dora_marker: tileToMjai(start.dora),
    tehais: start.hands.map((h, s) => s === seat ? h.map(tileToMjai) : Array(13).fill('?')),
  }];
  for (const e of history) {
    if (e.t === 'draw') out.push({ type: 'tsumo', actor: e.s, pai: e.s === seat ? tileToMjai(e.id) : '?' });
    else if (e.t === 'discard') {
      if (e.riichi) out.push({ type: 'reach', actor: e.s });
      out.push({ type: 'dahai', actor: e.s, pai: tileToMjai(e.id), tsumogiri: Boolean(e.tsumogiri) });
    } else if (e.t === 'riichi') out.push({ type: 'reach_accepted', actor: e.s });
    else if (e.t === 'call') {
      check(e.type === 'chi' || e.type === 'pon', 'unsupported call');
      check(e.tiles.includes(e.id), 'called tile missing');
      out.push({ type: e.type, actor: e.s, target: e.from, pai: tileToMjai(e.id), consumed: e.tiles.filter(id => id !== e.id).map(tileToMjai) });
    } else if (e.t === 'kan') {
      if (e.type === 'ankan') out.push({ type: 'ankan', actor: e.s, consumed: e.tiles.map(tileToMjai) });
      else if (e.type === 'kakan') out.push({ type: 'kakan', actor: e.s, pai: tileToMjai(e.tiles.at(-1)), consumed: e.tiles.slice(0, -1).map(tileToMjai) });
      else if (e.type === 'minkan') out.push({ type: 'daiminkan', actor: e.s, target: e.from, pai: tileToMjai(e.tiles.at(-1)), consumed: e.tiles.slice(0, -1).map(tileToMjai) });
      else throw new Error('unsupported kan');
    } else if (e.t === 'dora') out.push({ type: 'dora', dora_marker: tileToMjai(e.id) });
    else throw new Error(`unsupported event ${e.t}`);
  }
  // 過去の選択は観測だけ。最終イベントの判断だけを問い合わせ、古い回答を混ぜない。
  return out.map((e, i) => ({ ...e, can_act: i === out.length - 1 }));
}

/** 保存するケースには他家の配牌/隠れたツモ/山/未公開ドラを一切含めない。 */
export function makeComparisonCase(round, req, id) {
  check(req.seat === req.view.seat, 'seat mismatch');
  // コピーした履歴が、この要求の手牌/点棒に対応するかを確認する。
  const hand = round.start.hands[req.seat].slice(), scores = round.start.scores.slice();
  let kyotaku = round.start.kyotaku;
  const remove = ids => { for (const tile of ids) { const i = hand.indexOf(tile); check(i >= 0, 'history consumes absent tile'); hand.splice(i, 1); } };
  for (const e of round.events) {
    if (e.t === 'riichi') { scores[e.s] -= 1000; kyotaku++; }
    if (e.s !== req.seat) continue;
    if (e.t === 'draw') hand.push(e.id);
    if (e.t === 'discard') remove([e.id]);
    if (e.t === 'call') remove(e.tiles.filter(id => id !== e.id));
    if (e.t === 'kan') remove(e.type === 'ankan' ? e.tiles : e.type === 'kakan' ? e.tiles.slice(-1) : e.tiles.slice(0, -1));
  }
  check(sameTiles(hand, req.view.hand), 'request/history hand mismatch');
  check(sameTiles(scores.map((n, i) => `${i}:${n}`), req.view.scores.map((n, i) => `${i}:${n}`)) && kyotaku === req.view.kyotaku, 'request/history scores mismatch');
  check(round.start.round === req.view.round && round.start.honba === req.view.honba && round.start.dealer === req.view.dealer, 'request/history round mismatch');
  const mjai = roundToMjai(round.start, round.events, req.seat);
  const o = req.options;
  const request = JSON.parse(JSON.stringify({ ...req, options: {
    ...o, ...(Object.hasOwn(o, 'ron') ? { ron: Boolean(o.ron) } : {}),
    ...(Object.hasOwn(o, 'tsumo') ? { tsumo: Boolean(o.tsumo) } : {}),
  } }));
  const reason = req.type === 'draw' ? 'noten-declaration-not-supported'
    : req.chankan ? 'pending-kakan-not-in-event-log'
    : req.type === 'turn' && req.view.riichi[req.seat] && o.ankan.length ? 'riichi-ankan-rule-difference'
    : req.type === 'turn' && o.riichi.length && (req.view.wallLeft < 4 || req.view.scores[req.seat] < 1000) ? 'riichi-eligibility-rule-difference'
    : null;
  return { id, seat: req.seat, request, mjai, unsupported: reason };
}

/** mjaiの回答を現行エンジンの合法な回答へ。非法回答は代替せず失敗させる。 */
export function responseToAction(req, response, { afterReach = false } = {}) {
  const { options: o, view: v, seat } = req;
  check(response && typeof response.type === 'string', 'missing action');
  if (response.type !== 'none') check(response.actor === seat, 'wrong actor');
  if (response.type === 'reach') {
    check(!afterReach && req.type === 'turn' && o.riichi.length, 'illegal reach');
    return { type: 'reach' }; // その後の打牌を別途問い合わせる。
  }
  if (response.type === 'none') {
    check(!afterReach && req.type === 'call', 'illegal pass');
    return { type: 'pass' };
  }
  if (response.type === 'dahai') {
    check(req.type === 'turn' && typeof response.tsumogiri === 'boolean', 'illegal discard');
    let ids = (afterReach ? o.riichi : o.discard).filter(id => tileToMjai(id) === response.pai);
    ids = ids.filter(id => (id === req.drawn) === response.tsumogiri);
    check(ids.length, 'tile/tsumogiri not legal');
    return { type: 'discard', id: ids[0], ...(afterReach ? { riichi: true } : {}) };
  }
  if (response.type === 'hora') {
    check(!afterReach, 'hora after reach');
    if (req.type === 'turn') { check(o.tsumo && response.target === seat, 'illegal tsumo'); return { type: 'tsumo' }; }
    check(req.type === 'call' && o.ron && response.target === req.from, 'illegal ron');
    return { type: 'ron' };
  }
  if (response.type === 'ankan' || response.type === 'kakan') {
    const type = response.type;
    check(!afterReach && req.type === 'turn', 'illegal kan');
    for (const k of o[type]) {
      const held = v.hand.filter(id => kindOf(id) === k).map(tileToMjai);
      const meld = v.melds[seat].find(m => m.type === 'pon' && kindOf(m.tiles[0]) === k);
      if (type === 'ankan' && held.length === 4 && sameTiles(held, response.consumed ?? [])) return { type, kind: k };
      if (type === 'kakan' && held.includes(response.pai) && meld && sameTiles(meld.tiles.map(tileToMjai), response.consumed ?? [])) return { type, kind: k };
    }
    throw new Error('kan tiles not legal');
  }
  const type = response.type === 'daiminkan' ? 'minkan' : response.type;
  check(!afterReach && req.type === 'call' && ['chi', 'pon', 'minkan'].includes(type), 'unsupported response');
  check(response.target === req.from && response.pai === tileToMjai(req.tile), 'wrong called tile/target');
  const choices = type === 'chi' ? o.chi : o[type] ? [o[type]] : [];
  const use = choices.find(ids => sameTiles(ids.map(tileToMjai), response.consumed ?? []));
  check(use, 'consumed tiles not legal');
  return type === 'chi' ? { type, use: use.slice() } : { type };
}

/** 実物IDの同種同色の差はまとめるが、手出し/ツモ切り、赤、リーチ、チーの形は区別。 */
export function actionKey(req, a) {
  if (a.type === 'discard') return JSON.stringify([a.type, tileToMjai(a.id), a.id === req.drawn, Boolean(a.riichi)]);
  if (a.type === 'chi') return JSON.stringify([a.type, a.use.map(tileToMjai).sort()]);
  if (a.type === 'ankan' || a.type === 'kakan') return JSON.stringify([a.type, a.kind]);
  return JSON.stringify([a.type]);
}
