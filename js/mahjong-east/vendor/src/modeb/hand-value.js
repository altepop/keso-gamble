// 未聴牌の比較用の概算。完成前の手の価値であり、実戦の期待値や確定打点ではない。
import { kindOf, isRed, isYaochu, doraFromIndicator } from './tiles.js?v=web-ed434cb2c7273efb';
import { winPayments } from '../engine/scoring.js?v=web-ed434cb2c7273efb';

export function projectedHandValue(v, counts, hasOpenYaku = false) {
  const melds = v.melds[v.seat], menzen = melds.every(m => m.type === 'ankan');
  const all = counts.slice();
  for (const m of melds) for (const id of m.tiles) all[kindOf(id)]++;
  const kinds = all.flatMap((n,k) => n ? [k] : []);
  let yakuHan = 0;
  for (let k = 27; k < 34; k++) if (all[k] >= 3) {
    if (k >= 31) yakuHan++;
    if (k === 27 + Math.floor(v.round / 4)) yakuHan++;
    if (k === 27 + (v.seat - v.dealer + 4) % 4) yakuHan++;
  }
  if (kinds.length && kinds.every(k => !isYaochu(k))) yakuHan++;
  const suits = new Set(kinds.filter(k => k < 27).map(k => Math.floor(k / 9)));
  if (suits.size === 1) yakuHan += kinds.some(k => k >= 27) ? (menzen ? 3 : 2) : (menzen ? 6 : 5);
  // 門前は立直可能な段階へ進む仮定。未完成の対々和などの道筋は1翻だけとする。
  const prospectiveRiichi = menzen && v.scores[v.seat] >= 1000 && v.wallLeft >= 4 ? 1 : 0;
  if (!yakuHan && !prospectiveRiichi && (menzen || !hasOpenYaku)) return { points: 0, han: 0, yakuHan: 0, dora: 0 };
  if (!yakuHan && !menzen && hasOpenYaku) yakuHan = 1;
  const ids = [...v.hand, ...melds.flatMap(m => m.tiles)];
  let dora = ids.filter(isRed).length;
  for (const indicator of v.doraIndicators) dora += all[doraFromIndicator(kindOf(indicator))];
  const han = yakuHan + prospectiveRiichi + dora;
  // 子の30符を基準に概算し、4/5翻は満貫、6/7翻は跳満。裏ドラは仮定しない。
  const points = winPayments({ han, fu: 30, winner: v.seat, dealer: v.dealer, tsumo: false, loser: (v.seat + 1) % 4, honba: v.honba }).total;
  return { points, han, yakuHan, dora };
}

/** 自分の河と今回切る牌を含めた全待ちで判定。残り0枚の待ちもフリテンになる。 */
export function tenpaiAccess(v, acceptance, discardKind = null) {
  const waiting = new Set(acceptance.tiles.map(t => t.kind));
  const furiten = v.furiten === 'riichi' || v.furiten === 'temp' || waiting.has(discardKind) || v.discards[v.seat].some(d => waiting.has(kindOf(d.id)));
  return { furiten, effectiveOuts: acceptance.total * (furiten ? 0.5 : 1) };
}
