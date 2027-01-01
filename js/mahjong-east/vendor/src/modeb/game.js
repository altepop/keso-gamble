import { postRiichiSafeDiscards } from './public-safety.js?v=web-a4362cba8ccd5d6b';
// モードB：半荘の進行（Mリーグルール）。画面とAIからは独立したジェネレーター。
// 判断が必要なところで {type:'turn'|'call'|'draw', seat, options, view} をyieldし、選んだ行動をnext()で受け取る。
// viewには自分の手牌と公開情報だけを入れる（他家の手牌と山は渡さない）。
// カンドラは全てのカンで即時にめくる（公式ルール第4章第5条）。搶槓されたカンではめくらない。
// リーチ後の暗槓は、面子構成が変わらないときだけ（同条）。責任払い（包）は第8章どおり（大三元・大四喜・四槓子）。
import { buildWall, deal } from './wall.js?v=web-a4362cba8ccd5d6b';
import { kindOf, isRed, toCounts } from './tiles.js?v=web-a4362cba8ccd5d6b';
import { shanten, waits, decompose } from './shanten.js?v=web-a4362cba8ccd5d6b';
import { scoreHand } from './score.js?v=web-a4362cba8ccd5d6b';
import { scoreHanchan, leftoverKyotakuShares, notenPayments } from '../engine/scoring.js?v=web-a4362cba8ccd5d6b';
import { deriveSeed } from '../engine/rng.js?v=web-a4362cba8ccd5d6b';

export const ROUND_NAMES = ['東1局', '東2局', '東3局', '東4局', '南1局', '南2局', '南3局', '南4局'];
const LIVE = 122;
const DRAGONS = [31, 32, 33];
const WINDS = [27, 28, 29, 30];

export function newHanchan(seed) {
  return { seed, scores: [25000, 25000, 25000, 25000], round: 0, honba: 0, kyotaku: 0, log: [], result: null };
}

const countsOfIds = (ids) => toCounts(ids.map(kindOf));
const wallLeft = (r) => LIVE - r.next - r.kans;
const meldTiles = (m) => m.tiles;

/**
 * テンパイと認める待ち。自分の手牌と副露で4枚とも使い切った牌は除く（公式ルール第3章第11条）。
 * フリテンの判定には使わない（あちらは「アガリ形を構成できる牌」で見る）。
 * g.legacyRules は、この規則より前に始まった対局の棋譜を同じ進み方で復元するときだけ立つ。
 */
function readyWaits(g, counts, melds) {
  const list = waits(counts, melds.length);
  if (g.legacyRules) return list;
  const own = countsOfIds(melds.flatMap(meldTiles));
  return list.filter((k) => counts[k] + own[k] < 4);
}

/** 喰い替えになる牌の種類（公式ルール第7章第2条）：鳴いた牌そのものと、チーなら反対側の牌 */
export function swapKinds(type, use, k) {
  const forbid = new Set([k]);
  if (type === 'chi') {
    const lo = Math.min(k, ...use.map(kindOf));
    if (k === lo && lo % 9 <= 5) forbid.add(lo + 3);
    if (k === lo + 2 && lo % 9 >= 1) forbid.add(lo - 1);
  }
  return forbid;
}

function newRound(g) {
  const dealer = g.round % 4;
  const wall = g.wallForRound ? g.wallForRound(g.log.length) : buildWall(deriveSeed(g.seed, 'modeb', g.log.length));
  const { hands, next } = deal(wall, dealer);
  return {
    dealer, wall, next, kans: 0, rinshanUsed: 0, doraShown: 1,
    hands, melds: [[], [], [], []], discards: [[], [], [], []],
    riichi: [null, null, null, null], tempFuriten: [false, false, false, false],
    pao: [null, null, null, null], // 責任払い：{ by: 鳴かせた席, yaku: 役満の名前 }
    kuikae: [new Set(), new Set(), new Set(), new Set()],
    noCallsYet: true, drawsTaken: [0, 0, 0, 0],
    // 牌譜：局の開始時点と、その後の出来事を順に残す（終局後の振り返り用）
    start: { round: g.round, honba: g.honba, kyotaku: g.kyotaku, dealer, scores: g.scores.slice(), hands: hands.map((h) => h.slice()), dora: wall.doraIndicators[0] },
    events: [],
  };
}

