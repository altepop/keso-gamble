// モードB：仮の簡易AI（B3の本格AIまでのつなぎ・進行の検証用）。
// 見えている情報（view）だけで判断する：和了れるなら和了る、テンパイならリーチ、
// 受け入れ最大の牌を切る、役牌だけポン、リーチ者がいて手が遠ければ現物を切る。
import { kindOf, toCounts, isHonor, isRed } from './tiles.js?v=web-e25dfa7662a6cd13';
import { shanten, ukeire } from './shanten.js?v=web-e25dfa7662a6cd13';

function visibleCounts(view) {
  const c = toCounts(view.hand.map(kindOf));
  for (const ds of view.discards) for (const d of ds) c[kindOf(d.id)]++;
  for (const ms of view.melds) for (const m of ms) for (const id of m.tiles) c[kindOf(id)]++;
  for (const id of view.doraIndicators) c[kindOf(id)]++;
  return c;
}

function bestDiscard(view, candidates) {
  const melds = view.melds[view.seat].length;
  const counts = toCounts(view.hand.map(kindOf));
  const vis = visibleCounts(view);
  const threat = view.riichi.some((r, s) => r && s !== view.seat);
  const safe = new Set();
  view.riichi.forEach((r, s) => { if (r && s !== view.seat) for (const d of view.discards[s]) safe.add(kindOf(d.id)); });
  let best = null;
  const tried = new Set();
  // 同じ種類なら赤5は残す
  for (const id of [...candidates].sort((a, b) => Number(isRed(a)) - Number(isRed(b)))) {
    const k = kindOf(id);
    if (tried.has(k)) continue;
    tried.add(k);
    counts[k]--;
    const u = ukeire(counts, melds, vis);
    counts[k]++;
    // 手の速さ→受け入れ→字牌から先に切る
    let score = -u.shanten * 1000 + u.total + (isHonor(k) ? 0.5 : 0);
    if (threat && u.shanten >= 1) score += safe.has(k) ? 5000 : 0;
    if (!best || score > best.score) best = { id, score };
  }
  return best.id;
}

export function basicAgent(req) {
  const { options: o, view } = req;
  if (req.type === 'draw') return { type: 'tenpai' };
  if (req.type === 'call') {
    if (o.ron) return { type: 'ron' };
    const k = kindOf(req.tile);
    const yakuhai = k >= 31 || k === 27 + Math.floor(view.round / 4) || k === 27 + ((view.seat - view.dealer + 4) % 4);
    if (o.pon && yakuhai) return { type: 'pon' };
    return { type: 'pass' };
  }
  if (o.tsumo) return { type: 'tsumo' };
  if (o.riichi.length) return { type: 'discard', id: bestDiscard(view, o.riichi), riichi: true };
  if (o.ankan.length && view.riichi[view.seat]) return { type: 'ankan', kind: o.ankan[0] }; // リーチ後の暗槓は待ちが変わらないときだけ出る
  if (o.ankan.length && shanten(toCounts(view.hand.map(kindOf)), view.melds[view.seat].length) > 0) return { type: 'ankan', kind: o.ankan[0] };
  return { type: 'discard', id: bestDiscard(view, o.discard) };
}
