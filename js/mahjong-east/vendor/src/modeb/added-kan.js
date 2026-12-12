// 役牌の余剰1枚を加槓する狭い方針。実際の山/補充牌/新ドラは参照しない。
import { kindOf, toCounts } from './tiles.js?v=web-e25dfa7662a6cd13';
import { ukeire } from './shanten.js?v=web-e25dfa7662a6cd13';

export function chooseAddedKan(req, discard, visible) {
  const v = req.view, o = req.options;
  if (req.type !== 'turn' || discard.type !== 'discard' || !o.kakan.length || o.tsumo || v.riichi.some(Boolean)) return null;
  // カンドラが相手にも増える。強い攻撃/終盤/多槓/終局の目的は今回の方針から除外。
  if (v.round >= 7 || v.wallLeft < 16 || v.doraIndicators.length !== 1 || v.melds.some(ms => ms.filter(m => m.type !== 'ankan').length >= 2)) return null;
  const own = v.melds[v.seat];
  const baseline = ukeire(toCounts(v.hand.filter(id => id !== discard.id).map(kindOf)), own.length, visible);
  if (baseline.shanten > 1 || baseline.total <= 0) return null;
  for (const k of [...o.kakan].sort((a, b) => a - b)) {
    const valueHonor = k >= 31 || k === 27 + Math.floor(v.round / 4) || k === 27 + (v.seat - v.dealer + 4) % 4;
    const held = v.hand.filter(id => kindOf(id) === k);
    if (k < 27 || !valueHonor || held.length !== 1 || !own.some(m => m.type === 'pon' && m.tiles.every(id => kindOf(id) === k))) continue;
    const after = ukeire(toCounts(v.hand.filter(id => id !== held[0]).map(kindOf)), own.length, visible);
    // 余剰の役牌を外した直後の形を通常打牌後と比較。補充牌の好結果を先取りしない。
    if (after.shanten === baseline.shanten && after.total >= baseline.total) return { type: 'kakan', kind: k };
  }
  return null;
}