/** そのプレイヤーに見えてよい情報だけ */
export function viewFor(g, r, seat) {
  return {
    seat,
    round: g.round, roundName: ROUND_NAMES[g.round], honba: g.honba, kyotaku: g.kyotaku,
    dealer: r.dealer, scores: g.scores.slice(),
    hand: r.hands[seat].slice().sort((a, b) => a - b),
    melds: r.melds.map((ms) => ms.map((m) => ({ type: m.type, tiles: m.tiles.slice(), from: m.from }))),
    discards: r.discards.map((ds) => ds.map((d) => ({ ...d }))),
    riichi: r.riichi.map(Boolean),
    postRiichiSafe: postRiichiSafeDiscards(r.events),
    doraIndicators: r.wall.doraIndicators.slice(0, r.doraShown),
    wallLeft: wallLeft(r),
    // 自分のフリテンの状態（自分にだけ分かる情報）：riichi＝リーチ後の見逃し、temp＝同巡内、discard＝自分の捨て牌に待ち
    furiten: furitenKind(r, seat),
  };
}

// The same 13-tile hand is examined for calls, passes, and replay frames.
// Cache only the wait shape; river and temporary flags change between calls.
const roundWaits = new WeakMap();
function winningKinds(r, seat) {
  let cache = roundWaits.get(r);
  if (!cache) { cache = []; roundWaits.set(r, cache); }
  const hand = r.hands[seat], melds = r.melds[seat].length;
  const key = melds + ':' + hand.join(',');
  if (cache[seat]?.key !== key)
    cache[seat] = { key, kinds: new Set(waits(countsOfIds(hand), melds)) };
  return cache[seat].kinds;
}

export function furitenKind(r, seat) {
  if (r.riichi[seat]?.furiten) return 'riichi';
  if (r.hands[seat].length % 3 === 1) {
    const w = winningKinds(r, seat);
    if (r.discards[seat].some(d => w.has(kindOf(d.id)))) return 'discard';
  }
  return r.tempFuriten[seat] ? 'temp' : null;
}

function draw(r, seat) {
  const id = r.wall.live[r.next++];
  r.hands[seat].push(id);
  r.drawsTaken[seat]++;
  r.events.push({ t: 'draw', s: seat, id });
  return id;
}

function drawRinshan(r, seat) {
  const id = r.wall.rinshan[r.rinshanUsed++];
  r.hands[seat].push(id);
  r.events.push({ t: 'draw', s: seat, id, rinshan: true });
  return id;
}

function takeIds(hand, kind, n) {
  // 赤5を優先して使う（ドラを残すため）
  const ids = hand.filter((id) => kindOf(id) === kind).sort((a, b) => Number(isRed(b)) - Number(isRed(a)));
  return ids.length >= n ? ids.slice(0, n) : null;
}

function removeIds(hand, ids) {
  for (const id of ids) hand.splice(hand.indexOf(id), 1);
}

function scoreFor(g, r, seat, winId, { tsumo, rinshan = false, chankan = false }) {
  const hand = tsumo ? r.hands[seat] : [...r.hands[seat], winId];
  const melds = r.melds[seat];
  const counts = countsOfIds(hand);
  if (shanten(counts, melds.length) !== -1) return null;
  const all = [...hand, ...melds.flatMap(meldTiles)];
  const rr = r.riichi[seat];
  const left = wallLeft(r);
  const first = r.noCallsYet && r.drawsTaken[seat] === 1 && r.discards[seat].length === 0;
  const seatWind = (seat - r.dealer + 4) % 4;
  return scoreHand({
    counts,
    melds: melds.map((m) => ({ type: m.type, kind: m.kind })),
    winTile: kindOf(winId), tsumo,
    seatWind, roundWind: g.round < 4 ? 0 : 1,
    flags: {
      riichi: Boolean(rr) && !rr.double, doubleRiichi: Boolean(rr?.double), ippatsu: Boolean(rr?.ippatsu),
      haitei: tsumo && !rinshan && left === 0, houtei: !tsumo && left === 0,
      rinshan: tsumo && rinshan, chankan,
      tenhou: tsumo && first && seatWind === 0, chiihou: tsumo && first && seatWind !== 0,
    },
    doraIndicators: r.wall.doraIndicators.slice(0, r.doraShown).map(kindOf),
    uraIndicators: r.wall.uraIndicators.slice(0, r.doraShown).map(kindOf),
    reds: all.filter(isRed).length,
    honba: g.honba,
  });
}



