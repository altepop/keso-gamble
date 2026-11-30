// 自分の手と公開牌だけから、閉じた一向聴の2回のツモの形のつながりを数える。
// 相手の打牌/鳴き/和了、点数、実際の山の位置は予測しない。確率は一様な未見牌抽出を仮定。
import { shanten, ukeire, decompose } from './shanten.js?v=web-ba1f1a1a1056e0e1';

/**
 * 13枚の一向聴→1回ツモして聴牌を取る→次のツモで和了形、の順序つき組合せ。
 * 1回目の各ツモごとに、次の待ちが最も広い打牌を選ぶ。非復元抽出。
 * visibleは自分の手/今回の捨て牌も含む既知牌。同じ実物を二重計上しないこと。
 * 役/打点/相手の挙動を含む実戦の和了確率・期待値とは区別する。
 */
export function twoDrawShape(counts, visible) {
  if (counts.length !== 34 || visible.length !== 34 || counts.some((n, k) => !Number.isInteger(n) || n < 0 || n > 4 || !Number.isInteger(visible[k]) || visible[k] < n || visible[k] > 4) || counts.reduce((s, n) => s + n, 0) !== 13) throw new Error('13枚の手と整合する公開牌34種が必要');
  if (shanten(counts) !== 1) return null;
  const unseen = visible.reduce((s, n) => s + 4 - n, 0), orders = unseen * (unseen - 1);
  const acceptance = ukeire(counts, 0, visible), branches = [];
  let ways = 0;
  for (const first of acceptance.tiles) {
    if (first.left <= 0) continue;
    const afterDraw = counts.slice(); afterDraw[first.kind]++;
    const known = visible.slice(); known[first.kind]++;
    let bestOuts = 0;
    const discards = [];
    for (let discard = 0; discard < 34; discard++) {
      if (!afterDraw[discard]) continue;
      afterDraw[discard]--;
      if (shanten(afterDraw) === 0) {
        // 完成形の判定だけなら、全ての向聴分解の最小化を繰り返す必要はない。
        let outs = 0;
        for (let k = 0; k < 34; k++) {
          const left = 4 - known[k];
          if (left <= 0) continue;
          afterDraw[k]++;
          if (decompose(afterDraw).length) outs += left;
          afterDraw[k]--;
        }
        if (outs > bestOuts) { bestOuts = outs; discards.length = 0; }
        if (outs === bestOuts) discards.push(discard);
      }
      afterDraw[discard]++;
    }
    const branchWays = first.left * bestOuts;
    branches.push({ kind: first.kind, left: first.left, bestOuts, discards, ways: branchWays });
    ways += branchWays;
  }
  return { unseen, orders, firstOuts: acceptance.total, ways, probability: orders > 0 ? ways / orders : null, branches };
}
