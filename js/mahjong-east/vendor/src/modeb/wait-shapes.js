// 公開情報だけから待ち形の必要条件を検査する。
import {kindOf,toCounts,isHonor,isYaochu} from './tiles.js?v=web-952d6077da774e06';

/** 鳴かれた捨て牌を副露と二重に数えない（同じ実物IDは1枚）。 */
export function visibleCounts(v) {
  const ids = new Set([...v.hand, ...v.discards.flat().map((d) => d.id), ...v.melds.flat(2).flatMap((m) => m.tiles), ...v.doraIndicators]);
  return toCounts([...ids].map(kindOf));
}

// 国士の単独待ちは、その牌を相手が1枚も持っていなくても成立する。
// 公開枚数で他の么九牌/雀頭が不可能な場合だけ除外する。
export function kokushiPossible(v, k, s, visible) {
  if (!isYaochu(k) || v.melds[s].length) return false;
  const orphans = [0,8,9,17,18,26,27,28,29,30,31,32,33];
  return orphans.every(t => t === k || visible[t] < 4) && orphans.some(t => t !== k && visible[t] <= 2);
}

/** 未見牌と相手の河から成立し得る局所的な待ち形を数える。放銃確率ではない。
 * 単騎/双碰/順子の各形を等しい1経路として数え、全手牌の成立や頻度は推定しない。
 */
export function waitShapeSupport(v, k, s, visible = visibleCounts(v)) {
  const left = t => 4 - visible[t];
  const safe = new Set(v.discards[s].map(d => kindOf(d.id)));
  if (v.riichi[s]) for (const t of v.postRiichiSafe?.[s] ?? []) safe.add(t);
  const forms = [], add = (name, possible) => { total++; if (possible) forms.push(name); };
  let total = 0;
  add('tanki', left(k) >= 1);
  if (v.melds[s].length < 4) {
    add('shanpon', left(k) >= 2);
    if (!isHonor(k)) {
      const n = k % 9;
      if (n <= 6) add(n === 6 ? 'penchan' : 'ryanmenLow', left(k + 1) > 0 && left(k + 2) > 0 && (n === 6 || !safe.has(k + 3)));
      if (n >= 1 && n <= 7) add('kanchan', left(k - 1) > 0 && left(k + 1) > 0);
      if (n >= 2) add(n === 2 ? 'penchan' : 'ryanmenHigh', left(k - 2) > 0 && left(k - 1) > 0 && (n === 2 || !safe.has(k - 3)));
    }
  }
  // 通常形が消えても、国士が可能なら危険度を0にしない。
  if (!forms.length && kokushiPossible(v, k, s, visible)) { total++; forms.push('kokushi'); }
  return { forms, total, possible: forms.length };
}