/**
 * リーチ後の暗槓ができるか（公式ルール：面子構成の変わらない暗槓なら可能。役の増減は問わない）。
 * hand13：ツモ前の13枚（種類ごとの枚数）、kind：ツモった牌の種類、melds：副露の数。
 * 待ちが変わらず、どの和了形でもその牌が刻子として使われているときだけ認める。
 */
export function riichiAnkanOk(hand13, kind, melds) {
  if (hand13[kind] !== 3) return false;
  const before = waits(hand13, melds);
  const rest = hand13.slice();
  rest[kind] = 0;
  const after = waits(rest, melds + 1);
  if (!before.length || before.length !== after.length || before.some((w, i) => w !== after[i])) return false;
  return before.every((w) => {
    const c = hand13.slice();
    c[w]++;
    return decompose(c, melds).every((f) => f.type === 'standard' && f.pair !== kind && f.sets.some((x) => x.type === 'koutsu' && x.kind === kind));
  });
}

/** 鳴いた直後に責任払い（包）が生じるか。melds は鳴いた後の副露（暗槓を含む） */
export function paoAfterCall(melds, type, kind) {
  const sets = (list) => melds.filter((m) => m.type !== 'chi' && list.includes(m.kind)).length;
  if (DRAGONS.includes(kind) && sets(DRAGONS) === 3) return '大三元';
  if (WINDS.includes(kind) && sets(WINDS) === 4) return '大四喜';
  if (type === 'minkan' && melds.filter((m) => m.type === 'minkan' || m.type === 'ankan').length === 4) return '四槓子';
  return null;
}

/**
 * 責任払いのときの支払い（公式ルール第8章）。ツモは鳴かせた者が全額、他家の放銃は折半。積み棒は鳴かせた者が払う。
 * ダブル役満以上は、包の役満1つ分と積み棒を鳴かせた者が払い、残りは通常どおり。
 */
export function paoDelta({ winner, loser, by, dealer, yakuman, honba }) {
  const delta = [0, 0, 0, 0];
  const unit = winner === dealer ? 48000 : 32000;
  const hb = honba * 300;
  const pay = (s, x) => { delta[s] -= x; delta[winner] += x; };
  const rest = (yakuman - 1) * unit;
  if (loser == null) {
    pay(by, unit + hb);
    for (let s = 0; s < 4; s++) {
      if (s === winner || !rest) continue;
      pay(s, winner === dealer ? rest / 3 : s === dealer ? rest / 2 : rest / 4);
    }
  } else if (loser === by) {
    pay(by, yakuman * unit + hb);
  } else {
    pay(by, unit / 2 + hb);
    pay(loser, unit / 2 + rest);
  }
  return delta;
}

function turnOptions(g, r, seat, drawn, rinshan) {
  const hand = r.hands[seat];
  const o = { discard: [], riichi: [], ankan: [], kakan: [], tsumo: null };
  if (drawn != null) o.tsumo = scoreFor(g, r, seat, drawn, { tsumo: true, rinshan });
  if (r.riichi[seat]) {
    o.discard = [drawn];
    const k = kindOf(drawn);
    const before = countsOfIds(hand);
    before[k]--;
    if (wallLeft(r) > 0 && r.kans < 4 && riichiAnkanOk(before, k, r.melds[seat].length)) o.ankan.push(k);
    return o;
  }
  const forbid = r.kuikae[seat];
  o.discard = hand.filter((id) => !forbid.has(kindOf(id)));
  if (!o.discard.length) o.discard = hand.slice();
  const counts = countsOfIds(hand);
  const menzen = r.melds[seat].every((m) => m.type === 'ankan');
  if (drawn != null && menzen && wallLeft(r) > 0) {
    for (const id of hand) {
      counts[kindOf(id)]--;
      if (shanten(counts, r.melds[seat].length) === 0 && readyWaits(g, counts, r.melds[seat]).length) o.riichi.push(id);
      counts[kindOf(id)]++;
    }
  }
  if (drawn != null && wallLeft(r) > 0 && r.kans < 4) {
    for (let k = 0; k < 34; k++) if (counts[k] === 4) o.ankan.push(k);
    for (const m of r.melds[seat]) if (m.type === 'pon' && counts[m.kind]) o.kakan.push(m.kind);
  }
  return o;
}

