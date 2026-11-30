// 点数計算の純粋関数群。ポイントは誤差を避けるため内部では 0.1pt 単位の整数（tenths）で扱う。
import { RULES_2026_27 } from './rules.js?v=web-227c57a2b6d9be82';

export const RANK_BONUS = RULES_2026_27.game.uma;

/**
 * 半荘の最終持ち点（席順4人）から順位・順位点・ポイントを算出する。
 * 同点は順位点を分け合う（Mリーグ規定）。
 * @param {number[]} points 4人の最終持ち点（合計は start*4 であること。供託は精算済み）
 */
export function scoreHanchan(points, rules = RULES_2026_27.game) {
  if (!Array.isArray(points) || points.length !== 4 || !points.every(Number.isInteger)) throw new Error('Four integer point totals required');
  if (points.reduce((a, b) => a + b, 0) !== rules.startPoints * 4) throw new Error('Total points must equal 100000 (unsettled riichi deposits cannot be ignored)');
  const ranked = points.map((p, index) => ({ index, points: p })).sort((a, b) => b.points - a.points || a.index - b.index);
  for (let i = 0; i < 4;) {
    let j = i + 1;
    while (j < 4 && ranked[j].points === ranked[i].points) j++;
    // 同点は順位点を分け合う。割り切れない端数は起家に近い席が大きい方を取る（公式ルール第6章第2条）
    const n = j - i;
    const totalTenths = rules.uma.slice(i, j).reduce((a, b) => a + b, 0) * 10;
    const base = Math.floor(totalTenths / n);
    const rem = totalTenths - base * n;
    const tied = ranked.slice(i, j).sort((a, b) => a.index - b.index);
    tied.forEach((r, t) => {
      const bonusTenths = base + (t < rem ? 1 : 0);
      r.rank = i + 1;
      r.bonus = bonusTenths / 10;
      r.tenths = Math.round((r.points - rules.returnPoints) / 100 + bonusTenths);
      r.pt = r.tenths / 10;
    });
    i = j;
  }
  return ranked.sort((a, b) => a.index - b.index);
}

/** 50%持越し（+0.05 の端数処理）。tenths 単位。例: 1001→501, -1001→-500 */
export function carryHalfTenths(tenths) {
  if (!Number.isInteger(tenths)) throw new Error('tenths must be integer');
  return Math.floor((tenths + 1) / 2);
}

export const fmtPt = (tenths) => {
  const v = tenths / 10;
  return `${v > 0 ? '+' : v < 0 ? '▲' : '±'}${Math.abs(v).toFixed(1)}`;
};

const ceil100 = (x) => Math.ceil(x / 100) * 100;

/**
 * 基本点（符×2^(翻+2)、満貫以上は定額）。切り上げ満貫対応。
 * 公式ルール：役満以外は三倍満が上限（数え役満なし）、役満の複合あり。
 * @param {number} yakuman 役満の数（0=役満でない）
 */
export function basePoints(han, fu, { kiriageMangan = true } = {}, yakuman = 0) {
  if (yakuman > 0) return 8000 * yakuman;
  if (han >= 11) return 6000;
  if (han >= 8) return 4000;
  if (han >= 6) return 3000;
  if (han >= 5) return 2000;
  const b = fu * 2 ** (han + 2);
  if (b >= 2000) return 2000;
  if (kiriageMangan && b >= 1920) return 2000;
  return b;
}

export function limitName(han, fu, opts, yakuman = 0) {
  const b = basePoints(han, fu, opts, yakuman);
  if (b >= 16000) return `${yakuman}倍役満`;
  if (b >= 8000) return '役満';
  if (b >= 6000) return '三倍満';
  if (b >= 4000) return '倍満';
  if (b >= 3000) return '跳満';
  if (b >= 2000) return '満貫';
  return null;
}

/**
 * 和了時の支払い（本場込み、供託は別途）。
 * @returns {{total:number, payments:{from:number, amount:number}[]}}
 */
export function winPayments({ han, fu, winner, dealer, tsumo, loser, honba = 0, yakuman = 0, rules = RULES_2026_27.game }) {
  const b = basePoints(han, fu, rules, yakuman);
  const isDealer = winner === dealer;
  const payments = [];
  if (!tsumo) {
    const amount = ceil100(b * (isDealer ? 6 : 4)) + honba * rules.honbaValue;
    payments.push({ from: loser, amount });
  } else {
    const hb = honba * (rules.honbaValue / 3);
    for (let s = 0; s < 4; s++) {
      if (s === winner) continue;
      let amount;
      if (isDealer) amount = ceil100(b * 2);
      else amount = ceil100(b * (s === dealer ? 2 : 1));
      payments.push({ from: s, amount: amount + hb });
    }
  }
  return { total: payments.reduce((a, p) => a + p.amount, 0), payments };
}

/**
 * 終局時に残った供託をトップに加算。同点トップは1000点ごとに分け（2名 500・500、3名 400・300・300、
 * 4名 250ずつ＝4名は公式に例示がなく暫定）、2000点以上は等倍する（2000点を3名なら 800・600・600）。
 * 大きい取り分は起家に近い席。公式ルール「Mリーグの公式戦ルール」
 * @returns {number[]} 各席への加算
 */
const KYOTAKU_SPLIT_PER_1000 = { 1: [1000], 2: [500, 500], 3: [400, 300, 300], 4: [250, 250, 250, 250] };
export function leftoverKyotakuShares(points, kyotaku) {
  const add = [0, 0, 0, 0];
  if (kyotaku <= 0) return add;
  const max = Math.max(...points);
  const tops = [0, 1, 2, 3].filter((s) => points[s] === max); // 席番号0が起家
  const pattern = KYOTAKU_SPLIT_PER_1000[tops.length];
  tops.forEach((s, t) => { add[s] = pattern[t] * kyotaku / 1000; });
  return add;
}

/** 流局時のノーテン罰符（合計3000点） */
export function notenPayments(tenpai, rules = RULES_2026_27.game) {
  const n = tenpai.filter(Boolean).length;
  const delta = [0, 0, 0, 0];
  if (n === 0 || n === 4) return delta;
  const receive = rules.notenPenaltyTotal / n;
  const pay = rules.notenPenaltyTotal / (4 - n);
  for (let s = 0; s < 4; s++) delta[s] = tenpai[s] ? receive : -pay;
  return delta;
}
