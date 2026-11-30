// モードB：役の判定・符・点数（Mリーグルール）。
// 切り上げ満貫あり、数え役満なし（三倍満止まり）、役満の複合あり、喰いタンあり。
// 責任払い（包）は対局の進行側（game.js の paoDelta）で扱う（ここでは支払い者を変えない）。
import { KIND_COUNT, isYaochu, isHonor, isTerminal, doraFromIndicator } from './tiles.js?v=web-ed434cb2c7273efb';
import { decompose } from './shanten.js?v=web-ed434cb2c7273efb';

const DRAGONS = [31, 32, 33];
const WINDS = [27, 28, 29, 30];
const GREEN = new Set([19, 20, 21, 23, 25, 32]);

/**
 * @param {object} h
 * @param {number[]} h.counts   手の中の牌（和了牌を含む、副露を除く）の枚数表
 * @param {{type:'chi'|'pon'|'minkan'|'ankan', kind:number}[]} [h.melds] chiのkindは順子の最小の牌
 * @param {number} h.winTile    和了牌の種類
 * @param {boolean} h.tsumo
 * @param {number} h.seatWind   自風（0=東〜3=北）
 * @param {number} h.roundWind  場風（0=東〜3=北）
 * @param {object} [h.flags]    riichi, doubleRiichi, ippatsu, haitei, houtei, rinshan, chankan, tenhou, chiihou
 * @param {number[]} [h.doraIndicators] 表ドラ表示牌の種類
 * @param {number[]} [h.uraIndicators]  裏ドラ表示牌の種類（リーチ時のみ数える）
 * @param {number} [h.reds]     赤5の枚数（副露を含む）
 * @param {number} [h.honba]
 * @returns {null | {han:number, fu:number, yaku:{name:string, han:number}[], yakuman:number, dora:number, points:object, total:number}}
 *   役がなければnull
 */
export function scoreHand(h) {
  const melds = h.melds ?? [];
  const flags = h.flags ?? {};
  const dealer = h.seatWind === 0;
  const menzen = melds.every((m) => m.type === 'ankan');
  const all = h.counts.slice();
  for (const m of melds) {
    if (m.type === 'chi') { all[m.kind]++; all[m.kind + 1]++; all[m.kind + 2]++; } else all[m.kind] += m.type === 'pon' ? 3 : 4;
  }
  let best = null;
  for (const form of decompose(h.counts, melds.length)) {
    for (const cand of evaluateForm(form, h, melds, menzen, all, flags)) {
      if (!cand.yaku.length && !cand.yakuman.length) continue;
      const r = finish(cand, h, all, flags, dealer);
      if (!best || r.total > best.total || (r.total === best.total && r.han > best.han)) best = r;
    }
  }
  return best;
}

function situationYaku(h, menzen, flags) {
  const y = [];
  if (flags.doubleRiichi) y.push(['ダブル立直', 2]); else if (flags.riichi) y.push(['立直', 1]);
  if (flags.ippatsu && (flags.riichi || flags.doubleRiichi)) y.push(['一発', 1]);
  if (h.tsumo && menzen) y.push(['門前清自摸和', 1]);
  if (flags.haitei && h.tsumo) y.push(['海底摸月', 1]);
  if (flags.houtei && !h.tsumo) y.push(['河底撈魚', 1]);
  if (flags.rinshan && h.tsumo) y.push(['嶺上開花', 1]);
  if (flags.chankan && !h.tsumo) y.push(['槍槓', 1]);
  return y;
}