function callOptions(g, r, seat, id, from, { chankan = false } = {}) {
  const o = {};
  const k = kindOf(id);
  if (!furitenKind(r, seat)) {
    const s = scoreFor(g, r, seat, id, { tsumo: false, chankan });
    if (s) o.ron = s;
  }
  if (!chankan && !r.riichi[seat] && wallLeft(r) > 0) {
    const hand = r.hands[seat];
    // 鳴いた後に喰い替えの牌しか残らない鳴きはできない
    const canCut = (type, use) => {
      if (g.legacyRules) return true;
      const forbid = swapKinds(type, use, k);
      return hand.some((x) => !use.includes(x) && !forbid.has(kindOf(x)));
    };
    const pon = takeIds(hand, k, 2);
    if (pon && canCut('pon', pon)) o.pon = pon;
    const kan = takeIds(hand, k, 3);
    if (kan && r.kans < 4) o.minkan = kan;
    if ((from + 1) % 4 === seat && k < 27) {
      const n = k % 9, base = k - n;
      const pairs = [[-2, -1], [-1, 1], [1, 2]].filter(([a, b]) => n + a >= 0 && n + b <= 8);
      const chi = [];
      for (const [a, b] of pairs) {
        const x = takeIds(hand, base + n + a, 1), y = takeIds(hand, base + n + b, 1);
        if (x && y && canCut('chi', [x[0], y[0]])) chi.push([x[0], y[0]]);
      }
      if (chi.length) o.chi = chi;
    }
  }
  return Object.keys(o).length ? o : null;
}

function check(cond, msg) { if (!cond) throw new Error(`不正な行動：${msg}`); }

function settleWin(g, r, seat, loser, score, winId) {
  let delta = [0, 0, 0, 0];
  const pao = r.pao[seat] && score.yakuman && score.yaku.some((y) => y.name === r.pao[seat].yaku) ? r.pao[seat] : null;
  if (pao) delta = paoDelta({ winner: seat, loser, by: pao.by, dealer: r.dealer, yakuman: score.yakuman, honba: g.honba });
  else if (loser == null) {
    if (seat === r.dealer) for (let s = 0; s < 4; s++) { if (s !== seat) { delta[s] -= score.points.fromEach; delta[seat] += score.points.fromEach; } }
    else for (let s = 0; s < 4; s++) {
      if (s === seat) continue;
      const pay = s === r.dealer ? score.points.fromDealer : score.points.fromOthers;
      delta[s] -= pay; delta[seat] += pay;
    }
  } else { delta[loser] -= score.total; delta[seat] += score.total; }
  delta[seat] += g.kyotaku * 1000;
  g.kyotaku = 0;
  for (let s = 0; s < 4; s++) g.scores[s] += delta[s];
  const renchan = seat === r.dealer;
  const res = { type: 'win', round: g.round, honba: g.honba, winner: seat, loser, tsumo: loser == null, winTile: winId, score, delta, pao, hand: r.hands[seat].slice(), melds: r.melds[seat], ura: r.riichi[seat] ? r.wall.uraIndicators.slice(0, r.doraShown) : [], start: r.start, events: r.events, doraIndicators: r.wall.doraIndicators.slice(0, r.doraShown) };
  g.honba = renchan ? g.honba + 1 : 0;
  if (!renchan) g.round++;
  return res;
}