// 和了形1つ（と和了牌の位置の選び方）ごとに、役・符の候補を作る
function evaluateForm(form, h, melds, menzen, all, flags) {
  const kinds = []; for (let k = 0; k < KIND_COUNT; k++) if (all[k]) kinds.push(k);
  const allHonor = kinds.every(isHonor);
  const allTerminal = kinds.every(isTerminal);
  const allYaochu = kinds.every(isYaochu);
  const suits = new Set(kinds.filter((k) => k < 27).map((k) => Math.floor(k / 9)));
  const hasHonor = kinds.some(isHonor);
  const situ = situationYaku(h, menzen, flags);
  const yakumanSitu = [];
  if (flags.tenhou) yakumanSitu.push('天和');
  if (flags.chiihou) yakumanSitu.push('地和');

  const common = (yaku, yakuman) => {
    if (allHonor) yakuman.push('字一色');
    if (allTerminal) yakuman.push('清老頭');
    if (kinds.every((k) => GREEN.has(k))) yakuman.push('緑一色');
    if (!yakuman.length) {
      if (allYaochu && !allHonor && !allTerminal) yaku.push(['混老頭', 2]);
      if (suits.size === 1 && !hasHonor) yaku.push(['清一色', menzen ? 6 : 5]);
      else if (suits.size === 1) yaku.push(['混一色', menzen ? 3 : 2]);
      if (kinds.every((k) => !isYaochu(k))) yaku.push(['断幺九', 1]);
    }
  };

  if (form.type === 'kokushi') {
    return [{ yaku: [], yakuman: ['国士無双', ...yakumanSitu], fu: 0 }];
  }
  if (form.type === 'chiitoi') {
    const yaku = [...situ, ['七対子', 2]];
    const yakuman = [...yakumanSitu];
    common(yaku, yakuman);
    return [{ yaku: yakuman.length ? [] : yaku, yakuman, fu: 25 }];
  }

  // 一般形：和了牌がどの面子/雀頭に入ったかで符と暗刻が変わる
  const placements = [];
  if (form.pair === h.winTile) placements.push({ where: 'pair' });
  form.sets.forEach((s, i) => {
    if (s.type === 'koutsu' && s.kind === h.winTile) placements.push({ where: 'koutsu', i });
    if (s.type === 'shuntsu' && h.winTile >= s.kind && h.winTile <= s.kind + 2) placements.push({ where: 'shuntsu', i });
  });
  const out = [];
  for (const pl of placements) {
    const groups = form.sets.map((s, i) => ({
      type: s.type, kind: s.kind, kan: false,
      open: !h.tsumo && pl.where === 'koutsu' && pl.i === i,
    }));
    for (const m of melds) {
      groups.push({ type: m.type === 'chi' ? 'shuntsu' : 'koutsu', kind: m.kind, kan: m.type.endsWith('kan'), open: m.type !== 'ankan' });
    }
    let wait = 'tanki';
    if (pl.where === 'koutsu') wait = 'shanpon';
    if (pl.where === 'shuntsu') {
      const s = form.sets[pl.i].kind;
      if (h.winTile === s + 1) wait = 'kanchan';
      else if ((h.winTile === s && s % 9 === 6) || (h.winTile === s + 2 && s % 9 === 0)) wait = 'penchan';
      else wait = 'ryanmen';
    }
    const shuntsu = groups.filter((g) => g.type === 'shuntsu');
    const koutsu = groups.filter((g) => g.type === 'koutsu');
    const ankou = koutsu.filter((g) => !g.open).length;
    const kans = groups.filter((g) => g.kan).length;
    const yakuman = [...yakumanSitu];
    const yaku = [...situ];
    const seatK = 27 + h.seatWind, roundK = 27 + h.roundWind;
    const isValuePair = (k) => DRAGONS.includes(k) || k === seatK || k === roundK;

    // 役満
    const dragonSets = koutsu.filter((g) => DRAGONS.includes(g.kind)).length;
    const windSets = koutsu.filter((g) => WINDS.includes(g.kind)).length;
    if (ankou === 4) yakuman.push('四暗刻');
    if (dragonSets === 3) yakuman.push('大三元');
    if (windSets === 4) yakuman.push('大四喜');
    else if (windSets === 3 && WINDS.includes(form.pair)) yakuman.push('小四喜');
    if (kans === 4) yakuman.push('四槓子');
    if (!melds.length && suits.size === 1 && !hasHonor) {
      const s = [...suits][0] * 9;
      const base = [3, 1, 1, 1, 1, 1, 1, 1, 3];
      if (base.every((n, i) => all[s + i] >= n)) yakuman.push('九蓮宝燈');
    }

    // 通常役
    const pinfu = menzen && shuntsu.length === 4 && !isValuePair(form.pair) && wait === 'ryanmen';
    if (pinfu) yaku.push(['平和', 1]);
    if (menzen) {
      const keys = shuntsu.map((g) => g.kind).sort((a, b) => a - b);
      let pairs = 0;
      for (let i = 0; i + 1 < keys.length; i++) if (keys[i] === keys[i + 1]) { pairs++; i++; }
      if (pairs === 2) yaku.push(['二盃口', 3]); else if (pairs === 1) yaku.push(['一盃口', 1]);
    }
    for (const g of koutsu) {
      if (DRAGONS.includes(g.kind)) yaku.push([`役牌 ${['白', '發', '中'][g.kind - 31]}`, 1]);
      if (g.kind === seatK) yaku.push(['自風牌', 1]);
      if (g.kind === roundK) yaku.push(['場風牌', 1]);
    }
    for (let s = 0; s < 3; s++) {
      if ([0, 3, 6].every((n) => shuntsu.some((g) => g.kind === s * 9 + n))) yaku.push(['一気通貫', menzen ? 2 : 1]);
    }
    for (let n = 0; n < 7; n++) {
      if ([0, 1, 2].every((s) => shuntsu.some((g) => g.kind === s * 9 + n))) yaku.push(['三色同順', menzen ? 2 : 1]);
    }
    for (let n = 0; n < 9; n++) {
      if ([0, 1, 2].every((s) => koutsu.some((g) => g.kind === s * 9 + n))) yaku.push(['三色同刻', 2]);
    }
    if (koutsu.length === 4) yaku.push(['対々和', 2]);
    if (ankou === 3) yaku.push(['三暗刻', 2]);
    if (kans === 3) yaku.push(['三槓子', 2]);
    if (dragonSets === 2 && DRAGONS.includes(form.pair)) yaku.push(['小三元', 2]);
    const groupHasYaochu = (g) => g.type === 'koutsu' ? isYaochu(g.kind) : (g.kind % 9 === 0 || g.kind % 9 === 6);
    if (shuntsu.length && groups.every(groupHasYaochu) && isYaochu(form.pair)) {
      if (hasHonor) yaku.push(['混全帯幺九', menzen ? 2 : 1]);
      else yaku.push(['純全帯幺九', menzen ? 3 : 2]);
    }
    common(yaku, yakuman);

    // 符
    let fu = 20;
    if (!pinfu || !h.tsumo) {
      if (menzen && !h.tsumo) fu += 10;
      if (h.tsumo && !pinfu) fu += 2;
      for (const g of koutsu) {
        let f = isYaochu(g.kind) ? 4 : 2;
        if (!g.open) f *= 2;
        if (g.kan) f *= 4;
        fu += f;
      }
      if (DRAGONS.includes(form.pair)) fu += 2;
      if (form.pair === seatK || form.pair === roundK) fu += 2; // 連風牌の対子も2符（公式ルール第6章第3条）
      if (wait === 'kanchan' || wait === 'penchan' || wait === 'tanki') fu += 2;
      fu = Math.max(30, Math.ceil(fu / 10) * 10);
    }
    out.push({ yaku: yakuman.length ? [] : yaku, yakuman, fu });
  }
  return out;
}