function* exhaustiveDraw(g, r) {
  const tenpai = [false, false, false, false];
  for (let s = 0; s < 4; s++) {
    const c = countsOfIds(r.hands[s]);
    if (shanten(c, r.melds[s].length) !== 0 || !readyWaits(g, c, r.melds[s]).length) continue;
    // リーチ者はテンパイ宣言のみ。他はノーテン宣言もできる
    if (r.riichi[s]) { tenpai[s] = true; continue; }
    const a = yield { type: 'draw', seat: s, options: { tenpai: true, noten: true }, view: viewFor(g, r, s) };
    tenpai[s] = a?.type !== 'noten';
  }
  const delta = notenPayments(tenpai);
  for (let s = 0; s < 4; s++) g.scores[s] += delta[s];
  const renchan = tenpai[r.dealer];
  // 流局時にテンパイを宣言した手は公開される（ノーテンの手は伏せたまま）
  const res = { type: 'draw', round: g.round, honba: g.honba, tenpai, delta, hands: tenpai.map((t, s) => (t ? r.hands[s].slice() : null)), melds: r.melds.map((ms) => ms.map((m) => ({ type: m.type, tiles: m.tiles.slice() }))), start: r.start, events: r.events, doraIndicators: r.wall.doraIndicators.slice(0, r.doraShown) };
  g.honba++;
  if (!renchan) g.round++;
  return res;
}

function applyKan(r, seat, type, kind, extra) {
  const hand = r.hands[seat];
  if (type === 'ankan') {
    const ids = takeIds(hand, kind, 4);
    removeIds(hand, ids);
    r.melds[seat].push({ type, kind, tiles: ids, from: seat });
  } else if (type === 'kakan') {
    const m = r.melds[seat].find((x) => x.type === 'pon' && x.kind === kind);
    const id = takeIds(hand, kind, 1)[0];
    removeIds(hand, [id]);
    m.type = 'minkan';
    m.tiles.push(id);
  } else {
    removeIds(hand, extra.use);
    r.melds[seat].push({ type: 'minkan', kind, tiles: [...extra.use, extra.id], from: extra.from });
  }
  r.kans++;
  r.doraShown = Math.min(5, r.doraShown + 1);
  const m = r.melds[seat][r.melds[seat].length - 1];
  const meld = type === 'kakan' ? r.melds[seat].find((x) => x.kind === kind && x.type === 'minkan') : m;
  r.events.push({ t: 'kan', s: seat, type, tiles: meld.tiles.slice(), from: meld.from });
  r.events.push({ t: 'dora', id: r.wall.doraIndicators[r.doraShown - 1] });
  r.noCallsYet = false;
  for (const rr of r.riichi) if (rr) rr.ippatsu = false;
}