function finish(cand, h, all, flags, dealer) {
  const yakuman = cand.yakuman.length;
  let dora = 0, ura = 0;
  if (!yakuman) {
    for (const ind of h.doraIndicators ?? []) dora += all[doraFromIndicator(ind)];
    if (flags.riichi || flags.doubleRiichi) for (const ind of h.uraIndicators ?? []) ura += all[doraFromIndicator(ind)];
  }
  const reds = yakuman ? 0 : h.reds ?? 0;
  const yaku = cand.yaku.map(([name, han]) => ({ name, han }));
  if (dora) yaku.push({ name: 'ドラ', han: dora });
  if (reds) yaku.push({ name: '赤ドラ', han: reds });
  if (ura) yaku.push({ name: '裏ドラ', han: ura });
  const han = yaku.reduce((s, y) => s + y.han, 0);
  const fu = yakuman ? 0 : cand.fu;
  let base;
  if (yakuman) base = 8000 * yakuman;
  else if (han >= 11) base = 6000;
  else if (han >= 8) base = 4000;
  else if (han >= 6) base = 3000;
  else if (han >= 5) base = 2000;
  else {
    base = fu * 2 ** (han + 2);
    if (base >= 1920) base = 2000; // 切り上げ満貫を含む
  }
  const up = (x) => Math.ceil(x / 100) * 100;
  const honba = h.honba ?? 0;
  let points, total;
  if (h.tsumo) {
    if (dealer) {
      const each = up(base * 2) + honba * 100;
      points = { fromEach: each };
      total = each * 3;
    } else {
      const fromDealer = up(base * 2) + honba * 100;
      const fromOthers = up(base) + honba * 100;
      points = { fromDealer, fromOthers };
      total = fromDealer + fromOthers * 2;
    }
  } else {
    total = up(base * (dealer ? 6 : 4)) + honba * 300;
    points = { ron: total };
  }
  return {
    han, fu,
    yaku: yakuman ? cand.yakuman.map((name) => ({ name, han: 13 })) : yaku,
    yakuman,
    dora: dora + reds + ura,
    points, total,
  };
}