/** 1局を進める。戻り値は局の結果 */
export function* playRound(g) {
  const r = newRound(g);
  g.current = r; // 画面がいつでも自分の席のviewを作れるように、進行中の局を置く
  let seat = r.dealer;
  let drawn = draw(r, seat);
  let rinshan = false;
  for (;;) {
    const opts = turnOptions(g, r, seat, drawn, rinshan);
    let act;
    // リーチ後もツモ切りを1手ずつ見せられるよう、判断の要求は毎回出す（選べるのはツモ切りかツモ和了だけ）
    act = yield { type: 'turn', seat, options: opts, drawn, view: viewFor(g, r, seat) };
    check(act && act.type, '行動がない');

    if (act.type === 'tsumo') {
      check(opts.tsumo, 'ツモ和了できない');
      return settleWin(g, r, seat, null, opts.tsumo, drawn);
    }
    if (act.type === 'ankan' || act.type === 'kakan') {
      check(opts[act.type].includes(act.kind), 'カンできない');
      if (act.type === 'kakan') {
        const id = takeIds(r.hands[seat], act.kind, 1)[0];
        for (let k = 1; k <= 3; k++) {
          const s = (seat + k) % 4;
          const o = callOptions(g, r, s, id, seat, { chankan: true });
          if (!o) continue;
          const a = yield { type: 'call', seat: s, tile: id, from: seat, chankan: true, options: o, view: viewFor(g, r, s) };
          if (a?.type === 'ron') return settleWin(g, r, s, seat, o.ron, id);
          r.tempFuriten[s] = true;
          if (r.riichi[s]) r.riichi[s].furiten = true;
        }
      }
      applyKan(r, seat, act.type, act.kind);
      drawn = drawRinshan(r, seat);
      rinshan = true;
      continue;
    }

    check(act.type === 'discard' && opts.discard.includes(act.id), '切れない牌');
    const declare = Boolean(act.riichi);
    if (declare) check(opts.riichi.includes(act.id), 'リーチできない');
    const id = act.id;
    removeIds(r.hands[seat], [id]);
    const firstDiscard = r.discards[seat].length === 0;
    r.discards[seat].push({ id, riichi: declare, called: false, tsumogiri: id === drawn });
    r.events.push({ t: 'discard', s: seat, id, riichi: declare, tsumogiri: id === drawn });
    r.tempFuriten[seat] = false;
    r.kuikae[seat] = new Set();
    if (r.riichi[seat]) r.riichi[seat].ippatsu = false;
    rinshan = false;

    // 他家の反応
    const claims = [];
    const k = kindOf(id);
    for (let d = 1; d <= 3; d++) {
      const s = (seat + d) % 4;
      const o = callOptions(g, r, s, id, seat);
      let a = { type: 'pass' };
      if (o) a = (yield { type: 'call', seat: s, tile: id, from: seat, options: o, view: viewFor(g, r, s) }) ?? { type: 'pass' };
      if (a.type !== 'pass') check(o && o[a.type], '鳴けない');
      if (a.type !== 'ron' && winningKinds(r, s).has(k)) {
        r.tempFuriten[s] = true;
        if (r.riichi[s]) r.riichi[s].furiten = true;
      }
      if (a.type !== 'pass') claims.push({ seat: s, d, ...a, o });
    }
    const ron = claims.find((c) => c.type === 'ron'); // 頭ハネ：放銃者から近い順
    if (ron) return settleWin(g, r, ron.seat, seat, ron.o.ron, id);

    if (declare) {
      g.scores[seat] -= 1000;
      r.events.push({ t: 'riichi', s: seat });
      g.kyotaku++;
      r.riichi[seat] = { ippatsu: true, double: firstDiscard && r.noCallsYet, furiten: false };
    }
    const call = claims.find((c) => c.type === 'pon' || c.type === 'minkan') ?? claims.find((c) => c.type === 'chi');
    if (call) {
      r.discards[seat][r.discards[seat].length - 1].called = true;
      r.noCallsYet = false;
      for (const rr of r.riichi) if (rr) rr.ippatsu = false;
      const s = call.seat;
      if (call.type === 'minkan') {
        applyKan(r, s, 'minkan', k, { use: call.o.minkan, id, from: seat });
        const py = paoAfterCall(r.melds[s], 'minkan', k);
        if (py && !r.pao[s]) r.pao[s] = { by: seat, yaku: py };
        seat = s;
        drawn = drawRinshan(r, s);
        rinshan = true;
        continue;
      }
      const use = call.type === 'pon' ? call.o.pon : call.use;
      if (call.type === 'chi') check(call.o.chi.some((p) => p[0] === use?.[0] && p[1] === use?.[1]), 'チーの組み合わせ');
      removeIds(r.hands[s], use);
      const kinds = [...use.map(kindOf), k].sort((a, b) => a - b);
      r.melds[s].push({ type: call.type, kind: kinds[0], tiles: [...use, id], from: seat });
      r.events.push({ t: 'call', s, type: call.type, tiles: [...use, id], from: seat, id });
      const py = call.type === 'pon' ? paoAfterCall(r.melds[s], 'pon', k) : null;
      if (py && !r.pao[s]) r.pao[s] = { by: seat, yaku: py };
      r.kuikae[s] = swapKinds(call.type, use, k);
      seat = s;
      drawn = null;
      continue;
    }

    if (wallLeft(r) === 0) return yield* exhaustiveDraw(g, r);
    seat = (seat + 1) % 4;
    drawn = draw(r, seat);
  }
}

/** 半荘を最後まで進める。終局時に残った供託をトップへ渡し、順位点を付ける */
export function* playHanchan(g) {
  while (g.round < 8) g.log.push(yield* playRound(g));
  const add = leftoverKyotakuShares(g.scores, g.kyotaku * 1000);
  for (let s = 0; s < 4; s++) g.scores[s] += add[s];
  g.kyotaku = 0;
  g.result = scoreHanchan(g.scores);
  return g.result;
}

/** 4人分の判断関数で半荘を最後まで進める（AI同士の検証・テスト用） */
export function runHanchan(seed, agents) {
  const g = newHanchan(seed);
  const it = playHanchan(g);
  let step = it.next();
  while (!step.done) step = it.next(agents[step.value.seat](step.value));
  return g;
}
